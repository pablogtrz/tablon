# Security policy

## Supported versions

Security fixes target the latest `v0.1.x` release. Older or unreleased versions
are best-effort.

## Reporting a vulnerability

Please do **not** open a public issue for a security problem. Use GitHub's
private vulnerability reporting on the repository's **Security** tab
("Report a vulnerability"). Include:

- the affected version (`tablond --version` or `tablon version`);
- how Tablon is deployed (Docker Compose, binary, reverse proxy);
- a minimal reproduction and the impact you believe it has;
- any relevant logs with tokens, personal data and database contents removed.

There is no formal SLA yet, but reports are treated as the highest priority.

## Deployment notes

- Auth is optional and empty by default. Set `TABLON_API_TOKEN` before exposing
  `/api/v1` beyond `127.0.0.1`; a token grants full API access.
- `/health` and `/ready` are public by design.
- Tablon does not terminate TLS. Use a reverse proxy for HTTPS.
- The UI keeps the token in `sessionStorage`; closing the browser session
  clears it.
- Logs never include the token. Do not put secrets in `.env.example` or commit
  `.env` files.

See [`docs/self-hosting.md`](docs/self-hosting.md) for the full deployment and
backup guidance.
