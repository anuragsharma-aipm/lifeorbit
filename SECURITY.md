# Security

## Report a problem

Please do not open a public issue. On GitHub, open **Security**, then **Report a vulnerability**. Say what you found, how to repeat it and what it could expose. Do not include real personal records. This is a volunteer project, so there is no guaranteed response time and no paid bounty.

Maintainers: turn on *Settings, Code security, Private vulnerability reporting* so that this works.

## Supported versions

Only the newest release gets fixes.

## What protects your information

- Passwords are hashed with Argon2id. Two-step sign-in with recovery codes is available. Sessions are random tokens, stored only as hashes, in an HttpOnly cookie that is secure-only on https.
- AI keys, private calendar addresses, journals, reflections, evening answers, agent results and reviews are encrypted in the database (Fernet: AES-128-CBC with HMAC-SHA256).
- Every query is limited to the signed-in account, and tests check this for each kind of record.
- Changing requests need a header that other websites cannot send. Sign-in and other sensitive requests are rate limited.
- Addresses that people enter are checked before each connection, and after each redirect, so the server cannot be used to reach private systems. The Personal Edition allows AI on your own network.
- Containers run without root rights, extra privileges or a shipped password. Only the web port is published, and by default only to your own computer.

The [threat model](docs/threat-model.md) says what is not covered.

## If your server is on the internet

Use https, set `SETUP_CODE` before the first start, turn on two-step sign-in, install updates, and keep a copy of `SECRET_KEY` and your exports elsewhere.
