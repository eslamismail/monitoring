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
2. Migrations run, `monitoring-backend@<colour>` starts, and the script waits until `GET /` answers `online`, both from the host and from inside the `nginx_web` container (through `host.docker.internal`).
3. Inside the container, `/etc/nginx/conf.d/monitoring-backend-upstream.conf` is rewritten to point at the new port, followed by `nginx -t` and a graceful `nginx -s reload` (both through `docker exec`).
4. After a 10 s drain, the old colour is stopped with SIGTERM. Its shutdown flushes buffered metrics and releases the scheduler lease.

If anything fails before step 3, the new colour is stopped and the old one keeps serving. Nothing is switched.

Both processes run side by side for a short time. Only the holder of the `scheduler_leases` row runs collection, predictions and AI training, so devices are never polled twice.

Files shared by both colours live in `/home/eslam/html/monitoring/shared/`:

- `backend.env`: the production `.env`. Both colours symlink to it.
- `backend-blue.env` / `backend-green.env`: `PORT`, `INTERNAL_BROADCAST_URL` and `STORAGE_PATH` for each colour.
- `storage/`: logs and stored files, unless `STORAGE_PATH` in `backend.env` is already an absolute path.
- `backend-active`: the live colour.

## One-time server setup (before the first deploy)

**1. nginx (container `nginx_web`).** Do the steps in this order. If the site points at the upstream before it exists, `nginx -t` fails.

a. Check that `conf.d` is a bind mount, so files written into it survive a container recreate:

```bash
sudo docker inspect nginx_web --format '{{range .Mounts}}{{.Source}} -> {{.Destination}}{{"\n"}}{{end}}'
```

You need a line ending in `-> /etc/nginx/conf.d` (or `-> /etc/nginx`). If there isn't one, stop: the upstream file would disappear when the container is recreated, and then nginx wouldn't start at all.

b. Create the upstream file, pointing at the current backend:

```bash
sudo docker exec -i nginx_web sh -c 'cat > /etc/nginx/conf.d/monitoring-backend-upstream.conf' <<'EOF'
upstream monitoring_backend {
    server host.docker.internal:3333;
    keepalive 16;
}
EOF
```

c. In the `api.monitorapp.app` config, change only this line:

```nginx
proxy_pass http://host.docker.internal:3333;
```

to:

```nginx
proxy_pass http://monitoring_backend;
```

Leave everything else as it is (the `Upgrade` and `Connection` headers are needed for WebSockets).

d. Test and reload:

```bash
sudo docker exec nginx_web nginx -t && sudo docker exec nginx_web nginx -s reload
```

The site keeps working on 3333 exactly as before. The deploy script refuses to run until a site uses `monitoring_backend`.

> The frontend config says the "One Click web server GUI" regenerates it on save. The upstream lives in its own file (`monitoring-backend-upstream.conf`) so the GUI doesn't overwrite it. If the api config is also managed by the GUI, make the `proxy_pass` change through the GUI ("Advanced"), or it will be lost on the next save.
>
> If the container has a different name, set `NGINX_CONTAINER` in Jenkins.

**Port 3334 from the container.** Green listens on 3334. If a host firewall (ufw) allows only 3333 from Docker, open 3334 the same way. The deploy checks this before switching and stops if 3334 isn't reachable.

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
port=$([ $prev = blue ] && echo 3333 || echo 3334)
printf 'upstream monitoring_backend {\n    server host.docker.internal:%s;\n    keepalive 16;\n}\n' $port \
  | sudo docker exec -i nginx_web sh -c 'cat > /etc/nginx/conf.d/monitoring-backend-upstream.conf'
sudo docker exec nginx_web nginx -t && sudo docker exec nginx_web nginx -s reload
echo $prev | sudo tee /home/eslam/html/monitoring/shared/backend-active
```
