# Connect an AI provider

You do not need one. If you want one, open **Settings, AI providers, Add a provider**, paste the key, choose a model and select **Test the connection**.

**About cost:** providers charge for API use, separately from chat subscriptions. Claude Pro or ChatGPT Plus may not include API access. Set a limit in the provider's account as well as in LifeOrbit.

| Provider | Get a key | Model |
|---|---|---|
| **Claude** | [platform.claude.com](https://platform.claude.com/), API keys | `claude-opus-5-6` is suggested. It needs 30-day data retention in your Anthropic account. If you have zero data retention, use `claude-opus-5-5`. `claude-haiku-5-5` costs the least |
| **OpenAI** | [platform.openai.com](https://platform.openai.com/api-keys) | Select **List models** and choose |
| **Gemini** | [aistudio.google.com](https://aistudio.google.com/apikey) | Select **List models** and choose |
| **Ollama**, on your own computer | No key | Any model you have pulled |
| **LM Studio** | No key | The loaded model |
| **Azure OpenAI, Bedrock** | Your cloud's console | Your deployment's or model's name |
| **Mistral, Cohere, DeepSeek, Groq, OpenRouter, Hugging Face** | The link in the form | Select **List models** |
| **Custom** | If your server needs one | Anything that speaks the OpenAI chat format |

## Ollama, so that nothing leaves your home

1. Install [Ollama](https://ollama.com/), then run `ollama pull` with a model that fits your computer.
2. On Linux, make it listen for containers: set `OLLAMA_HOST=0.0.0.0` for the Ollama service, and block port 11434 in your firewall for other computers.
3. In LifeOrbit add **Ollama** with the address `http://host.docker.internal:11434`.
4. Turn on **Local AI only**. Every outside provider is then blocked.

## Good to know

- Different jobs can use different providers, and each agent can have its own.
- Changing provider changes nothing in your records.
- A backup provider is used only if you choose one, and gets the same information.
- The Privacy Centre lists what was sent, when and to which address.
