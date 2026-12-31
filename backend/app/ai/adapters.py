"""One small interface, many providers.

To support a new provider, write a class with `chat` and `models`, then add it to PROVIDERS. If it speaks the OpenAI
chat format, a PROVIDERS entry is all it needs. See docs/guides/add-ai-provider.md.
"""

from dataclasses import dataclass, field
from typing import Any
from urllib.parse import quote

import httpx

TIMEOUT = httpx.Timeout(180, connect=10)


class ProviderError(Exception):
    def __init__(self, code: str, detail: str = "", retryable: bool = False) -> None:
        super().__init__(code)
        self.code, self.detail, self.retryable = code, detail[:500], retryable


@dataclass
class Reply:
    text: str
    tokens_in: int = 0
    tokens_out: int = 0
    model: str = ""


@dataclass
class ModelInfo:
    id: str
    name: str = ""
    context: int | None = None
    price_in: float | None = None
    price_out: float | None = None
    # Only what the provider itself reports. A missing key means "not reported", and the screen says so.
    capabilities: dict[str, bool] = field(default_factory=dict)


@dataclass
class Connection:
    base_url: str
    api_key: str
    model: str = ""
    temperature: float | None = None
    max_output_tokens: int = 4000


Message = dict[str, str]  # {"role": "user" | "assistant", "content": "..."}


def request(method: str, url: str, headers: dict[str, str], body: Any = None, timeout: httpx.Timeout = TIMEOUT) -> Any:
    try:
        r = httpx.request(method, url, headers=headers, json=body, timeout=timeout)
    except httpx.TimeoutException as e:
        raise ProviderError("ai_timeout", retryable=True) from e
    except httpx.HTTPError as e:
        raise ProviderError("ai_unreachable", type(e).__name__, retryable=True) from e
    check_status(r.status_code, r.text)
    try:
        return r.json()
    except ValueError as e:
        raise ProviderError("ai_bad_reply", "The reply was not JSON.") from e


def check_status(status: int, text: str) -> None:
    if status < 400:
        return
    detail = f"HTTP {status}: {text}"
    if status in (401, 403):
        raise ProviderError("ai_key_rejected", detail)
    if status == 404:
        raise ProviderError("ai_not_found", detail)
    if status == 402:
        raise ProviderError("ai_no_credit", detail)
    if status == 429:
        raise ProviderError("ai_rate_limited", detail, retryable=True)
    raise ProviderError("ai_request_failed", detail, retryable=status >= 500)


class Adapter:
    def chat(self, c: Connection, system: str, messages: list[Message]) -> Reply:
        raise NotImplementedError

    def models(self, c: Connection) -> list[ModelInfo]:
        return []


class OpenAICompatible(Adapter):
    def __init__(self, auth: str = "bearer", limit_field: str = "max_tokens") -> None:
        self.auth, self.limit_field = auth, limit_field

    def headers(self, c: Connection) -> dict[str, str]:
        if not c.api_key:
            return {}
        return {"api-key": c.api_key} if self.auth == "api-key" else {"Authorization": f"Bearer {c.api_key}"}

    def chat(self, c: Connection, system: str, messages: list[Message]) -> Reply:
        body: dict[str, Any] = {
            "model": c.model,
            "messages": [{"role": "system", "content": system}, *messages],
            self.limit_field: c.max_output_tokens,
        }
        if c.temperature is not None:
            body["temperature"] = c.temperature
        d = request("POST", f"{c.base_url}/chat/completions", self.headers(c), body)
        try:
            choice = d["choices"][0]
            text = choice["message"].get("content") or ""
        except (KeyError, IndexError, TypeError) as e:
            raise ProviderError("ai_bad_reply", "The reply had no message.") from e
        if isinstance(text, list):
            text = "".join(p.get("text", "") for p in text if isinstance(p, dict))
        if not text.strip():
            raise ProviderError("ai_empty_reply", f"Finish reason: {choice.get('finish_reason')}")
        u = d.get("usage") or {}
        return Reply(text, u.get("prompt_tokens") or 0, u.get("completion_tokens") or 0, d.get("model") or c.model)

    def models(self, c: Connection) -> list[ModelInfo]:
        d = request("GET", f"{c.base_url}/models", self.headers(c), timeout=httpx.Timeout(20))
        rows = d.get("data", []) if isinstance(d, dict) else d
        out = []
        for x in rows:
            info = ModelInfo(str(x.get("id", "")), x.get("name") or "", x.get("context_length") or x.get("context_window"))
            if x.get("supported_parameters"):  # OpenRouter
                sp = x["supported_parameters"]
                info.capabilities = {"tools": "tools" in sp, "structured_output": "structured_outputs" in sp or "response_format" in sp,
                                     "vision": "image" in (x.get("architecture") or {}).get("input_modalities", [])}  # fmt: skip
            pricing = x.get("pricing")
            if isinstance(pricing, dict) and "prompt" in pricing:
                info.price_in = round(float(pricing["prompt"]) * 1e6, 4)
                info.price_out = round(float(pricing.get("completion") or 0) * 1e6, 4)
            out.append(info)
        return out


class Anthropic(Adapter):
    """Uses the official SDK. Sampling settings are not sent, because current Claude models reject them."""

    def client(self, c: Connection) -> Any:
        import anthropic

        return anthropic.Anthropic(api_key=c.api_key, base_url=c.base_url, timeout=180.0, max_retries=1)

    def run(self, call: Any) -> Any:
        import anthropic

        try:
            return call()
        except anthropic.APIStatusError as e:
            check_status(e.status_code, str(e.message))
            raise ProviderError("ai_request_failed", str(e.message)) from e
        except anthropic.APITimeoutError as e:
            raise ProviderError("ai_timeout", retryable=True) from e
        except anthropic.APIConnectionError as e:
            raise ProviderError("ai_unreachable", retryable=True) from e

    def chat(self, c: Connection, system: str, messages: list[Message]) -> Reply:
        client = self.client(c)
        # Thinking shares this limit, so a small one could be used up before any text is written.
        limit = max(c.max_output_tokens, 16000)
        r = self.run(lambda: client.messages.create(model=c.model, max_tokens=limit, system=system, messages=messages))
        if r.stop_reason == "refusal":
            raise ProviderError("ai_refused")
        text = "".join(b.text for b in r.content if b.type == "text")
        if not text.strip():
            raise ProviderError("ai_empty_reply", f"Stop reason: {r.stop_reason}")
        used = r.usage.input_tokens + (r.usage.cache_read_input_tokens or 0) + (r.usage.cache_creation_input_tokens or 0)
        return Reply(text, used, r.usage.output_tokens, r.model)

    def models(self, c: Connection) -> list[ModelInfo]:
        page = self.run(lambda: self.client(c).models.list(limit=100))
        out = []
        for x in page.data:
            raw = x.model_dump()
            caps = raw.get("capabilities") or {}

            def has(key: str, caps: dict[str, Any] = caps) -> bool | None:
                v = caps.get(key)
                return v.get("supported") if isinstance(v, dict) else v if isinstance(v, bool) else None

            known = {"vision": has("image_input"), "structured_output": has("structured_outputs")}
            out.append(ModelInfo(x.id, x.display_name, raw.get("max_input_tokens"),
                                 capabilities={"tools": True, **{k: v for k, v in known.items() if v is not None}}))  # fmt: skip
        return out


class Gemini(Adapter):
    def headers(self, c: Connection) -> dict[str, str]:
        return {"x-goog-api-key": c.api_key}

    def chat(self, c: Connection, system: str, messages: list[Message]) -> Reply:
        config: dict[str, Any] = {"maxOutputTokens": max(c.max_output_tokens, 8000)}
        if c.temperature is not None:
            config["temperature"] = c.temperature
        body = {
            "system_instruction": {"parts": [{"text": system}]},
            "contents": [{"role": "model" if x["role"] == "assistant" else "user", "parts": [{"text": x["content"]}]} for x in messages],
            "generationConfig": config,
        }
        model = quote(c.model.removeprefix("models/"), safe="")
        d = request("POST", f"{c.base_url}/models/{model}:generateContent", self.headers(c), body)
        cand = (d.get("candidates") or [{}])[0]
        parts = (cand.get("content") or {}).get("parts") or []
        text = "".join(p.get("text", "") for p in parts if not p.get("thought"))
        if not text.strip():
            reason = (d.get("promptFeedback") or {}).get("blockReason")
            raise ProviderError("ai_refused" if reason else "ai_empty_reply", f"{reason or cand.get('finishReason')}")
        u = d.get("usageMetadata") or {}
        out = (u.get("candidatesTokenCount") or 0) + (u.get("thoughtsTokenCount") or 0)
        return Reply(text, u.get("promptTokenCount") or 0, out, c.model)

    def models(self, c: Connection) -> list[ModelInfo]:
        d = request("GET", f"{c.base_url}/models?pageSize=200", self.headers(c), timeout=httpx.Timeout(20))
        return [ModelInfo(x["name"].removeprefix("models/"), x.get("displayName", ""), x.get("inputTokenLimit"))
                for x in d.get("models", []) if "generateContent" in x.get("supportedGenerationMethods", [])]  # fmt: skip


class Bedrock(Adapter):
    """Converse API with an Amazon Bedrock API key, so no AWS SDK or access keys are needed."""

    def chat(self, c: Connection, system: str, messages: list[Message]) -> Reply:
        config: dict[str, Any] = {"maxTokens": c.max_output_tokens}
        if c.temperature is not None:
            config["temperature"] = c.temperature
        body = {"system": [{"text": system}], "inferenceConfig": config,
                "messages": [{"role": x["role"], "content": [{"text": x["content"]}]} for x in messages]}  # fmt: skip
        d = request("POST", f"{c.base_url}/model/{quote(c.model, safe='')}/converse", {"Authorization": f"Bearer {c.api_key}"}, body)
        blocks = ((d.get("output") or {}).get("message") or {}).get("content") or []
        text = "".join(b.get("text", "") for b in blocks)
        if not text.strip():
            raise ProviderError("ai_empty_reply", f"Stop reason: {d.get('stopReason')}")
        u = d.get("usage") or {}
        return Reply(text, u.get("inputTokens") or 0, u.get("outputTokens") or 0, c.model)


class Ollama(Adapter):
    def headers(self, c: Connection) -> dict[str, str]:
        return {"Authorization": f"Bearer {c.api_key}"} if c.api_key else {}

    def chat(self, c: Connection, system: str, messages: list[Message]) -> Reply:
        # Ollama's default context is small and silently cuts long prompts, so ask for enough.
        size = sum(len(x["content"]) for x in messages) + len(system)
        options: dict[str, Any] = {"num_predict": c.max_output_tokens, "num_ctx": min(32768, max(8192, size // 2 + c.max_output_tokens))}
        if c.temperature is not None:
            options["temperature"] = c.temperature
        body = {"model": c.model, "stream": False, "options": options, "messages": [{"role": "system", "content": system}, *messages]}
        d = request("POST", f"{c.base_url}/api/chat", self.headers(c), body, httpx.Timeout(600, connect=10))
        text = (d.get("message") or {}).get("content") or ""
        if not text.strip():
            raise ProviderError("ai_empty_reply")
        return Reply(text, d.get("prompt_eval_count") or 0, d.get("eval_count") or 0, d.get("model") or c.model)

    def models(self, c: Connection) -> list[ModelInfo]:
        d = request("GET", f"{c.base_url}/api/tags", self.headers(c), timeout=httpx.Timeout(10))
        out = [ModelInfo(x["name"]) for x in d.get("models", [])]
        for info in out[:12]:
            try:
                show = request("POST", f"{c.base_url}/api/show", self.headers(c), {"model": info.id}, httpx.Timeout(10))
            except ProviderError:
                continue
            caps = show.get("capabilities")
            if isinstance(caps, list):
                info.capabilities = {"tools": "tools" in caps, "vision": "vision" in caps, "embeddings": "embedding" in caps}
            info.context = next((v for k, v in (show.get("model_info") or {}).items() if k.endswith(".context_length")), None)
        return out


@dataclass
class ProviderType:
    label: str
    adapter: Adapter
    base_url: str = ""
    needs_key: bool = True
    url_editable: bool = False
    url_hint: str = ""
    example_model: str = ""
    local: bool = False
    key_url: str = ""
    streaming: bool = True


_compat = OpenAICompatible()
PROVIDERS: dict[str, ProviderType] = {
    "anthropic": ProviderType("Anthropic Claude", Anthropic(), "https://api.anthropic.com", example_model="claude-opus-5-6",
                              key_url="https://platform.claude.com/"),
    "openai": ProviderType("OpenAI", OpenAICompatible(limit_field="max_completion_tokens"), "https://api.openai.com/v1",
                           key_url="https://platform.openai.com/api-keys"),
    "gemini": ProviderType("Google Gemini", Gemini(), "https://generativelanguage.googleapis.com/v1beta",
                           key_url="https://aistudio.google.com/apikey"),
    "azure": ProviderType("Microsoft Azure OpenAI", OpenAICompatible("api-key", "max_completion_tokens"), url_editable=True,
                          url_hint="https://YOUR-RESOURCE.openai.azure.com/openai/v1"),
    "bedrock": ProviderType("Amazon Bedrock", Bedrock(), url_editable=True, url_hint="https://bedrock-runtime.eu-west-2.amazonaws.com"),
    "mistral": ProviderType("Mistral", _compat, "https://api.mistral.ai/v1", key_url="https://console.mistral.ai/"),
    "cohere": ProviderType("Cohere", _compat, "https://api.cohere.ai/compatibility/v1", key_url="https://dashboard.cohere.com/api-keys"),
    "deepseek": ProviderType("DeepSeek", _compat, "https://api.deepseek.com", key_url="https://platform.deepseek.com/"),
    "groq": ProviderType("Groq", _compat, "https://api.groq.com/openai/v1", key_url="https://console.groq.com/keys"),
    "openrouter": ProviderType("OpenRouter", _compat, "https://openrouter.ai/api/v1", key_url="https://openrouter.ai/keys"),
    "huggingface": ProviderType("Hugging Face", _compat, "https://router.huggingface.co/v1", url_editable=True,
                                key_url="https://huggingface.co/settings/tokens"),
    "ollama": ProviderType("Ollama", Ollama(), "http://host.docker.internal:11434", needs_key=False, url_editable=True, local=True,
                           url_hint="http://localhost:11434"),
    "lmstudio": ProviderType("LM Studio", _compat, "http://host.docker.internal:1234/v1", needs_key=False, url_editable=True, local=True,
                             url_hint="http://localhost:1234/v1"),
    "custom": ProviderType("Custom (OpenAI-compatible)", _compat, needs_key=False, url_editable=True, url_hint="https://example.com/v1"),
}  # fmt: skip
