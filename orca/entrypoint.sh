#!/usr/bin/env bash
set -euo pipefail

# Add ubuntu to the group that owns the mounted Docker socket, then restart
# under that group.
if [[ -S /var/run/docker.sock ]]; then
  gid=$(stat -c %g /var/run/docker.sock)
  if ! id -G | tr ' ' '\n' | grep -qx "$gid"; then
    group=$(getent group "$gid" | cut -d: -f1 || true)
    if [[ -z "$group" ]]; then
      group=docker-host
      sudo groupadd -g "$gid" "$group"
    fi
    sudo usermod -aG "$group" ubuntu
    exec sudo -E setpriv --reuid=ubuntu --regid=ubuntu --init-groups \
      env PATH="$PATH" HOME="$HOME" USER=ubuntu "$0" "$@"
  fi
fi

# Give ubuntu /workspace and enter it, the default folder for new terminals.
if [[ ! -O /workspace ]]; then
  sudo install -d -o ubuntu -g ubuntu /workspace
fi
cd /workspace

# On every start, install the latest Orca release's AppImage into ~/.local/bin
# when it differs from the installed one, checked against the SHA-256 digest
# GitHub records for the asset. ~/.local/bin/orca-ide.version holds the tag.
app="$HOME/.local/bin/orca-ide"
stamp="$app.version"
mkdir -p "$HOME/.local/bin"
case "$(uname -m)" in
  aarch64) asset=orca-linux-arm64.AppImage ;;
  *) asset=orca-linux.AppImage ;;
esac
if release=$(curl -fsSL https://api.github.com/repos/stablyai/orca/releases/latest); then
  tag=$(jq -r .tag_name <<<"$release")
  digest=$(jq -r --arg a "$asset" '.assets[] | select(.name == $a) | .digest' <<<"$release")
  if [[ ! -x "$app" || "$(cat "$stamp" 2>/dev/null)" != "$tag" ]]; then
    if [[ "$digest" != sha256:* ]]; then
      echo "entrypoint: release $tag has no SHA-256 digest for $asset" >&2
      exit 1
    fi
    curl -fsSL -o "$app.part" \
      "https://github.com/stablyai/orca/releases/download/$tag/$asset"
    if ! echo "${digest#sha256:}  $app.part" | sha256sum -c --quiet -; then
      rm -f "$app.part"
      echo "entrypoint: $asset of $tag does not match its SHA-256 digest" >&2
      exit 1
    fi
    chmod +x "$app.part"
    mv "$app.part" "$app"
    echo "$tag" >"$stamp"
    echo "entrypoint: installed Orca $tag"
  fi
elif [[ -x "$app" ]]; then
  echo "entrypoint: cannot check the latest Orca release; starting the installed $(cat "$stamp" 2>/dev/null || echo version)" >&2
else
  echo "entrypoint: cannot reach the GitHub API to download Orca" >&2
  exit 1
fi

# Empty ~/.zshrc when missing.
touch "$HOME/.zshrc"

# Which pairing link the server prints on start.
case "${ORCA_PAIRING:-runtime}" in
  runtime) pairing=() ;;
  mobile) pairing=(--mobile-pairing) ;;
  none) pairing=(--no-pairing) ;;
  *)
    echo "entrypoint: ORCA_PAIRING must be runtime, mobile or none" >&2
    exit 64
    ;;
esac

# orca serve on port 6768, advertising the public wss:// address.
exec "$app" serve --port 6768 \
  --pairing-address "$ORCA_PAIRING_ADDRESS" "${pairing[@]}"
