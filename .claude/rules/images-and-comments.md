# Images and comments

## Installing software in an image

Follow the upstream project's own documented install method, or the one the
community has settled on. Do not hand-roll a download, and do not take a stale
distro package just because `apt install` is shorter — check what version it
actually gives you first.

Where it gets installed depends on the kind of service. A workspace service
(see `workspace-services.md`) installs into its image only what the service
needs to run, plus a shell, git, and the tools the dotfiles need that exist
only as a distro package with no standalone binary (`build-essential`,
`bubblewrap`, `ffmpeg`). Every other tool, the
git-host and Docker CLIs included, is left to the user, who installs it into
the home volume (`~/.local/bin`) with the commands in
`docs/workspace-tools.md`. Fonts the service itself renders with stay in the
image; any other font goes into `~/.local/share/fonts`. Every other service
installs into the image.

## Comments in compose files, Dockerfiles and scripts

This holds for every file in a service directory, not just the compose file.

A comment says *what* a section installs, configures or does, in a line or
two. It does not explain *why*. Reasons — why not the distro package, why that
directory, why a version is pinned, why a step runs here and not there, what
would break if it were simplified — go in the service's `README.md`, where
they can be read in full and where someone deciding whether to change
something will actually look.

So: no rationale, no trade-offs, no cautionary notes in the file itself. When a
choice needs defending, write the defence in the README and let the header
comment point at it. Keep the README current whenever a file changes, otherwise
the reasoning is simply lost rather than relocated.
