# Workspace tools: official install sources

Where each tool comes from when installed into a workspace service's home
volume (`~/.local/bin`) instead of the image.

- gh: <https://github.com/cli/cli/releases/latest>
- glab: <https://gitlab.com/gitlab-org/cli/-/releases/permalink/latest>
- sops: <https://github.com/getsops/sops/releases/latest>
- age: <https://github.com/FiloSottile/age/releases/latest>
- Docker CLI, static tgz (only `docker/docker` is needed):
  <https://download.docker.com/linux/static/stable/>
- Docker Compose and Buildx, into `~/.docker/cli-plugins/`:
  <https://github.com/docker/compose/releases/latest>,
  <https://github.com/docker/buildx/releases/latest>
- restic: <https://github.com/restic/restic/releases/latest>
  (`restic self-update` afterwards)
- rclone: the zip from <https://rclone.org/downloads/> (`rclone selfupdate`
  afterwards); its `install.sh` writes to `/usr/bin` with `sudo`
- Claude Code: `curl -fsSL https://claude.ai/install.sh | bash`
- Codex: `curl -fsSL https://chatgpt.com/codex/install.sh | CODEX_NON_INTERACTIVE=1 sh`
- Antigravity CLI: `curl -fsSL https://antigravity.google/cli/install.sh | bash`
- ak: `curl -fsSL https://agentkit.best/install.sh | sh`
