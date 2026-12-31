# API

Everything in the app uses the same API. The full reference is made from the code: open `/api/docs` when you run the API for development (http://localhost:8000/api/docs), or read `/api/openapi.json` on your own server.

```bash
B=http://localhost:3000/api/v1
curl -c jar -H 'X-LifeOrbit: 1' -H 'Content-Type: application/json' -d '{"email":"you@example.org","password":"…"}' $B/auth/login
curl -b jar $B/goals
curl -b jar -H 'X-LifeOrbit: 1' -H 'Content-Type: application/json' -d '{"title":"Call Meera","date":"2027-01-04"}' $B/tasks
```

- Every request that changes something needs the header `X-LifeOrbit: 1`.
- An error is `{"error": {"code": "goal_not_found", "params": {}}}`. The texts are in `frontend/messages`, under `errors`.
- There are no API tokens yet. Before 1.0, details may change between versions.
