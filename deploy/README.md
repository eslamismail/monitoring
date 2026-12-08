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
- `storage/`: logs and stored files, only when `STORAGE_PATH` in `backend.env` points inside the app folder (for example `tmp`). If it's absolute or points outside the folder (`../storage` -> `/home/eslam/html/monitoring/storage`), both colours already share it and it's used as is.
- `backend-active`: the live colour.

## One-time server setup (before the first deploy)

**1. nginx (container `nginx_web`): no manual steps.** On its first run, the script:

- uses `nginx -T` to find the file containing `server_name api.monitorapp.app` (on this server, `/etc/nginx/config.d/api.monitorapp.app.conf`);
- creates `monitoring-backend-upstream.conf` in the same folder, pointing at whatever `proxy_pass` points to today (`host.docker.internal:3333`);
- changes only `proxy_pass http://host.docker.internal:3333;` to `proxy_pass http://monitoring_backend;`;
- runs `nginx -t`, and if it fails, restores the original file and deletes the upstream file. Otherwise it reloads nginx, and traffic is still on 3333.

The config folder is mounted into the container **read-only**, so the script writes the files on the host, at the mount's source (it reads the paths from `docker inspect nginx_web`). Inside the container it only runs `nginx -t` and `nginx -s reload`. Before the first edit, it saves a copy of the original api config to `/home/eslam/html/monitoring/api.monitorapp.app.conf.bak`.

The script stops before changing anything if the config folder isn't mounted from the host. If it weren't, the upstream file would disappear when the container is recreated, and nginx wouldn't start.

> The frontend config says the "One Click web server GUI" regenerates it on save. If the api config is also managed by the GUI, saving it from the GUI brings back `proxy_pass http://host.docker.internal:3333`. **If green (3334) is live at that moment, the API goes down immediately**, because nothing listens on 3333. The next deploy fixes the file on its own, but the outage lasts until then. So make the `proxy_pass http://monitoring_backend;` change inside the GUI too ("Advanced"), or don't save the api config from the GUI.
>
> If the container or domain has a different name, set `NGINX_CONTAINER` / `API_SERVER_NAME` in Jenkins.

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
