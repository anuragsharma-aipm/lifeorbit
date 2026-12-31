# Repository

```
backend/
  app/main.py            starts the API
  app/scheduling.py      the worker: queue, schedules, retention, backups
  app/cli.py             commands for the server's owner
  app/models.py          every table
  app/core/              settings, encryption, sign-in, safe web requests, distress check
  app/ai/                adapters (one per API style) and the gateway with all rules
  app/modules/           one file per subject; calc.py holds the formulas
  app/agent_templates/   ten agents in two languages
  app/locales/           text that the server writes
  alembic/               migrations
  tests/
frontend/
  app/                   pages; (app)/ is behind sign-in
  components/            shared parts; settings/ has one file per group
  lib/                   API client, languages, types
  messages/              every text, one file per language
  scripts/check-i18n.mjs fails when a text is missing in a language
  e2e/                   browser tests
docker/run.py            starts one part, or all
Dockerfile, docker-compose.yml, docker-compose.cloud.yml, render.yaml
docs/                    design documents, guides and screenshots
```
