# System architecture

LifeOrbit is a modular monolith: one codebase, one image, one database.

```mermaid
flowchart LR
  B[Browser or installed web app] -->|https, one address| W[Web: Next.js on Node.js]
  W -->|private network| A[API: FastAPI on Python]
  A --> D[(PostgreSQL)]
  K[Worker: Python] --> D
  A --> F[(Data folder: key and backups)]
  K --> F
  A -. only if connected .-> P[AI provider]
  K -. only if connected .-> P
  K -. only if added .-> S[News, calendar, weather, email]
```

| Part | What it does | Code |
|---|---|---|
| Web | Pages, languages, and a proxy for `/api`. Holds no secrets and no records | `frontend/` |
| API | Rules, permissions, analytics, exports. Documented at `/api/docs` | `backend/app/main.py`, `modules/` |
| Worker | Scheduled agents, feeds, reviews, backups, retention | `backend/app/scheduling.py` |
| AI gateway | The only way to a model. Applies local-only, journal, cost and fallback rules, and records each request | `backend/app/ai/` |

## Decisions, and why

**The job queue is in PostgreSQL. There is no Redis or Celery.** A personal server runs a few jobs a day. Rows locked with `SKIP LOCKED`, a 15-minute lease and three attempts survive restarts, are saved in the same transaction as the records they concern, and leave one less service to run, secure and pay for. A unique key on agent and time means that a scheduled run happens once, even with two workers. If queues ever become the limit, only `scheduling.py` changes.

**One image with five commands** (`web`, `api`, `worker`, `migrate`, `all`). Docker Compose runs them separately. `all` runs everything in one container for a small cloud instance, using about 140 MB of memory.

**The browser talks to one address.** The API has no public port and no cross-site access. A strict content security policy blocks anything from other origins. Fonts and icons are included.

**Errors are codes.** The API never sends sentences for a person to read, and the web app translates each code. Text that the server writes (reports, agent briefings) comes from `backend/app/locales`.

**Missing is not zero.** Analytics are pure functions in `modules/calc.py` with their own tests.

## Scale and limits

The web and API parts keep no state in memory, so several copies can run behind a load balancer when they share the same `SECRET_KEY` and database. Several workers are safe too. Backups made in the app go to the data folder of the container that made them, so use one shared folder, or rely on database backups. Expect a small server to be comfortable for a household or small community. Larger loads have not been measured.
