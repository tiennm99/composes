#!/bin/sh
set -eu

# Give coder DEFAULT_WORKSPACE and enter it, the folder code-server opens.
if [ -n "${DEFAULT_WORKSPACE:-}" ]; then
  if [ "$(stat -c %u "$DEFAULT_WORKSPACE" 2>/dev/null)" != "$(id -u)" ]; then
    sudo install -d -o coder -g coder "$DEFAULT_WORKSPACE"
  fi
  cd "$DEFAULT_WORKSPACE"
fi

# Add coder to the group that owns the mounted Docker socket, then restart
# under that group.
if [ -S /var/run/docker.sock ]; then
  gid=$(stat -c %g /var/run/docker.sock)
  if ! id -G | tr ' ' '\n' | grep -qx "$gid"; then
    group=$(getent group "$gid" | cut -d: -f1)
    if [ -z "$group" ]; then
      group=docker-host
      sudo groupadd -g "$gid" "$group"
    fi
    sudo usermod -aG "$group" coder
    exec sudo -E setpriv --reuid=coder --regid=coder --init-groups \
      env PATH="$PATH" USER=coder /usr/bin/entrypoint.sh "$@"
  fi
fi

# Start the image's own entrypoint.
exec /usr/bin/entrypoint.sh "$@"
