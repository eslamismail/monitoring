# Zero-downtime deploy

The Jenkins `Deploy` stage updates each part without taking the site down:

| Part | How | Visible downtime |
|---|---|---|
| Backend (AdonisJS) | Blue/green: [backend-blue-green.sh](backend-blue-green.sh) | None for HTTP. Open WebSockets reconnect once. |
| Frontend (Vue) | New assets first, then `index.html` swapped with an atomic rename | None |
| Collector agent | Dependencies installed first, then a restart | About 1 s |
| ML service | New image built while the old container runs, then the container is recreated | A few seconds |

## How the backend switch works

1. The idle colour is built in `backend-blue` (port 3333) or `backend-green` (port 3334), next to the live one.
2. Migrations run, `monitoring-backend@<colour>` starts, and the script waits until `GET /` answers `online`.
3. `/etc/nginx/conf.d/monitoring-backend-upstream.conf` is rewritten to point at the new port, followed by `nginx -t` and a graceful `reload`.
4. After a 10 s drain, the old colour is stopped with SIGTERM. Its shutdown flushes buffered metrics and releases the scheduler lease.

If anything fails before step 3, the new colour is stopped and the old one keeps serving. Nothing is switched.

Both processes run side by side for a short time. Only the holder of the `scheduler_leases` row runs collection, predictions and AI training, so devices are never polled twice.

Files shared by both colours live in `/home/eslam/html/monitoring/shared/`:

- `backend.env`: the production `.env`. Both colours symlink to it.
- `backend-blue.env` / `backend-green.env`: `PORT`, `INTERNAL_BROADCAST_URL` and `STORAGE_PATH` for each colour.
- `storage/`: logs and stored files, unless `STORAGE_PATH` in `backend.env` is already an absolute path.
- `backend-active`: the live colour.

## One-time server setup (before the first deploy)

**1. nginx.** In the site that serves `api.monitorapp.app`, change the backend `proxy_pass` to the upstream name. Leave the WebSocket headers as they are.

```nginx
location / {
    proxy_pass http://monitoring_backend;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    # ...rest unchanged
}
```

Then create the upstream file pointing at the current backend and reload nginx:

```bash
sudo tee /etc/nginx/conf.d/monitoring-backend-upstream.conf <<'EOF'
upstream monitoring_backend {
    server 127.0.0.1:3333;
    keepalive 16;
}
EOF
sudo nginx -t && sudo systemctl reload nginx
```

The deploy script refuses to run until a site uses `monitoring_backend`.

**2. systemd.** Run `systemctl cat monitoring-backend` and compare its `User=` and node path with [systemd/monitoring-backend@.service](systemd/monitoring-backend@.service). Fix the template if they differ. The first deploy installs it to `/etc/systemd/system/` and never overwrites it after that, so later fixes go in `/etc/systemd/system/monitoring-backend@.service`. A wrong path only makes the health check fail, and the old backend keeps running.

**3. Production `.env`.** The first deploy copies `backend/.env` to `shared/backend.env`. From then on, edit `shared/backend.env`.

**4. First deploy.** The first deploy starts green on 3334 while the old `monitoring-backend` unit is still on 3333. After the switch, it stops and disables the old unit. The old `backend/` folder is left in place; delete it once everything works.

> The first deploy still has a short overlap where the old release (which doesn't know about the lease) and the new one both collect. From the second deploy on, the lease prevents that.

## Rules for migrations

Migrations run while the previous release is still serving, so each one must work with both releases:

- Add tables and columns in one release. Drop or rename them in a later release, once no running code uses them.
- Keep long backfills batched, like the `metrics_rollups` one, so they don't lock tables the live release is writing to.

## Rollback

Switch nginx back to the previous colour (its folder is still there) and start it:

```bash
prev=blue   # or green
sudo systemctl start monitoring-backend@$prev
# point monitoring-backend-upstream.conf at 3333 (blue) or 3334 (green), then:
sudo nginx -t && sudo systemctl reload nginx
echo $prev | sudo tee /home/eslam/html/monitoring/shared/backend-active
```
