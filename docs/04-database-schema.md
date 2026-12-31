# Database

PostgreSQL 16 or newer. Every personal table has `user_id` with `ON DELETE CASCADE`, so deleting an account deletes its records. Columns marked 🔒 are encrypted. The source of truth is `backend/app/models.py`, and migrations are in `backend/alembic/versions`.

```mermaid
erDiagram
  users ||--|| profiles : has
  users ||--o{ sessions : "signs in with"
  users ||--o{ dimensions : defines
  assessments ||--|{ assessment_ratings : contains
  dimensions ||--o{ assessment_ratings : "rated in"
  dimensions ||--o{ goals : groups
  goals ||--o{ goals : "parent of"
  goals ||--o{ milestones : has
  goals ||--o{ goal_updates : "progress in"
  goals ||--o{ habits : "supported by"
  habits ||--o{ habit_logs : "logged in"
  habits ||--o{ habit_pauses : "paused by"
  goals ||--o{ tasks : "acted on by"
  ai_providers ||--o{ agents : "may power"
  agents ||--o{ agent_runs : produces
  agents ||--o{ agent_memories : remembers
  subscriptions ||--o{ feed_items : delivers
  subscriptions ||--o{ events : delivers
```

| Group | Tables | Worth knowing |
|---|---|---|
| Account | users, sessions, audit_log, rate_hits | Session tokens are stored as hashes. The two-step secret is 🔒 |
| Profile | profiles | What you wrote about yourself 🔒, meaning of balance 🔒, location 🔒 |
| Life wheel | dimensions, assessments, assessment_ratings | Each rating is kept, so past wheels can be compared. Reflections 🔒 |
| Goals | goals, goal_updates, milestones | `level` goes from purpose to weekly. `kind` decides how progress is measured |
| Habits | habits, habit_logs, habit_pauses | `minimum` is the smallest version. A pause removes days from the calculation |
| Days | tasks, checkins, activities, events | One check-in a day. Intention and evening answers 🔒 |
| Journal, learning, money | journal_entries, learning_items, transactions, budgets | Journal 🔒 |
| Dashboards, suggestions, reviews | dashboards, suggestion_decisions, reports | A dismissed suggestion stays dismissed. Review content 🔒 |
| AI | ai_providers, ai_usage, discovery_sessions | Keys 🔒. Usage stores the kinds of information sent, and not the text |
| Agents | agents, agent_runs, agent_memories | `(agent_id, scheduled_for)` is unique. Results, background and memories 🔒 |
| Sources | subscriptions, feed_items | Addresses 🔒, because private calendar links work like passwords |
| Work | jobs, worker_heartbeat, notifications | Jobs hold ids only |

Goal titles, tasks, events and money amounts are not encrypted by the app, because they are searched and calculated in the database. Encrypt the server's disk to protect them at rest.
