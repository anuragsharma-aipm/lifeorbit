# Troubleshooting

First look at `docker compose ps` and `docker compose logs --tail 100`.

| What you see | What to do |
|---|---|
| `Cannot connect to the Docker daemon` | Open Docker Desktop and wait until it is running |
| `port is already allocated` | Add `WEB_PORT=3001` to `.env`, run `docker compose up -d`, open http://localhost:3001 |
| The page does not open | Wait a minute after the first start. `web` must say `Up`, and `api` must say `healthy` |
| "The background worker is not answering" | `docker compose restart worker` |
| I sign in, and I am asked again | You use http with an https `PUBLIC_URL`. Open the https address, or correct `PUBLIC_URL` |
| I forgot my password | `docker compose run --rm api reset-password you@example.org`. This also turns off two-step sign-in |
| "The setup code is not right" | It is `SETUP_CODE` in `.env` or in your host's environment settings |
| The AI key is rejected | Copy it again without spaces. Check that the account has API credit. A chat subscription is not enough |
| Ollama cannot be reached | Use `http://host.docker.internal:11434`. See [the Ollama steps](ai-providers.md#ollama-so-that-nothing-leaves-your-home) |
| A news feed or calendar fails | Open the address in a browser. It must show XML or start with `BEGIN:VCALENDAR` |
| An agent did not run | Is it Active? Is its time zone right? Runs that are more than 12 hours late are skipped |
| "Encrypted records cannot be read" after moving | The old `SECRET_KEY`, or `secret.key` in the data volume, is missing |

Still stuck? Open an issue with the version from *Settings, Help*, and the log without personal details.
