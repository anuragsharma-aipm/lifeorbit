# Backup and restore

| | Protects against | Contains | Opens with |
|---|---|---|---|
| **Export** (Settings, Data management) | Losing the server, or moving | All your records, readable, without keys or passwords | Any LifeOrbit |
| **App backup** (Settings, Backups) | A mistake you want to undo | One account, encrypted | This server's key |
| **Server backup** (below) | Losing the server, for every account | Everything | The files together |

## Your own records

Choose **Download my information** once a month, and keep the file somewhere safe. It is not encrypted. To restore, create an account on any LifeOrbit, choose *I already have a LifeOrbit export*, and pick the file. It replaces what is there. Agents return paused, and AI keys must be entered again.

## The whole server

On Windows, run these in Git Bash or WSL, because PowerShell changes the files.

```bash
docker compose exec -T db pg_dump -U lifeorbit -Fc lifeorbit > lifeorbit.dump
docker compose exec -T api tar -C /data -cf - . > lifeorbit-data.tar      # the encryption key and app backups
```

Keep both together, away from the server, and private: `secret.key` opens encrypted records. If you set `SECRET_KEY` yourself, keep that too.

To restore on a new server, with the same `.env`:

```bash
docker compose up -d --wait api
docker compose exec -T api tar -C /data -xf - < lifeorbit-data.tar
docker compose exec -T db pg_restore -U lifeorbit -d lifeorbit --clean --if-exists < lifeorbit.dump
docker compose up -d && docker compose restart api
```

Try a restore before you need it. On Render or Railway, use the export, and the host's own database backups.
