# Workspace tools

The workspace images (`orca`, `t3code`, `code-server`) carry only a shell, git
and build tools. Install any other tool you want yourself, into the home volume,
so it survives a redeploy and updates without a rebuild:

- binaries in `~/.local/bin`, which is on `PATH`;
- Docker CLI plugins in `~/.docker/cli-plugins/`;
- fonts in `~/.local/share/fonts/`.

Each block below was run in the three images on amd64 (Ubuntu 26.04 and
Debian 13); on arm64 only its download URLs were checked. Start every block
with these lines; run a block again to update that tool.

```sh
mkdir -p ~/.local/bin && cd "$(mktemp -d)"
arch=$(dpkg --print-architecture)
latest() { curl -fsSLI -o /dev/null -w '%{url_effective}' "$1" | sed 's|.*/v||'; }
```

`latest` returns the version of a release tagged `v<version>`. For a project
whose tags have no `v`, the block reads the tag itself.

## GitHub CLI (`gh`)

```sh
v=$(latest https://github.com/cli/cli/releases/latest)
curl -fsSL "https://github.com/cli/cli/releases/download/v$v/gh_${v}_linux_$arch.tar.gz" | tar -xz
install -m 755 "gh_${v}_linux_$arch/bin/gh" ~/.local/bin/
```

## GitLab CLI (`glab`)

```sh
v=$(latest https://gitlab.com/gitlab-org/cli/-/releases/permalink/latest)
curl -fsSL "https://gitlab.com/gitlab-org/cli/-/releases/v$v/downloads/glab_${v}_linux_$arch.tar.gz" | tar -xz bin/glab
install -m 755 bin/glab ~/.local/bin/
```

## Docker CLI with Compose and Buildx

The workspace services mount no Docker socket, so the client needs a daemon it
can reach, such as a remote host over SSH (`DOCKER_HOST=ssh://user@host`).

```sh
v=$(curl -fsSL "https://download.docker.com/linux/static/stable/$(uname -m)/" | grep -o 'docker-[0-9.]*\.tgz' | sort -V | tail -1)
curl -fsSL "https://download.docker.com/linux/static/stable/$(uname -m)/$v" | tar -xz docker/docker
install -m 755 docker/docker ~/.local/bin/
mkdir -p ~/.docker/cli-plugins
curl -fsSL -o ~/.docker/cli-plugins/docker-compose "https://github.com/docker/compose/releases/latest/download/docker-compose-linux-$(uname -m)"
v=$(latest https://github.com/docker/buildx/releases/latest)
curl -fsSL -o ~/.docker/cli-plugins/docker-buildx "https://github.com/docker/buildx/releases/download/v$v/buildx-v$v.linux-$arch"
chmod 755 ~/.docker/cli-plugins/docker-compose ~/.docker/cli-plugins/docker-buildx
```

## SOPS

```sh
v=$(latest https://github.com/getsops/sops/releases/latest)
curl -fsSL -o ~/.local/bin/sops "https://github.com/getsops/sops/releases/download/v$v/sops-v$v.linux.$arch"
chmod 755 ~/.local/bin/sops
```

## age

```sh
v=$(latest https://github.com/FiloSottile/age/releases/latest)
curl -fsSL "https://github.com/FiloSottile/age/releases/download/v$v/age-v$v-linux-$arch.tar.gz" | tar -xz
install -m 755 age/age age/age-keygen ~/.local/bin/
```

## ripgrep (`rg`)

```sh
v=$(curl -fsSLI -o /dev/null -w '%{url_effective}' https://github.com/BurntSushi/ripgrep/releases/latest); v=${v##*/}
curl -fsSL "https://github.com/BurntSushi/ripgrep/releases/download/$v/ripgrep-$v-$(uname -m)-unknown-linux-musl.tar.gz" | tar -xz
install -m 755 "ripgrep-$v-$(uname -m)-unknown-linux-musl/rg" ~/.local/bin/
```

## jq

```sh
curl -fsSL -o ~/.local/bin/jq "https://github.com/jqlang/jq/releases/latest/download/jq-linux-$arch"
chmod 755 ~/.local/bin/jq
```

## ShellCheck

```sh
v=$(latest https://github.com/koalaman/shellcheck/releases/latest)
curl -fsSL "https://github.com/koalaman/shellcheck/releases/download/v$v/shellcheck-v$v.linux.$(uname -m).tar.gz" | tar -xz
install -m 755 "shellcheck-v$v/shellcheck" ~/.local/bin/
```

## rclone

Its own `install.sh` writes to `/usr/bin` with `sudo`; this takes the release
zip instead. `rclone selfupdate` also updates it afterwards.

```sh
curl -fsSL -o rclone.zip "https://downloads.rclone.org/rclone-current-linux-$arch.zip"
unzip -q -o -j rclone.zip '*/rclone'
install -m 755 rclone ~/.local/bin/
```

## Fonts

Put font files in `~/.local/share/fonts/`. For example, Cascadia Code with
Nerd Font symbols:

```sh
mkdir -p ~/.local/share/fonts
v=$(latest https://github.com/microsoft/cascadia-code/releases/latest)
curl -fsSL -o cascadia.zip "https://github.com/microsoft/cascadia-code/releases/download/v$v/CascadiaCode-$v.zip"
unzip -q -o -j cascadia.zip ttf/CascadiaCodeNF.ttf ttf/CascadiaCodeNFItalic.ttf -d ~/.local/share/fonts
if command -v fc-cache >/dev/null; then fc-cache -f ~/.local/share/fonts; fi
```

## Coding agents

Each installer writes to home on its own:

- Claude Code: `curl -fsSL https://claude.ai/install.sh | bash`
- Codex: `curl -fsSL https://chatgpt.com/codex/install.sh | CODEX_NON_INTERACTIVE=1 sh`
- Antigravity CLI: `curl -fsSL https://antigravity.google/cli/install.sh | bash`
- ak: `curl -fsSL https://agentkit.best/install.sh | sh`

## Other tools

Take the Linux binary for your architecture from the project's latest release
and put it in `~/.local/bin`:

- fd: <https://github.com/sharkdp/fd/releases/latest>
- bat: <https://github.com/sharkdp/bat/releases/latest>
- delta: <https://github.com/dandavison/delta/releases/latest>
- fzf: <https://github.com/junegunn/fzf/releases/latest>
- shfmt: <https://github.com/mvdan/sh/releases/latest>
- hyperfine: <https://github.com/sharkdp/hyperfine/releases/latest>
- restic: <https://github.com/restic/restic/releases/latest>
  (`restic self-update` afterwards)

Tools with no standalone binary (`psql`, `sqlite3`, `redis-cli`, `dig`, `tmux`,
a browser and its libraries) come only from the distro: `sudo apt
install` them when needed. They live in the container, so a redeploy removes them.
