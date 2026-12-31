# Upgrade

1. Download an export, and make a [server backup](backup-restore.md).
2. Read the [changelog](../../CHANGELOG.md).
3. Then:

```bash
git pull
docker compose up -d --build
```

The database is updated before the app starts. If you use the https file, repeat the same `-f` options as when you installed.

**On Render or Railway**, choose *Sync fork* in your copy on GitHub. The host builds the new version.

**To go back**, use the older version of the code together with the database backup from before the upgrade. An older app does not work with a newer database.
