# MonitorApp

**Live:** [https://monitorapp.app](https://monitorapp.app)

MonitorApp is a self-hosted infrastructure monitoring platform with AI built in. It collects metrics from your servers (Linux, Windows, network devices), shows them on real-time dashboards, raises alerts and incidents, and uses per-device machine-learning models to forecast resource exhaustion and detect anomalous behaviour before it becomes an outage.

![MonitorApp dashboard: infrastructure overview with cluster health, CPU/RAM/disk averages, incident feed and live device feed](docs/screenshots/dashboard.png)

---

## Features

- **Real-time dashboards:** CPU, memory, disk, network, processes and active users, pushed live over WebSockets.
- **Multi-protocol collection:** SNMP, WinRM (Windows) and a lightweight installable agent.
- **AI Insights (per device):**
  - Forecast of *hours to failure* (worst case over the next hour)
  - Anomaly detection with an LSTM autoencoder and root-cause attribution (CPU / RAM / disk / network)
  - Capacity forecast (concurrent users the server can still handle)
  - Model accuracy, confidence, training data range and training duration
- **Alerting and incidents:** rule-based alert engine, incident lifecycle (open → acknowledged → resolved), email and sound notifications.
- **Docker monitoring:** container CPU/memory history per host.
- **Tools:** logs viewer, IP lookup, speed test, support tickets.
- **Multi-user:** settings are scoped per user (polling interval, data retention, AI training interval, theme…) with global defaults.

---

## Architecture

```
                ┌───────────────────────┐
  Browser  ───► │  monitoring-vue       │  Vue 3 + Vuetify SPA
                └──────────┬────────────┘
                   REST + WebSocket (socket.io)
                ┌──────────▼────────────┐        ┌────────────────────────┐
                │  monitoring-adonis    │ ─────► │  monitoring-ml         │
                │  AdonisJS API +       │  HTTP  │  FastAPI + TensorFlow  │
                │  schedulers/collector │ ◄───── │  per-device models     │
                └───┬──────────────┬────┘        └────────────────────────┘
          SNMP/WinRM│              │ MySQL 8
                    │        ┌─────▼──────┐
   ┌────────────────▼──┐     │  metrics   │  history (time series)
   │ Servers / devices │     │  metrics_  │  one row per device/metric
   │ monitoring-node-  │     │  latest    │  (fast "current value" reads)
   │ service (agent)   │     └────────────┘
   └───────────────────┘
```

| Folder | Role | Stack |
|---|---|---|
| [monitoring-vue](monitoring-vue/) | Web UI | Vue 3, Vuetify 3, Vite, socket.io client |
| [monitoring-adonis](monitoring-adonis/) | API, auth, collectors, schedulers, alert engine | AdonisJS 7, Lucid ORM, MySQL, socket.io |
| [monitoring-ml](monitoring-ml/) | Model training & inference | Python, FastAPI, TensorFlow, pandas |
| [monitoring-node-service](monitoring-node-service/) | Agent installed on monitored hosts | Node.js |

---

## How it works

### 1. Collection
A scheduler in the backend ([collector_provider.ts](monitoring-adonis/providers/collector_provider.ts)) ticks every **10 s** and polls every device that is due. Each device follows its own `polling_interval` if it has one, otherwise its owner's setting, otherwise the global setting.

- Devices are polled over SNMP, WinRM or the local agent, with isolated concurrency pools per protocol.
- A **circuit breaker** and a per-device timeout stop one dead host from slowing down the others.
- Samples go into an **in-memory cache**, which serves live dashboards immediately and is **flushed to MySQL every 5 minutes** in batches.

### 2. Storage
- `metrics`: the full time series. It is indexed for per-device time ranges, 5-minute aggregation (via the virtual column `interval_start`) and retention deletes.
- `metrics_latest`: one row per device / metric / identifier, upserted on every flush. "Current value" queries read this small table, so they stay fast as history grows into millions of rows.
- `metrics_rollups`: 5-minute and hourly buckets per device / metric / identifier. Each bucket stores the sum, count, min and max of its samples, and every flush adds to them in the same transaction as the raw insert. Device charts longer than 6 hours read from this table instead of averaging raw rows on every request.
- **Retention:** an hourly job deletes rows older than each owner's `data_retention_days` from both `metrics` and `metrics_rollups`, in small batches. Setting it to `0` keeps data forever.

### 3. AI pipeline
1. The backend sends a device's history, aggregated into 5-minute buckets, to the ML service.
2. The ML service ([utils.py](monitoring-ml/utils.py)) resamples the data onto a fixed 5-minute grid and only bridges short gaps. It then builds 36 features: usage, lags, rolling volatility, Holt-smoothed forecasts, time-of-day/week cycles and user load.
3. Three models are trained per device ([ml_engine.py](monitoring-ml/ml_engine.py)):
   - **Temporal Fusion Transformer** (gated residual networks + LSTM + multi-head attention). It forecasts the worst *hours to failure* over the next hour.
   - **LSTM autoencoder**. Its reconstruction error is compared with a threshold learned on held-out data (99th percentile), which gives an anomaly score and per-resource attribution.
   - **Damped Holt smoothing**, with parameters fitted to the device's data, for the capacity forecast.
4. Validation uses a temporal split with a purge gap, so no training data leaks into validation. The reported metrics (MAE, RMSE, sMAPE, R² and skill versus a naive forecast) are honest out-of-sample numbers.
5. Models are versioned on disk and retrained on the `ai_train_interval` setting. Predictions run every 15 minutes and are broadcast to the UI.

### 4. Alerts and incidents
The alert engine evaluates rules against incoming metrics and AI scores, opens incidents and notifies users by email or sound through the UI.

---

## Getting started

### Requirements
- Node.js 22.14+ and pnpm
- Docker (for the ML service), or Python 3.10 to run it directly
- MySQL 8, installed and running on its own (it isn't part of `docker-compose.yml`)

### 1. Database
Create a MySQL database and user that match the `DB_*` values in `monitoring-adonis/.env` (the defaults are `monitor` / `monitor` / `monitor` on `127.0.0.1:3306`).

### 2. ML service (Docker)
The compose file joins an external Docker network called `monitor`, which Compose doesn't create for you. Create it once before the first run:
```bash
docker network create monitor
docker compose up -d ml-service      # http://localhost:5001
```
Trained models are saved to `./storage/models` on the host.

### 3. Backend
```bash
cd monitoring-adonis
cp .env.example .env        # set DB credentials, APP_KEY, SMTP
                            # ML_SERVICE_URL defaults to http://127.0.0.1:5001
pnpm install
node ace migration:run
node ace db:seed --files database/seeders/InitialSeeder.ts --files database/seeders/subscription_plan_seeder.ts
pnpm dev                    # http://localhost:3333
```

The seed step is required. It creates the roles (including `user`) and the subscription plans (including `silver`), and every new sign-up gets those two. Without them, registration won't work properly.

It also creates a demo admin account:

| Email | Password |
|---|---|
| `admin@admin.com` | `password` |

> ⚠️ Change this password right after your first login, and never leave it in place on a server anyone else can reach.

Plain `node ace db:seed` also runs `fake_metrics_seeder.ts`. That seeder creates a fake device (#12) and fills it with 30 days of generated metrics. Run it only if you want demo data.

### 4. Frontend
```bash
cd monitoring-vue
cp .env.example .env        # VITE_API_URL / VITE_SOCKET_URL -> http://localhost:3333
pnpm install
pnpm dev                    # http://localhost:5173
```

> On Windows, `run.cmd` starts the backend, the frontend and the collector agent (`monitoring-node-service`) in separate windows.

### 5. Add a device
Open the UI and go to **Devices → Add**. Choose SNMP, WinRM or **Local Agent**; the agent install command is shown in the UI.

---

## Useful commands (backend)

| Command | Description |
|---|---|
| `node ace migration:run` | Apply database migrations |
| `node ace monitoring:cleanup-history` | Purge old AI prediction history according to retention |
| `node ace downsample:metrics` | Downsample old raw metrics |
| `node ace metrics:seed` | Generate demo metrics for testing |
| `node ace monitoring:collect` | Run a metrics collection pass manually |
| `node ace clear:models` | Delete all trained AI models |
| `node ace monitoring:purge` | Purge all metrics, logs and models (destructive) |

---

## Key settings

| Setting | Default | Notes |
|---|---|---|
| `polling_interval` | 60 s | 10–3600 s; per user, can be overridden per device |
| `data_retention_days` | 30 | 0 = keep forever, max 365 |
| `ai_train_interval` | 24 h | How often device models are retrained |
| `dashboard_refresh_rate` / `chart_time_window` | — | UI refresh behaviour |

---

## CI/CD

The [Jenkinsfile](Jenkinsfile) checks the repo for changes every minute. On each change it:
1. Builds the backend, the frontend and the collector agent with pnpm.
2. Deploys the backend blue/green: the new release starts next to the live one, passes a health check, nginx switches to it, and then the old one stops. Neither HTTP nor the API goes down.
3. Deploys the frontend (assets first, then `index.html`), restarts the collector agent after installing its dependencies, and builds the new ML image before swapping the container.

The production `.env` is never deployed; it lives in `shared/backend.env` on the server. The one-time server setup (nginx upstream, systemd template) and the migration rules are in [deploy/README.md](deploy/README.md).

---

## Links

- 🌐 Website / live app: **[https://monitorapp.app](https://monitorapp.app)**

---

## License

Released under the [MIT License](LICENSE).
