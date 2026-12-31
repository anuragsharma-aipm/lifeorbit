# Add an AI provider (for developers)

Everything is in `backend/app/ai/adapters.py`.

**It speaks the OpenAI chat format.** Add one entry:

```python
"example": ProviderType("Example AI", _compat, "https://api.example.com/v1", key_url="https://example.com/keys"),
```

**It has its own format.** Write a class with two methods, and use it in the entry:

```python
class Example(Adapter):
    def chat(self, c: Connection, system: str, messages: list[Message]) -> Reply:
        d = request("POST", f"{c.base_url}/generate", {"Authorization": f"Bearer {c.api_key}"}, {...})
        return Reply(d["text"], d["input_tokens"], d["output_tokens"], c.model)

    def models(self, c: Connection) -> list[ModelInfo]:
        ...
```

Use `request`, because it turns every failure into a code that the app can explain. Report only capabilities that the provider itself reports. Leave the rest out, and the screen says "not reported".

Then add a case to the adapter tests in `backend/tests`, with a reply copied from the provider's documentation. The web app needs no change.
