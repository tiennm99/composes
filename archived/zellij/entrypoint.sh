#!/usr/bin/env bash
set -euo pipefail

# Create and enter ~/workspace, where sessions start.
mkdir -p ~/workspace
cd ~/workspace

# Install Zellij into ~/.local/bin when missing.
mkdir -p ~/.local/bin ~/.config/zellij
if ! command -v zellij >/dev/null; then
  curl -fsSL "https://github.com/zellij-org/zellij/releases/latest/download/zellij-$(uname -m)-unknown-linux-musl.tar.gz" \
    | tar -xzf - -C ~/.local/bin zellij
fi

# Empty Zellij config and ~/.zshrc when missing.
touch ~/.config/zellij/config.kdl ~/.zshrc

# Register PASSWORD as the login token named "password", replacing the
# previous one and its browser sessions, then hide it from the shells.
zellij web --list-tokens >/dev/null
hash=$(printf '%s' "$PASSWORD" | sha256sum | cut -d' ' -f1)
sqlite3 ~/.local/share/zellij/tokens.db <<SQL
DELETE FROM session_tokens WHERE auth_token_hash IN
  (SELECT token_hash FROM tokens WHERE name = 'password' AND token_hash != '$hash');
DELETE FROM tokens WHERE name = 'password' AND token_hash != '$hash';
INSERT OR IGNORE INTO tokens (token_hash, name) VALUES ('$hash', 'password');
SQL
unset PASSWORD hash

# Zellij web server on loopback, relayed to 0.0.0.0:8080; stop both when
# either exits or the container stops.
zellij web --ip 127.0.0.1 --port 8082 &
socat TCP-LISTEN:8080,fork,reuseaddr,nodelay TCP:127.0.0.1:8082,nodelay &
trap 'kill $(jobs -p) 2>/dev/null' TERM INT
wait -n || true
kill $(jobs -p) 2>/dev/null || true
exit 1
