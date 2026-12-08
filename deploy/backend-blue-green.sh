#!/usr/bin/env bash
#
# Zero-downtime (blue/green) deploy of the AdonisJS backend.
#
#   blue  -> backend-blue  on 127.0.0.1:3333  (systemd: monitoring-backend@blue)
#   green -> backend-green on 127.0.0.1:3334  (systemd: monitoring-backend@green)
#
# Flow: build the idle colour next to the live one -> migrate -> start it -> health check ->
# point nginx at it (graceful reload) -> drain -> stop the old colour.
# If anything fails before the nginx switch, the live colour keeps serving untouched.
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
UPSTREAM_CONF="${UPSTREAM_CONF:-/etc/nginx/conf.d/monitoring-backend-upstream.conf}"
LEGACY_UNIT="monitoring-backend"
LEGACY_DIR="$WEB_ROOT/backend"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-120}"
DRAIN_SECONDS="${DRAIN_SECONDS:-10}"

log() { echo "[blue-green] $*"; }
die() { echo "[blue-green] ERROR: $*" >&2; exit 1; }
port_of() { if [ "$1" = blue ]; then echo 3333; else echo 3334; fi; }

# ── Preconditions (checked before touching anything) ─────────────────────────────────────────
[ -d "$BUILD_DIR" ] || die "build dir not found: $BUILD_DIR"

if ! sudo grep -rqs "monitoring_backend" /etc/nginx/sites-enabled /etc/nginx/conf.d \
     --exclude="$(basename "$UPSTREAM_CONF")"; then
  die "no nginx site uses 'proxy_pass http://monitoring_backend'. Do the one-time nginx setup in deploy/README.md first."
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
if [[ "$configured_storage" == /* ]]; then
  STORAGE_PATH="$configured_storage"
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
INTERNAL_BROADCAST_URL=http://127.0.0.1:$port
STORAGE_PATH=$STORAGE_PATH
NODE_ENV=production
EOF

(cd "$target_dir" && pnpm install)

# Migrations run while the old colour still serves traffic: they must stay backward compatible
# with the running release (add columns/tables first, drop them in a later release).
(cd "$target_dir" && node ace migration:run --force)

# Hand the release to the service user before starting (matches the previous deploy's final chown).
sudo chown -R eslam:eslam "$target_dir"
sudo chmod -R 775 "$target_dir"

# ── Start + health check ─────────────────────────────────────────────────────────────────────
sudo systemctl start "monitoring-backend@$target"
log "waiting for http://127.0.0.1:$port/ (timeout ${HEALTH_TIMEOUT}s)"
deadline=$((SECONDS + HEALTH_TIMEOUT))
until curl -fsS --max-time 5 "http://127.0.0.1:$port/" | grep -q '"online"'; do
  if [ "$SECONDS" -ge "$deadline" ]; then
    sudo journalctl -u "monitoring-backend@$target" -n 80 --no-pager || true
    sudo systemctl stop "monitoring-backend@$target" || true
    die "$target did not become healthy. $active is still serving; nothing was switched."
  fi
  sleep 2
done
log "$target is healthy"

# ── Switch nginx (graceful reload: in-flight requests finish on the old workers) ─────────────
previous_conf="$(sudo cat "$UPSTREAM_CONF" 2>/dev/null || true)"
sudo tee "$UPSTREAM_CONF" >/dev/null <<EOF
# Managed by deploy/backend-blue-green.sh. Active colour: $target
upstream monitoring_backend {
    server 127.0.0.1:$port;
    keepalive 16;
}
EOF
if ! sudo nginx -t; then
  if [ -n "$previous_conf" ]; then echo "$previous_conf" | sudo tee "$UPSTREAM_CONF" >/dev/null; else sudo rm -f "$UPSTREAM_CONF"; fi
  sudo systemctl stop "monitoring-backend@$target" || true
  die "nginx config test failed; restored the previous upstream. $active is still serving."
fi
sudo systemctl reload nginx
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
