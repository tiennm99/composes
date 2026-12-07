# Workspace services

A service someone works *inside* — an editor, a coding agent, a desktop,
anything with a shell — gets two named volumes: `<service>-home` for the
container user's home directory (settings, credentials, CLI logins, tools) and
`<service>-workspace` mounted at `/workspace` for the code. Point whatever
variable selects the working directory at `/workspace`. Folders inside it are
lowercase. `code-server`, `orca`, `t3code` and `obsidian` (home
`/config`) follow this.

A service with no human inside it does not — an agent such as `hermes` or
`openclaw` keeps the volume layout of its official Docker guide.

Make sure `/workspace` comes out owned by the container user. Docker creates
the mount point as root, so the entrypoint gives it to that user when it does
not own it (`sudo install -d -o <user> -g <user> /workspace`), then `cd`s into
it. Keep the image's `WORKDIR` at home, not `/workspace`. A LinuxServer image,
which has no entrypoint of ours, does the same in a script at
`/custom-cont-init.d/workspace`, written inline as a Compose `configs:` entry,
since Coolify does not copy repository files for bind mounts. No image needs a build step
only to fix its ownership.

A workspace service never mounts the host's Docker socket, not even `:ro`:
anyone with a shell in it would be root on the host. A service that needs the
Docker API reaches it through `dockerproxy` with only the calls it needs.
