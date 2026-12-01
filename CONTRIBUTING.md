# Contributing

Tablon is a small, self-hosted issue tracker. Keep changes small and focused;
open an issue first for anything larger than a fix or a narrow improvement.

Read [`AGENTS.md`](AGENTS.md) first. It is the repository map, the hard rules
and the docs index; load only the docs the task needs.

## Development

Prerequisites: Go 1.27+, Node 22.12+ and pnpm 11+.

```bash
go run ./cmd/server          # API on 127.0.0.1:8448
cd frontend && pnpm dev      # Vite on :5173, proxies /api to :8448
```

Before opening a pull request:

```bash
go test ./...
go vet ./...
go test -race ./...
cd frontend && pnpm check && pnpm test && pnpm build
```

UI changes should also be checked at 360, 390, 768, 1024 and 1440px, with
keyboard focus, reduced motion and contrast in mind. Read
[`docs/design-system.md`](docs/design-system.md) before changing tokens or
components.

## Pull requests

- Keep the diff reviewable and explain the tradeoff.
- Add or update tests for behavior changes.
- Do not add a heavy dependency without discussing it first.
- Do not commit generated assets, runtime databases or secrets.
- By contributing you agree that your changes are licensed under
  AGPL-3.0-only.
