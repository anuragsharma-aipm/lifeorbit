# Contributing

Thank you for helping. Code, translations, accessibility checks, documentation and honest feedback all count.

## Before you write code

Open an issue for anything larger than a fix. LifeOrbit says no to streak pressure, leaderboards, guilt, advertising, telemetry, required accounts and features that work with only one AI provider.

## Run it for development

You need Python 3.12 or newer with [uv](https://docs.astral.sh/uv/), Node.js 22 and PostgreSQL 16 or newer.

```bash
docker run -d --name lo-db -p 5432:5432 -e POSTGRES_USER=lifeorbit -e POSTGRES_PASSWORD=dev -e POSTGRES_DB=lifeorbit postgres:17-alpine
docker exec lo-db createdb -U lifeorbit lifeorbit_test

cd backend && uv sync
export DATABASE_URL=postgresql://lifeorbit:dev@localhost:5432/lifeorbit
uv run alembic upgrade head
uv run uvicorn app.main:app --reload      # http://localhost:8000/api/docs
uv run python -m app.scheduling           # the worker, in a second terminal

cd frontend && npm ci && npm run dev      # http://localhost:3000
```

## Check your change

```bash
cd backend  && uv run pytest && uv run ruff check .
cd frontend && npm run typecheck && npm run lint && npm run check:i18n
```

The browser tests need a LifeOrbit with an empty database:

```bash
docker compose -f docker-compose.yml -f docker/e2e.yml up -d --build --wait
cd frontend && npx playwright install chromium && E2E_OUTSIDE_HOST=host.docker.internal npx playwright test
```

## House rules

- Every text a person reads is in `messages/en-GB.json` **and** `messages/hi-IN.json`. If you do not know one of the languages, say so in the pull request, and someone will help.
- Every query is limited to the signed-in person. Use `me.all`, `me.owned` and the other helpers in `core/deps.py`, and add a test in which another account tries.
- Agents get data from `READERS` only. They never receive a tool that acts.
- A number on the screen can be opened to show its formula. Missing information is unknown, and never zero.
- After changing a model, run `uv run alembic revision --autogenerate -m "what changed"` and read the result.
- Keep pull requests small. Do not include real records, keys or invented results.

By contributing you agree that your work is licensed under Apache 2.0.
