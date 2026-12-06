# Grafana dashboard panels (Prometheus datasource)
Create a dashboard with these expressions; set time range to 6h and refresh to 30s.
- Uptime: `avg_over_time(probe_success[24h])*100` (percent, each instance)
- Probe duration: `probe_duration_seconds` (seconds, not application request p95)
- Host CPU busy: `100*(1-avg by(instance)(rate(node_cpu_seconds_total{mode="idle"}[5m])))`
- Available RAM: `node_memory_MemAvailable_bytes` (bytes)
- Disk available: `node_filesystem_avail_bytes{mountpoint="/"}` (bytes)
- Certificate days remaining: `(probe_ssl_earliest_cert_expiry-time())/86400`
- Loki Explore: `{container=~"worksphere-.*"}`. Do not log credentials or raw invitation tokens.
