FROM codercom/code-server:latest

USER root

# Extra system packages: build tools and ffmpeg.
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    build-essential bubblewrap unzip zip ffmpeg \
  && rm -rf /var/lib/apt/lists/*

ENV PATH=/home/coder/.local/bin:$PATH

# Startup wrapper: gives coder DEFAULT_WORKSPACE and enters it, joins the
# Docker socket's group, then runs the image's entrypoint.
COPY entrypoint.sh /usr/local/bin/entrypoint.sh
USER 1000

ENTRYPOINT ["/usr/local/bin/entrypoint.sh", "--bind-addr", "0.0.0.0:8080", "."]
