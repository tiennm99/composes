#!/usr/bin/env bash
set -euo pipefail

# Create and enter ~/workspace, where sessions start.
mkdir -p ~/workspace
cd ~/workspace

# Install ttyd into ~/.local/bin when missing.
mkdir -p ~/.local/bin
if ! command -v ttyd >/dev/null; then
  curl -fsSL -o ~/.local/bin/ttyd \
    "https://github.com/tsl0922/ttyd/releases/latest/download/ttyd.$(uname -m)"
  chmod +x ~/.local/bin/ttyd
fi

# Empty ~/.zshrc when missing.
touch ~/.zshrc

# ttyd on 0.0.0.0:7681 behind basic auth, one tmux session per ?arg= name.
credential="ubuntu:$PASSWORD"
unset PASSWORD
exec ttyd --port 7681 --writable --check-origin --url-arg \
  --credential "$credential" /usr/local/bin/tmux-session
