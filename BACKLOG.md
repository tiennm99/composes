# Backlog

Candidates not yet picked. Any item may be dropped: delete it and give the
reason in the commit message.

## Workspace tools helper

Not needed for now. Move the CLIs that `orca`, `t3code` and `code-server`
install with apt or `.deb` today into the home volume (`~/.local/bin`), from
each vendor's own release binary or install script, so they survive a
redeploy and update without a rebuild. Packages with shared libraries, a
daemon, headers, fonts or files in `/etc`, and tools with no vendor binary,
stay apt in the image. Scope: Ubuntu 26.04 base images only.

- **Helper:** one POSIX shell script with a recipe per tool and the commands
  `list`, `status`, `install`, `update`, `remove` and `self-update`. It counts
  a tool as installed when `command -v` finds it, checks the vendor's
  checksum when one is published, never uses `sudo`, and never upgrades at
  boot.
- **Env:** `WORKSPACE_TOOLS_MODE` is `none` (no copy), `copy` (copy the helper
  to `~/.local/bin`, install nothing) or `install` (also install the missing
  tools from `WORKSPACE_TOOLS` in the background, without blocking start).
- **Recipes:** release binaries for `gh`, `glab`, `sops`, `age`, the Docker CLI
  with compose and buildx, `rclone` and `restic`. Also the coding agents'
  official install scripts: Claude Code, Codex, Antigravity CLI (`agy`) and
  `ak`. Not `ripgrep`, `fd`, `bat`, `delta`, `jq`, `fzf`, `shellcheck`,
  `shfmt` or `hyperfine`: they stay apt.
- **Open decisions:** whether the helper lives at the repo root and is fetched
  by `ADD <url>`, which redeploys nothing when a recipe changes (check that
  Coolify's builder handles that), or is copied into each service directory;
  whether `code-server` (Debian base, its CLIs kept in the image by choice) is
  in scope; the default mode and list; the name.

Install sources for each tool: `docs/workspace-tools.md`.
