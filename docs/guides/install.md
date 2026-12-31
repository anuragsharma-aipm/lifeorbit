# Install LifeOrbit on your computer

You need a computer with 4 GB of memory and 5 GB of free disk space. No programming is needed. Allow 15 minutes.

## 1. Install Docker

Docker runs LifeOrbit in its own box, apart from your other programs.

- **Windows 10 or 11**: install [Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/), and accept "Use WSL 2". Restart, open Docker Desktop, and wait until it says that the engine is running.
- **macOS**: install [Docker Desktop](https://docs.docker.com/desktop/setup/install/mac-install/). Choose Apple silicon or Intel (see the Apple menu, About This Mac). Open it once.
- **Linux**: install [Docker Engine](https://docs.docker.com/engine/install/) with the Compose plugin. Add yourself to the `docker` group, or put `sudo` before the commands.

## 2. Get LifeOrbit

With Git: `git clone https://github.com/anuragsharmasuccess-eng/lifeorbit.git`

Without Git: on the GitHub page choose **Code**, then **Download ZIP**, and unpack it.

## 3. Start it

Open a terminal **in the lifeorbit folder**. On Windows, open the folder, click the address bar, type `powershell` and press Enter. On a Mac, right-click the folder and choose *New Terminal at Folder*.

```bash
cp .env.example .env
docker compose up -d
```

The first time takes about 3 to 10 minutes. Then open **http://localhost:3000**.

## 4. Set it up

Choose your language and time zone, create your account, and skip anything you do not need. Then say what you would like to change about your life.

## Every day

It starts again with Docker. To stop it, run `docker compose stop`. To start it, run `docker compose start`.

**On your phone, at home:** add `BIND=0.0.0.0` to the `.env` file, run `docker compose up -d`, and open `http://YOUR-COMPUTER-ADDRESS:3000` on the same Wi-Fi. This connection is not encrypted, so do it only on a network you trust. For use anywhere, [put it online](cloud.md).

**To remove it:** `docker compose down` keeps your records. `docker compose down -v` deletes them for ever.

Something wrong? See [troubleshooting](troubleshooting.md).
