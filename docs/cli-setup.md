# Install and configure the `tablon` CLI

This guide installs the `tablon` command once so it works from every project and
every new terminal. It is written for humans and coding agents: every step is a
command you can run and verify.

The CLI talks REST to a Tablon server and never opens the database. You need the
binary on `PATH` and a reachable server URL. Command reference, output modes and
exit codes live in [`cli/README.md`](../cli/README.md).

## Prerequisites

- **Go 1.27+** to install with `go install` or build from source. The module
  requires Go 1.27.4. Release archives need no Go.
- A **reachable Tablon server**, for example `https://tablon.example.com`, and
  its token if the server sets `TABLON_API_TOKEN`.
- **macOS, Linux or Windows** on amd64 or arm64.

## Install

Pick one option. Option A is the fastest when Go is installed.

### A. `go install`

```bash
go install github.com/pablogtrz/tablon/cli/tablon@latest
```

The binary lands in `$(go env GOBIN)`, or `$(go env GOPATH)/bin` when `GOBIN` is
empty. Confirm it before changing `PATH`:

```bash
"$(go env GOPATH)/bin/tablon" version
```

The repository has no version tags yet, so `@latest` resolves to the newest
commit on the default branch as a pseudo-version. Pin a tag, pseudo-version or
full commit for reproducible installs:

```bash
go install github.com/pablogtrz/tablon/cli/tablon@<version-or-commit>
```

### B. Release archive

Releases publish a CLI-only archive, `tablon-cli_VERSION_OS_ARCH.tar.gz` (`.zip`
on Windows), plus `SHA256SUMS`. Verify before running it:

```bash
# Replace VERSION/OS/ARCH, for example 0.1.0_linux_amd64.
curl -LO https://github.com/pablogtrz/tablon/releases/latest/download/tablon-cli_VERSION_OS_ARCH.tar.gz
curl -LO https://github.com/pablogtrz/tablon/releases/latest/download/SHA256SUMS
shasum -a 256 -c SHA256SUMS     # macOS
sha256sum -c SHA256SUMS          # Linux
tar -xzf tablon-cli_VERSION_OS_ARCH.tar.gz
sudo install -m 0755 tablon /usr/local/bin/tablon
```

On Windows, download the `.zip`, extract it and copy `tablon.exe` into a
directory on your `PATH`. Downloads are available after the first `v*.*.*` tag;
until then use option A or C. The release runbook is in
[`release.md`](release.md).

### C. From a source checkout

Use this for development or when you do not want a published module:

```bash
git clone https://github.com/pablogtrz/tablon.git
cd tablon
go build -trimpath -o "$(go env GOPATH)/bin/tablon" ./cli/tablon
```

Windows PowerShell:

```powershell
go build -trimpath -o "$(go env GOPATH)/bin/tablon.exe" ./cli/tablon
```

A plain build reports `tablon dev (commit unknown, built unknown)`. To stamp the
version, commit and date, add the `-ldflags` from [`release.md`](release.md).

## Put the binary on `PATH`

Add the directory that holds the binary to your user `PATH`, then open a new
terminal. This is the step that makes `tablon` global.

### Windows (PowerShell)

```powershell
$goBin = Join-Path (go env GOPATH) "bin"   # usually %USERPROFILE%\go\bin
# If Go lives in a custom directory, point at it instead:
# $goBin = "D:\Programas\Go\bin"

$userPath = [Environment]::GetEnvironmentVariable("Path", "User")
if ($userPath -notlike "*$goBin*") {
  [Environment]::SetEnvironmentVariable("Path", "$($userPath.TrimEnd(';'));$goBin", "User")
}
```

Prefer `SetEnvironmentVariable` over `setx PATH "%PATH%;..."`: `setx` truncates
long `PATH` values and can corrupt them. The change applies to terminals opened
after this command; the current one keeps its old `PATH`.

### macOS and Linux

```bash
# zsh (default macOS)
echo 'export PATH="$PATH:$(go env GOPATH)/bin"' >> ~/.zshrc
# bash
echo 'export PATH="$PATH:$(go env GOPATH)/bin"' >> ~/.bashrc
```

With option B the binary is already in `/usr/local/bin`, which is normally on
`PATH`. Use `~/.profile` for shells that do not read `.zshrc` or `.bashrc`.

Verify in a fresh terminal:

```bash
tablon version
```

## Configure the server

The CLI reads two environment variables, with per-command overrides:

| Setting | Default | Purpose |
|---|---|---|
| `TABLON_CLI_URL` | `http://127.0.0.1:8448` | API base URL |
| `TABLON_CLI_TOKEN` | empty | Bearer token, when the server requires one |
| `--url` | env value | Per-command URL override |
| `--token` | env value | Per-command token override |
| `--timeout` | `15s` | Request timeout |

Point it at your server. Prefer HTTPS when the server is not on loopback:

```bash
export TABLON_CLI_URL="https://tablon.example.com"
export TABLON_CLI_TOKEN="<token>"
```

Persist them so every project and shell inherits the values.

Windows (PowerShell), applies to new terminals:

```powershell
[Environment]::SetEnvironmentVariable("TABLON_CLI_URL", "https://tablon.example.com", "User")
[Environment]::SetEnvironmentVariable("TABLON_CLI_TOKEN", "<token>", "User")
```

macOS and Linux: add the two `export` lines to `~/.zshrc` or `~/.bashrc`.

Do not commit tokens or put them in a repository file. For CI and shared
machines, inject `TABLON_CLI_TOKEN` from a secret store rather than a profile.
Server-side token guidance is in [`self-hosting.md`](self-hosting.md).

## Verify the install

```bash
tablon version
tablon --help
tablon project list --compact
```

`project list` proves the binary, `PATH`, URL and token all work. Exit codes:
`0` success, `1` runtime/API/network failure, `2` usage/configuration error.
`401 unauthorized` means the token is missing or wrong; `connection refused`
means the URL or port is wrong or the server is down.

Use `--compact` for routine reads and `--json` when parsing. Do not parse the
default human output.

## Install the agent adapter (optional)

The CLI is what agents call; `agent/Tablon.md` teaches them how. Install it once
in the client's global directory so every project inherits it:

| Client | Global path |
|---|---|
| Claude Code | `~/.claude/agents/Tablon.md` |
| OpenCode | `~/.config/opencode/agents/Tablon.md` |
| Codex | `~/.codex/agents/tablon.toml` |

Per-client details and fallbacks are in [`agent/README.md`](../agent/README.md).
The adapter defines the connection and guardrails only; workflow policy belongs
to the host repository.

## Troubleshooting

| Symptom | Check |
|---|---|
| `tablon: command not found` | The bin directory is not on `PATH`, or the terminal was opened before the change. Open a new terminal and run `tablon version`. |
| `go: command not found` | Install Go 1.27+ and add its `bin` directory to `PATH`. |
| `tablon version` shows `dev` | Expected for a source build without `-ldflags`; it is not an install failure. |
| `connection refused` | `TABLON_CLI_URL` host/port is wrong, or the server is not running. |
| `401 unauthorized` | Set `TABLON_CLI_TOKEN` to the server's `TABLON_API_TOKEN`. |
| `@latest` cannot be fetched | A proxy blocks the module proxy. Set `GOPROXY` or build from a checkout (option C). |
| TLS or certificate error | Use the `https://` URL your proxy serves; do not disable verification. |

## For agents

Run these steps in order and stop to ask the user for any value you do not have.
Never invent a server URL or token, and never commit a token.

1. Detect the OS and shell.
2. Check `go version`; require Go 1.27+ for options A and C. Use a release
   archive (option B) when Go is absent and a release exists.
3. Install with option A (`go install ...@latest`), then confirm the binary
   exists in `$(go env GOPATH)/bin`.
4. Add that directory to the user `PATH` for the detected OS.
5. Ask for `TABLON_CLI_URL` and, if needed, `TABLON_CLI_TOKEN`; persist them as
   user environment variables, not repository files.
6. Open a new shell context and verify with `tablon version` and
   `tablon project list --compact`.
7. Report the binary path, configured URL (never the token) and the verify
   result.
