# Known Noise: AppArmor Denials From the Process Exporter

## Symptom

The kernel journal, and Loki with it, fills with lines like:

```
audit: type=1400 audit(...): apparmor="DENIED" operation="ptrace" class="ptrace" profile="docker-default" pid=NNN comm="alloy" requested_mask="read" denied_mask="read" peer="unconfined"
```

Several per scrape, one for each host process the exporter cannot read.

## Cause

`prometheus.exporter.process` reads `/proc/<pid>/io` (and `/proc/<pid>/exe`
when it resolves names) for every process on every scrape. Docker's
`docker-default` AppArmor profile denies a container ptrace-read access to
unconfined host processes, so those two files fail and the kernel logs each
denial. The reads the exporter keeps (`stat`, `status`, `cmdline`) succeed,
so the kept CPU and memory metrics are unaffected.

The io read is unconditional in the exporter library
(`ncabatoff/process-exporter`, `proc/read.go`), and the Alloy component has no
argument to skip it.

## Handling

A `loki.process` in front of the journal and `/var/log` file sources drops
these lines before they reach Loki (`stage.drop`, counter reason
`alloy_apparmor_ptrace`). Both sources carry them, since rsyslog copies kernel
messages to `/var/log/syslog`. They still appear in the local journal and
syslog.

Rejected alternatives:

- `apparmor=unconfined` on the Alloy container: the reads would succeed, but
  the container loses its AppArmor profile to read data that is thrown away.
- Removing the process exporter: loses per-process CPU and memory.
