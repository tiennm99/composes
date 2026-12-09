# Metric selection

## What Alloy ships

Alloy ships only the metrics that the dashboards and alert rules in
`tiennm99/grafana-git-sync` query. Nothing else leaves the host, so the
active-series count stays small and every series has a reader.

The keep lists in `compose.yml` and those dashboards change together:

- A new panel or alert that needs a metric adds it to the matching keep list
  in the same change.
- A removed panel or alert removes metrics no other panel or alert uses.
- `set_collectors` lists only the node_exporter collectors those metrics come
  from. node_exporter collectors are cheap (all of them together take about
  0.1 s per scrape), so the list is for clarity, not speed.

Two relabel rules drop cAdvisor series that describe no container: the root
cgroup (`id="/"`, the whole machine), and network series on interfaces other
than `eth0`, `eth1`... A host-network container reports the host's
interfaces, which are not its own.

The Grafana Cloud Linux Node and Docker integration dashboards are not
supported by this selection; some of their panels show no data.

## Official sources only

How a component is configured (arguments, mounts, label conventions, log
pipelines) comes from official sources only:

| Tier | Source |
|---|---|
| 1 | `https://grafana.com/docs/alloy/...` and `https://grafana.com/docs/grafana-cloud/...` |
| 2 | `github.com/grafana/...` (Grafana Labs repos) |
| 3 | `github.com/prometheus/...` (Prometheus repos) |

Never copy from personal forks, community dashboard submissions, blog posts
or AI summaries. When an official source does not answer a question, write
down the gap instead of filling it with unofficial data.

The Alloy docs can be ahead of the released image: an argument listed there
may not exist in the running version. Run `alloy validate` on the config with
the image before deploying.

## Out of scope

- App-level metrics and dashboards (deploy a separate Alloy config for that).
- Host-specific log filtering, such as dropping a daemon's noisy lines; see
  [known-noise-coolify-ssh-sessions.md](known-noise-coolify-ssh-sessions.md).
