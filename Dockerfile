# One image runs every part of LifeOrbit: `web`, `api`, `worker`, `migrate`, or `all` of them for a small cloud instance.

FROM node:22-slim AS web
WORKDIR /src
ENV NEXT_TELEMETRY_DISABLED=1
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build && cp -r .next/static .next/standalone/.next/static && cp -r public .next/standalone/public

FROM python:3.13-slim AS python
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never UV_PROJECT_ENVIRONMENT=/venv
RUN pip install --no-cache-dir uv==0.9.*
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-dev

FROM python:3.13-slim
LABEL org.opencontainers.image.title="LifeOrbit" org.opencontainers.image.licenses="Apache-2.0" \
      org.opencontainers.image.source="https://github.com/anuragsharmasuccess-eng/lifeorbit"
ENV PATH=/venv/bin:$PATH PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 NODE_ENV=production DATA_DIR=/data
RUN useradd --uid 10001 --create-home lifeorbit && mkdir /data && chown lifeorbit /data
COPY --from=web /usr/local/bin/node /usr/local/bin/node
COPY --from=python /venv /venv
COPY --from=web /src/.next/standalone /app/web
COPY backend/ /app/backend/
COPY docker/run.py /app/run.py
WORKDIR /app
# run.py gives /data to the user "lifeorbit" (10001) and becomes that user before it starts anything.
VOLUME /data
EXPOSE 3000
ENTRYPOINT ["python", "/app/run.py"]
CMD ["all"]
