# LifeOrbit

**Your Life. Your Goals. Your Intelligence.** · [Start it in a few minutes](#start-it)

## Vision

A world where everyone has intelligence working for the life they chose, and where that intelligence belongs to them.

## Mission

Give every person a private place to see their whole life, decide what matters and act on it, with AI as an advisor they control. Free, open source, and designed for every language.

## The problem

**AI can now answer almost anything, except what matters to you.** The scarce thing is no longer intelligence. It is context, direction and trust.

- **Your life is in pieces.** Goals are in one app, habits in another, money in a third, and your worries in a chat window. Nothing sees the whole, so nothing can tell you that work is going well *because* sleep and family are paying for it.
- **Your tools reward activity, not meaning.** Streaks, badges and feeds are good at bringing you back to an app. They rarely ask whether you are heading somewhere you want to go.
- **Your most personal context lives in someone else's account.** To get good advice you have to explain yourself, again and again, to a service whose rules, prices and models can change without you.
- **Many people are left out.** People with no clear goal yet, people on a hard day, and people whose first language is not English.

## Why now

People have already started asking AI about their lives. They are doing it with tools that were not designed for it.

- A 2025 study in [Harvard Business Review](https://hbr.org/2025/04/how-people-are-really-using-gen-ai-in-2025?ab=HP-latest-text) put therapy and companionship, organising life, and finding purpose as the [top three uses of generative AI](https://ldi.njit.edu/how-and-why-people-use-gen-ai).
- [OpenAI](https://openai.com/index/how-people-are-using-chatgpt/) found that about 70% of ChatGPT use is not for work, in a study of 1.5 million conversations.
- [Pew Research Center](https://www.pewresearch.org/chart/6-in-10-americans-want-greater-control-over-ai-in-their-lives/) found in October 2026 that 60% of US adults want more control over how AI is used in their lives. Only 23% are comfortable with the control they have.

The demand is here, and the control is missing. Models will keep getting better and easier to swap. **What lasts is your own record of who you are and where you are going, so that is the part you should own.**

## Our answer

| The old way | LifeOrbit |
|---|---|
| You bring your life to the AI | The AI comes to your life, and sees only what you allow |
| One company's assistant | Any of 14 types of provider, a model on your own computer, or no AI at all. Change it and keep everything |
| A chat that waits for a question | A small team of agents that works on your schedule and brings you what matters |
| "Trust me" | Every result names what it read, and its sources. Every number shows its formula |
| AI that acts for you | AI that suggests. Nothing changes until you say yes |
| A missed day breaks the streak | A missed day is only a day without information |

![The Today page: priorities, agent updates and one gentle suggestion](docs/images/today.png)

*The person shown is invented.*

## How it works in your life

1. **See.** Draw your life as a wheel. You choose the areas and what each one is worth to you.
2. **Choose.** If you know your goals, add them. If you do not, seven questions help you find a direction, and you approve the plan.
3. **Act.** Start the day in a minute and close it with six questions. Every habit can have a smaller version for hard days.
4. **Delegate.** Describe a helper in plain words, such as "a five-minute AI briefing every morning at 7". Choose what it may read, test it, and let it work.
5. **Learn.** Weekly reviews and a monthly Personal Board Meeting show what is changing, and what the evidence is.

## For every language

LifeOrbit is designed for every language, and more are being added. Text, dates, plurals and writing direction are built to adapt, including for languages written from right to left. Version 0.1 works in English and Hindi today, and anyone can [add the next one](docs/guides/add-language.md) by translating files, mostly without writing code.

## What we will not do

- Sell or collect your information. There is no telemetry, advertising or central account.
- Let an agent send, buy or share anything.
- Use streaks, rankings or guilt to bring you back.
- Diagnose, treat, or replace a professional. If you are in distress, contact someone you trust or your local emergency service.
- Claim what we have not tested. [This report](docs/progress.md) says what works, what was tested and what is missing.

## How we will know it works

Not by time in the app. We ask whether people can say what matters to them, return after a gap without guilt, and act on their own priorities. LifeOrbit does not watch you, so we learn this only from what people [choose to tell us](https://github.com/anuragsharmasuccess-eng/lifeorbit/issues).

## Where we are

Version 0.1 is a complete first release for one person, on a computer or a small server. AI providers are tested against stand-ins and not yet with real keys. Next come real-provider testing, more languages, and more connections to the tools you use. See the [roadmap](ROADMAP.md).

## Start it

You need [Docker](https://docs.docker.com/get-started/get-docker/). Then:

```bash
git clone https://github.com/anuragsharmasuccess-eng/lifeorbit.git && cd lifeorbit && cp .env.example .env && docker compose up -d
```

Open **http://localhost:3000**. A short set-up page asks for your language and creates your account. There is no default password, and the server makes its own secrets. The first start takes a few minutes, because it builds the app.

New to this? Follow the [step-by-step guide for Windows, macOS and Linux](docs/guides/install.md). Want it online for yourself? See [Put your private copy online](docs/guides/cloud.md).

## Two editions, one codebase

`EDITION=personal` (the default) has one account, and sign-ups close after it. `EDITION=community` lets people who can reach the server sign up, each with separate records. Set it in `.env`.

## Documentation

- **Use it**: [Install](docs/guides/install.md) · [Cloud](docs/guides/cloud.md) · [AI providers](docs/guides/ai-providers.md) · [Agents](docs/guides/agents.md) · [Calendars, news, weather and CSV](docs/guides/integrations.md) · [Backup and restore](docs/guides/backup-restore.md) · [Upgrade](docs/guides/upgrade.md) · [Troubleshooting](docs/guides/troubleshooting.md)
- **Build on it**: [Contributing](CONTRIBUTING.md) · [Architecture](docs/02-architecture.md) · [Database](docs/04-database-schema.md) · [Agents inside](docs/05-agent-architecture.md) · [API](docs/guides/api.md) · [Add an AI provider](docs/guides/add-ai-provider.md) · [Add a language](docs/guides/add-language.md)
- **Trust it**: [Privacy](PRIVACY.md) · [Responsible AI](RESPONSIBLE_AI.md) · [Security](SECURITY.md) · [Threat model](docs/threat-model.md) · [Legal review still needed](docs/legal-review.md)
- **Follow it**: [Product requirements](docs/01-product-requirements.md) · [Roadmap](ROADMAP.md) · [Backlog](docs/08-backlog.md) · [Changelog](CHANGELOG.md)

## Licence

[Apache 2.0](LICENSE). The included fonts have the SIL Open Font License.
