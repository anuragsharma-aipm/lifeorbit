# Put your private copy online

LifeOrbit runs on any host that can run a container and PostgreSQL. It needs about 512 MB of memory. Nothing in it belongs to one cloud, and you can move at any time with an export.

**Always, on the internet:** choose a `SETUP_CODE`, so that nobody else can claim your new server; use https; turn on two-step sign-in; and save your `SECRET_KEY` somewhere safe.

| | Good for | Effort |
|---|---|---|
| [Render](#render-the-fewest-steps) | No server knowledge at all | A form, about 10 minutes |
| [Railway](#railway) | Paying for what you use | A few more clicks |
| [Your own small server](#a-server-of-your-own) | Lowest cost for the most control | A terminal, about 30 minutes |
| [Azure, AWS, Google Cloud](#azure-aws-and-google-cloud) | You already have an account | Depends on you |
| [Vercel](#vercel) | Only the web part | Not suitable alone |
| [Raspberry Pi](#raspberry-pi) | At home | A terminal |

**What we have tested:** the single container at 512 MB and half a processor, the Compose installation, and the https set-up with a local certificate. The steps for each named host follow its documentation, and have not yet been tried on a real account. Please report what is wrong.

## Render, the fewest steps

The file `render.yaml` describes everything: LifeOrbit, a private PostgreSQL database, a disk for backups, and a random secret key.

1. Copy the project to your own GitHub account (**Fork**), and create an account at [render.com](https://render.com) with GitHub.
2. In Render choose **New**, then **Blueprint**, and pick your copy.
3. Render asks for `SETUP_CODE`. Type a phrase only you know. Choose **Apply**.
4. After about 10 minutes, open the address that ends in `onrender.com`, and enter your phrase once in the set-up.
5. In Render, open *lifeorbit*, *Environment*, and copy `SECRET_KEY` to your password manager.

**Cost**, from [Render's price page](https://render.com/pricing) on 31 December 2026: $7 for the app, $6 for the database, $0.30 for 1 GB of database storage and $0.25 for the disk, so about **$13.55 a month** before tax. The free plan is not a good fit, because agents need a server that stays awake. The region is Frankfurt. Change it in `render.yaml` before step 2 if you are far from there.

## Railway

1. At [railway.com](https://railway.com), choose **New project**, **Deploy from GitHub repo**, and pick your copy. Railway finds the `Dockerfile`.
2. In the project, add **Database**, **PostgreSQL**.
3. Open the LifeOrbit service, **Variables**, and add:
   - `DATABASE_URL` = `${{Postgres.DATABASE_URL}}`
   - `SECRET_KEY` = a long random text (`openssl rand -base64 32`, or your password manager)
   - `SETUP_CODE` = a phrase only you know
   - `DEMO_ENABLED` = `false`
4. Under **Settings**, **Networking**, choose **Generate domain**.
5. Optional: add a volume at `/data` for the app's own backups.

**Cost**, from [Railway's price page](https://railway.com/pricing) on 31 December 2026: $5 a month, which includes $5 of use. Memory is about $10 for each GB a month and a processor about $20. From the memory we measured, we expect a private copy to stay close to the included amount, but this is an estimate.

## A server of your own

Any Linux server with 1 GB of memory and Docker. You also need a domain name that points to it.

```bash
git clone https://github.com/anuragsharmasuccess-eng/lifeorbit.git && cd lifeorbit
cp .env.example .env
echo "DOMAIN=life.example.org" >> .env
echo "SETUP_CODE=a phrase only you know" >> .env
echo "DEMO_ENABLED=false" >> .env
docker compose -f docker-compose.yml -f docker-compose.cloud.yml up -d
```

Open ports 80 and 443 only. Caddy gets and renews the https certificate. The build needs about 2 GB of memory. On a smaller server, use the published image: add `LIFEORBIT_IMAGE=ghcr.io/anuragsharmasuccess-eng/lifeorbit:latest` to `.env` and put `--no-build` after `up -d`. The image exists after the first version is published.

## Azure, AWS and Google Cloud

The simplest way on each is a small Linux virtual machine (Azure Virtual Machines, Amazon Lightsail or EC2, Google Compute Engine), with the steps above.

To use their container services with a managed database, run one container with these settings:

| Setting | Value |
|---|---|
| Image | `ghcr.io/anuragsharmasuccess-eng/lifeorbit:latest`, or your own build of the `Dockerfile` |
| Command | none (`all` is the default) |
| Port | 3000, or the service's `PORT` |
| Health check | `/api/v1/status` |
| Copies | exactly 1, always on. Do not scale to zero: the schedules need it |
| Memory | 512 MB or more |
| `DATABASE_URL` | `postgresql://user:password@host:5432/lifeorbit?sslmode=require` |
| `SECRET_KEY`, `SETUP_CODE` | from the cloud's secret store |
| `PUBLIC_URL` | your https address |

- **Azure**: Container Apps with minimum and maximum replicas 1, and Azure Database for PostgreSQL Flexible Server.
- **Google Cloud**: Cloud Run with minimum and maximum instances 1 and CPU always allocated, and Cloud SQL for PostgreSQL over a private address.
- **AWS**: ECS on Fargate with one task behind a load balancer, and RDS for PostgreSQL.

A managed database on these clouds often costs more than everything on the list above.

## Vercel

Vercel can run the web part, and cannot run the worker or the database. If you want it there: import the repository, set the root folder to `frontend`, and set `API_URL` to an https address where the `api` command runs, together with a `worker` elsewhere. This makes your API public and gives you two places to look after, so we do not recommend it.

## Raspberry Pi

A Raspberry Pi 4 or 5 with a 64-bit system and 4 GB of memory works like any Linux computer: follow [the installation guide](install.md). Use an SSD rather than an SD card for the database. To reach it from outside safely, use a private network such as Tailscale or WireGuard instead of opening a port.
