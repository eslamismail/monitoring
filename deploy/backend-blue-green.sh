#!/usr/bin/env bash
#
# Zero-downtime (blue/green) deploy of the AdonisJS backend.
#
#   blue  -> backend-blue  on port 3333  (systemd: monitoring-backend@blue)
#   green -> backend-green on port 3334  (systemd: monitoring-backend@green)
#
# nginx runs in the Docker container $NGINX_CONTAINER and reaches the host through
# host.docker.internal. The switch rewrites an upstream file in the container's conf.d and does
# a graceful `nginx -s reload` inside the container.
#
# Flow: build the idle colour next to the live one -> migrate -> start it -> health check
# (from the host and from inside the nginx container) -> point nginx at it -> drain -> stop the
# old colour. If anything fails before the nginx switch, the live colour keeps serving untouched.
#
# Usage: backend-blue-green.sh <build_dir> <workspace_file_for_pnpm_workspace.yaml> [web_root]
# One-time server setup: see deploy/README.md.

set -euo pipefail

BUILD_DIR="$(realpath "$1")"
WORKSPACE_YAML="$(realpath "$2")"
WEB_ROOT="${3:-/home/eslam/html/monitoring}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

SHARED="$WEB_ROOT/shared"
STATE_FILE="$SHARED/backend-active"
UNIT_TEMPLATE="/etc/systemd/system/monitoring-backend@.service"
NGINX_CONTAINER="${NGINX_CONTAINER:-nginx_web}"
# server_name of the API site; its config file is located with `nginx -T`.
API_SERVER_NAME="${API_SERVER_NAME:-api.monitorapp.app}"
# How the nginx container reaches the host.
UPSTREAM_HOST="${UPSTREAM_HOST:-host.docker.internal}"
LEGACY_UNIT="monitoring-backend"
LEGACY_DIR="$WEB_ROOT/backend"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-120}"
DRAIN_SECONDS="${DRAIN_SECONDS:-10}"

log() { echo "[blue-green] $*"; }
die() { echo "[blue-green] ERROR: $*" >&2; exit 1; }
port_of() { if [ "$1" = blue ]; then echo 3333; else echo 3334; fi; }
nginx_exec() { sudo docker exec "$NGINX_CONTAINER" "$@"; }

# ── Preconditions (checked before touching anything) ─────────────────────────────────────────
[ -d "$BUILD_DIR" ] || die "build dir not found: $BUILD_DIR"

sudo docker inspect "$NGINX_CONTAINER" >/dev/null 2>&1 \
  || die "nginx container '$NGINX_CONTAINER' not found (set NGINX_CONTAINER)."

# Find the API site's config file from the full config dump ("# configuration file <path>:").
nginx_dump="$(nginx_exec nginx -T 2>/dev/null)" || die "'nginx -T' failed inside '$NGINX_CONTAINER'."
api_conf="$(printf '%s\n' "$nginx_dump" | awk -v name="$API_SERVER_NAME" '
  /^# configuration file / { f = $4; sub(/:$/, "", f) }
  $1 == "server_name" { for (i = 2; i <= NF; i++) { n = $i; sub(/;$/, "", n); if (n == name) { print f; exit } } }')"
[ -n "$api_conf" ] || die "no config in '$NGINX_CONTAINER' has 'server_name $API_SERVER_NAME' (set API_SERVER_NAME)."
api_dir="$(dirname "$api_conf")"
# The upstream sits next to the API config, so whatever include loads one loads the other.
UPSTREAM_CONF="${UPSTREAM_CONF:-$api_dir/monitoring-backend-upstream.conf}"
log "API config: $api_conf (container $NGINX_CONTAINER)"

# The config folder is a (read-only) mount: nginx files are written on the HOST, at the mount's
# source, and nginx only re-reads them. Pick the mount with the longest destination covering it.
mount_src=""; mount_dst=""
while IFS='|' read -r src dst; do
  [ -n "$dst" ] || continue
  case "$api_dir/" in
    "${dst%/}/"*) if [ "${#dst}" -gt "${#mount_dst}" ]; then mount_src="$src"; mount_dst="$dst"; fi ;;
  esac
done <<< "$(sudo docker inspect "$NGINX_CONTAINER" --format '{{range .Mounts}}{{.Source}}|{{.Destination}}{{"\n"}}{{end}}')"
[ -n "$mount_dst" ] || die "$api_dir is not on a volume/bind mount of '$NGINX_CONTAINER'; a file written there would be lost when the container is recreated. Mount that folder from the host first."

# Container path -> host path.
host_path() { echo "${mount_src%/}${1#"${mount_dst%/}"}"; }
API_CONF_HOST="$(host_path "$api_conf")"
UPSTREAM_CONF_HOST="$(host_path "$UPSTREAM_CONF")"
sudo test -f "$API_CONF_HOST" || die "expected the API config on the host at $API_CONF_HOST (mount $mount_src -> $mount_dst), but it is not there."
log "host config folder: $(dirname "$API_CONF_HOST")"

# Write in place with tee (keeps the inode, so single-file bind mounts stay valid).
write_nginx_file() { sudo tee "$1" >/dev/null; }

# One-time migration: point the API site at the upstream instead of a fixed host:port.
# The upstream starts on whatever the site uses today, so traffic does not move yet.
if ! printf '%s\n' "$nginx_dump" | grep -Eq 'proxy_pass[[:space:]]+http://monitoring_backend'; then
  original="$(sudo cat "$API_CONF_HOST")"
  current="$(printf '%s\n' "$original" | grep -Eo 'proxy_pass[[:space:]]+http://[^;/]+' | head -1 | sed -E 's#.*http://##')"
  [ -n "$current" ] || die "no 'proxy_pass http://host:port' found in $API_CONF_HOST; set it up by hand (deploy/README.md)."
  log "one-time setup: $API_CONF_HOST proxy_pass $current -> upstream monitoring_backend"

  write_nginx_file "$UPSTREAM_CONF_HOST" <<EOF
# Managed by deploy/backend-blue-green.sh.
upstream monitoring_backend {
    server $current;
    keepalive 16;
}
EOF
  sudo cp -p "$API_CONF_HOST" "$WEB_ROOT/api.monitorapp.app.conf.bak"
  printf '%s\n' "$original" \
    | sed -E "s#(proxy_pass[[:space:]]+)http://${current//./\.}(/?);#\1http://monitoring_backend\2;#" \
    | write_nginx_file "$API_CONF_HOST"

  if ! nginx_exec nginx -t; then
    printf '%s\n' "$original" | write_nginx_file "$API_CONF_HOST"
    sudo rm -f "$UPSTREAM_CONF_HOST"
    die "nginx -t failed after the one-time setup; restored $API_CONF_HOST. Nothing else was changed."
  fi
  nginx_exec nginx -s reload
  log "one-time setup done; traffic still goes to $current (backup: $WEB_ROOT/api.monitorapp.app.conf.bak)"
fi

# shared/ is used by the live colour (runs as eslam) during the whole deploy: never chown it
# recursively; write individual files through sudo and keep them owned by eslam.
sudo mkdir -p "$SHARED"
sudo chown eslam:eslam "$SHARED"
write_shared() { sudo tee "$1" >/dev/null; sudo chown eslam:eslam "$1"; sudo chmod 644 "$1"; }

# Shared .env: one copy for both colours. Seeded once from the legacy single-dir deploy.
if ! sudo test -f "$SHARED/backend.env"; then
  sudo test -f "$LEGACY_DIR/.env" || die "no $SHARED/backend.env and no $LEGACY_DIR/.env to seed it from. Create it by hand."
  sudo cat "$LEGACY_DIR/.env" | write_shared "$SHARED/backend.env"
  log "seeded $SHARED/backend.env from $LEGACY_DIR/.env"
fi

# Shared storage (system logs, files written through StorageService): both colours must see the
# same directory, otherwise each deploy would "lose" the other colour's files.
configured_storage="$(sudo grep -E '^STORAGE_PATH=' "$SHARED/backend.env" | tail -1 | cut -d= -f2- | tr -d '"' || true)"
# A relative STORAGE_PATH is resolved against the app folder. If it points outside it
# (e.g. "../storage" -> $WEB_ROOT/storage), both colours already resolve to the same folder.
resolved_storage=""
if [ -n "$configured_storage" ]; then
  resolved_storage="$(realpath -m "$LEGACY_DIR/$configured_storage")"
fi
if [[ "$configured_storage" == /* ]]; then
  STORAGE_PATH="$configured_storage"
elif [ -n "$resolved_storage" ] && [[ "$resolved_storage/" != "$LEGACY_DIR/"* ]]; then
  STORAGE_PATH="$resolved_storage"
else
  STORAGE_PATH="$SHARED/storage"
  if ! sudo test -d "$STORAGE_PATH"; then
    legacy_storage="$LEGACY_DIR/${configured_storage:-tmp}"
    if sudo test -d "$legacy_storage"; then
      sudo cp -a "$legacy_storage" "$STORAGE_PATH"
      log "copied legacy storage $legacy_storage -> $STORAGE_PATH"
    else
      sudo mkdir -p "$STORAGE_PATH"
    fi
    sudo chown -R eslam:eslam "$STORAGE_PATH"
  fi
fi

# Address the backend binds to (HOST in .env). Both colours share it; the host-side health check
# and the internal broadcast URL must use it too (0.0.0.0 = every interface -> use loopback).
configured_host="$(sudo grep -E '^HOST=' "$SHARED/backend.env" | tail -1 | cut -d= -f2- | tr -d '"' || true)"
case "$configured_host" in
  ''|0.0.0.0|::) LOCAL_ADDR=127.0.0.1 ;;
  *) LOCAL_ADDR="$configured_host" ;;
esac

# systemd template: installed once, then left alone so local edits (User, node path) survive.
if [ ! -f "$UNIT_TEMPLATE" ]; then
  sudo cp "$SCRIPT_DIR/systemd/monitoring-backend@.service" "$UNIT_TEMPLATE"
  sudo systemctl daemon-reload
  log "installed $UNIT_TEMPLATE (review User= and ExecStart= once)"
fi

# ── Pick colours ─────────────────────────────────────────────────────────────────────────────
active="$(cat "$STATE_FILE" 2>/dev/null || echo none)"
# First run: the legacy unit listens on 3333 (blue's port), so start with green.
if [ "$active" = green ]; then target=blue; else target=green; fi
port="$(port_of "$target")"
target_dir="$WEB_ROOT/backend-$target"
log "active=$active -> deploying $target on port $port"

# ── Stage the idle colour ────────────────────────────────────────────────────────────────────
sudo systemctl stop "monitoring-backend@$target" 2>/dev/null || true   # leftover from a failed run
sudo mkdir -p "$target_dir"
sudo chown -R jenkins:jenkins "$target_dir"
rsync -rlptD --delete --exclude '.env' --exclude 'node_modules' "$BUILD_DIR/" "$target_dir/"
cp -f "$WORKSPACE_YAML" "$target_dir/pnpm-workspace.yaml"
ln -sfn "$SHARED/backend.env" "$target_dir/.env"

# Per-colour overrides (process env wins over .env in AdonisJS).
write_shared "$SHARED/backend-$target.env" <<EOF
PORT=$port
INTERNAL_BROADCAST_URL=http://$LOCAL_ADDR:$port
STORAGE_PATH=$STORAGE_PATH
NODE_ENV=production
EOF

(cd "$target_dir" && pnpm install)

# Migrations run while the old colour still serves traffic: they must stay backward compatible
# with the running release (add columns/tables first, drop them in a later release).
# Runs as the Jenkins user, which cannot write to the live app's log folder (owned by eslam):
# the migration's own log goes to a throwaway folder instead.
migration_logs="$(mktemp -d)"
(cd "$target_dir" && STORAGE_PATH="$migration_logs" node ace migration:run --force)
rm -rf "$migration_logs"

# Hand the release to the service user before starting (matches the previous deploy's final chown).
sudo chown -R eslam:eslam "$target_dir"
sudo chmod -R 775 "$target_dir"

# ── Start + health check ─────────────────────────────────────────────────────────────────────
abort_target() {
  sudo journalctl -u "monitoring-backend@$target" -n 80 --no-pager || true
  sudo systemctl stop "monitoring-backend@$target" || true
  die "$1 $active is still serving; nothing was switched."
}

sudo systemctl start "monitoring-backend@$target"
log "waiting for http://$LOCAL_ADDR:$port/ (timeout ${HEALTH_TIMEOUT}s)"
deadline=$((SECONDS + HEALTH_TIMEOUT))
is_online() { [[ "$1" == *'"online"'* ]]; }
until is_online "$(curl -fsS --max-time 5 "http://$LOCAL_ADDR:$port/" 2>/dev/null || true)"; do
  [ "$SECONDS" -ge "$deadline" ] && abort_target "$target did not become healthy."
  sleep 2
done
log "$target is healthy on the host"

# The new port must also be reachable from inside the nginx container (a host firewall may allow
# only the old port). Skipped with a warning if the image has neither wget nor curl.
probe="http://$UPSTREAM_HOST:$port/"
if nginx_exec sh -c 'command -v wget >/dev/null || command -v curl >/dev/null'; then
  probe_out="$(nginx_exec sh -c "wget -qO- -T 5 '$probe' 2>/dev/null || curl -fsS --max-time 5 '$probe'" 2>/dev/null || true)"
  if ! is_online "$probe_out"; then
    abort_target "nginx container '$NGINX_CONTAINER' cannot reach $probe (firewall? HOST in .env?)."
  fi
  log "$target is reachable from $NGINX_CONTAINER"
else
  log "WARNING: no wget/curl in $NGINX_CONTAINER, skipping the in-container reachability check"
fi

# ── Switch nginx (graceful reload: in-flight requests finish on the old workers) ─────────────
previous_conf="$(sudo cat "$UPSTREAM_CONF_HOST" 2>/dev/null || true)"
write_nginx_file "$UPSTREAM_CONF_HOST" <<EOF
# Managed by deploy/backend-blue-green.sh. Active colour: $target
upstream monitoring_backend {
    server $UPSTREAM_HOST:$port;
    keepalive 16;
}
EOF
if ! nginx_exec nginx -t; then
  if [ -n "$previous_conf" ]; then
    printf '%s\n' "$previous_conf" | write_nginx_file "$UPSTREAM_CONF_HOST"
  else
    sudo rm -f "$UPSTREAM_CONF_HOST"
  fi
  abort_target "nginx config test failed; restored the previous upstream."
fi
nginx_exec nginx -s reload
echo "$target" | write_shared "$STATE_FILE"
sudo systemctl enable "monitoring-backend@$target" >/dev/null 2>&1 || true
log "nginx now routes to $target"

# ── Drain and retire the old colour ──────────────────────────────────────────────────────────
sleep "$DRAIN_SECONDS"
if [ "$active" = blue ] || [ "$active" = green ]; then
  # SIGTERM -> AdonisJS graceful shutdown: flushes the metric cache, releases the scheduler lease.
  sudo systemctl stop "monitoring-backend@$active" || true
  sudo systemctl disable "monitoring-backend@$active" >/dev/null 2>&1 || true
  log "stopped $active"
fi
if systemctl list-unit-files "$LEGACY_UNIT.service" --no-legend 2>/dev/null | grep -q "$LEGACY_UNIT"; then
  sudo systemctl stop "$LEGACY_UNIT" || true
  sudo systemctl disable "$LEGACY_UNIT" >/dev/null 2>&1 || true
  log "stopped and disabled legacy unit $LEGACY_UNIT"
fi

log "done: $target live on port $port"
