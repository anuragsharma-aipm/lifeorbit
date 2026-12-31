# LifeOrbit

**Your Life. Your Goals. Your Intelligence.** · [हिन्दी में पढ़ें](README.hi.md)

LifeOrbit is a free, open-source personal life OS that you run yourself. It helps you see your whole life, decide what matters, and take small steps, in English or Hindi. AI is optional and is always your choice.

![The Today page with priorities, agent updates and one gentle suggestion](docs/images/today.png)

| | |
|---|---|
| ![The life wheel](docs/images/orbit.png) | ![Insights with formulas](docs/images/insights.png) |
| ![The life wheel in dark mode](docs/images/orbit-dark.png) | ![Agents and what they do](docs/images/team.png) |

<p><img src="docs/images/today-hindi-phone.png" width="230" alt="Today in Hindi on a phone"> <img src="docs/images/orbit-hindi-phone.png" width="230" alt="The life wheel in Hindi"> <img src="docs/images/close-hindi-phone.png" width="230" alt="Closing the day in Hindi"></p>

The people in these pictures are invented. They are the demo personas that come with LifeOrbit.

## Start it

You need [Docker](https://docs.docker.com/get-started/get-docker/). Then:

```bash
git clone https://github.com/anuragsharmasuccess-eng/lifeorbit.git && cd lifeorbit && cp .env.example .env && docker compose up -d
```

Open **http://localhost:3000**. A short set-up page asks for your language and creates your account. There is no default password, and the server makes its own secrets. The first start takes a few minutes, because it builds the app.

New to this? Follow the [step-by-step guide for Windows, macOS and Linux](docs/guides/install.md). Want it online for yourself? See [Put your private copy online](docs/guides/cloud.md).

## What it does

- **My LifeOrbit**: a wheel of your life areas. You choose the areas, their importance, and where you want to be.
- **Find my direction**: seven questions, one at a time, that turn into a plan you approve.
- **Goals and habits**: from purpose to this week, with a smallest version for hard days. A missed day is never a failure.
- **Today**: a dashboard you arrange yourself, a one-minute start and a six-question close.
- **My Intelligence Team**: describe a helper in plain words. It reads only what you allow, on a schedule, and can only suggest.
- **Insights and reviews**: every number shows its formula. Weekly reviews and a monthly Personal Board Meeting, as PDF, Markdown or JSON.
- **Your own AI, or none**: Claude, OpenAI, Gemini, Azure OpenAI, Bedrock, Mistral, Cohere, DeepSeek, Groq, OpenRouter, Hugging Face, Ollama, LM Studio, or any OpenAI-compatible server. [How to connect one](docs/guides/ai-providers.md).
- **Privacy Centre**: what is stored, what each agent can read and exactly what was sent where. No tracking, advertising or telemetry.

LifeOrbit is version 0.1. [What works, what was tested and what is not built yet](docs/progress.md) is written down plainly.

## Two editions, one codebase

`EDITION=personal` (the default) has one account, and sign-ups close after it. `EDITION=community` lets people who can reach the server sign up, each with separate records. Set it in `.env`.

## Documentation

- **Use it**: [Install](docs/guides/install.md) · [Cloud](docs/guides/cloud.md) · [AI providers](docs/guides/ai-providers.md) · [Agents](docs/guides/agents.md) · [Calendars, news, weather and CSV](docs/guides/integrations.md) · [Backup and restore](docs/guides/backup-restore.md) · [Upgrade](docs/guides/upgrade.md) · [Troubleshooting](docs/guides/troubleshooting.md)
- **Build on it**: [Contributing](CONTRIBUTING.md) · [Architecture](docs/02-architecture.md) · [Database](docs/04-database-schema.md) · [Agents inside](docs/05-agent-architecture.md) · [API](docs/guides/api.md) · [Add an AI provider](docs/guides/add-ai-provider.md) · [Add a language](docs/guides/add-language.md)
- **Trust it**: [Privacy](PRIVACY.md) · [Responsible AI](RESPONSIBLE_AI.md) · [Security](SECURITY.md) · [Threat model](docs/threat-model.md) · [Legal review still needed](docs/legal-review.md)
- **Follow it**: [Vision and requirements](docs/01-product-requirements.md) · [Roadmap](ROADMAP.md) · [Backlog](docs/08-backlog.md) · [Changelog](CHANGELOG.md)

## Not medical, legal or financial advice

LifeOrbit does not diagnose or treat anything, and does not replace a professional. If you are in distress, contact someone you trust or your local emergency service.

## Licence

[Apache 2.0](LICENSE). The included fonts have the SIL Open Font License.
