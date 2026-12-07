#!/bin/sh
set -eu

# Give coder DEFAULT_WORKSPACE and enter it, the folder code-server opens.
if [ -n "${DEFAULT_WORKSPACE:-}" ]; then
  if [ "$(stat -c %u "$DEFAULT_WORKSPACE" 2>/dev/null)" != "$(id -u)" ]; then
    sudo install -d -o coder -g coder "$DEFAULT_WORKSPACE"
  fi
  cd "$DEFAULT_WORKSPACE"
fi

# Start the image's own entrypoint.
exec /usr/bin/entrypoint.sh "$@"
