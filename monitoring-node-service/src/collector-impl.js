import os from "os";
import si from "systeminformation";
import { exec, spawn } from "child_process";
import { promisify } from "util";
import mysql from "mysql2/promise";
import sql from "mssql";
import dns from "dns/promises";
import fs from "fs";
import path from "path";

const execAsync = promisify(exec);

/**
 * Executes a command using spawn for better security (avoids shell injection)
 * @param {string} cmd
 * @param {string[]} args
 * @param {object} options
 */
const spawnAsync = (cmd, args, options = {}) => {
  return new Promise((resolve, reject) => {
    const { timeout = 30000, env = {}, ...spawnOptions } = options;
    const child = spawn(cmd, args, {
      ...spawnOptions,
      env: { ...process.env, ...env },
    });

    let stdout = "";
    let stderr = "";

    let timer;
    if (timeout > 0) {
      timer = setTimeout(() => {
        child.kill();
        reject(new Error(`Command timed out after ${timeout}ms`));
      }, timeout);
    }

    child.stdout.on("data", (data) => {
      stdout += data.toString();
    });

    child.stderr.on("data", (data) => {
      stderr += data.toString();
    });

    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        const error = new Error(`Command failed with code ${code}`);
        error.stdout = stdout;
        error.stderr = stderr;
        reject(error);
      }
    });

    child.on("error", (err) => {
      if (timer) clearTimeout(timer);
      reject(err);
    });
  });
};

export class SystemCollector {
  constructor() {
    this.state = {
      systemInfo: {},
      cpu: { currentLoad: 0, avgLoad: 0 },
      memory: { value: 0, unit: "%", metadata: {} },
      disk: [],
      network: [],
      connections: [],
      logs: [],
      processes: [],
      activeUsers: [],
      database: [],
      database_mssql: [],
      lastUpdate: null,
    };
    this.dbConfig = {
      username: process.env.DB_USER,
      password: process.env.DB_PASSWORD || process.env.DB_PASS,
      port: process.env.DB_PORT,
      host: process.env.DB_HOST,
    };
    this.isWindows = process.platform === "win32";
    this._pollingActive = false;
    this._lastCpuTimes = this.getCpuTicks();
    this.dbMonitorEnabled = true;
  }

  updateDbConfig(config) {
    if (config && typeof config === "object") {
      // Basic validation: ensure key is an allowed database config key
      const allowedKeys = [
        "username",
        "password",
        "port",
        "host",
        "type",
        "db_type",
      ];
      for (const key in config) {
        if (
          allowedKeys.includes(key) &&
          config[key] !== undefined &&
          config[key] !== null &&
          config[key] !== ""
        ) {
          this.dbConfig[key] = config[key];
        }
      }
    }
  }

  getCpuTicks() {
    const cpus = os.cpus();
    let totalIdle = 0,
      totalTick = 0,
      totalUser = 0,
      totalSystem = 0;

    cpus.forEach((cpu) => {
      for (const type in cpu.times) {
        totalTick += cpu.times[type];
      }
      totalIdle += cpu.times.idle;
      totalUser += cpu.times.user;
      totalSystem += cpu.times.sys;
    });

    return {
      total: totalTick,
      idle: totalIdle,
      user: totalUser,
      sys: totalSystem,
      count: cpus.length,
      time: Date.now(),
    };
  }

  async startPolling() {
    if (this._pollingActive) return;
    this._pollingActive = true;

    // Initial collection
    await Promise.allSettled([
      this.refreshCriticalMetrics(),
      this.refreshSlowMetrics(),
    ]);

    // Fast loop: CPU, Memory, Processes (every 10 seconds)
    setInterval(() => this.refreshCriticalMetrics(), 10000);

    // Slow loop: Disk, Network, System Info, Logs (every 60 seconds)
    setInterval(() => this.refreshSlowMetrics(), 60000);
  }

  async refreshCriticalMetrics() {
    return this.trace("refreshCriticalMetrics", async () => {
      const [cpu, memory, processes] = await Promise.allSettled([
        this.fetchCpuMetrics(),
        this.fetchMemoryMetrics(),
        this.fetchProcesses(100),
      ]);

      if (cpu.status === "fulfilled") this.state.cpu = cpu.value;
      if (memory.status === "fulfilled") this.state.memory = memory.value;
      if (processes.status === "fulfilled")
        this.state.processes = processes.value;

      this.state.lastUpdate = new Date().toISOString();
    });
  }

  async refreshSlowMetrics() {
    return this.trace("refreshSlowMetrics", async () => {
      const [system, disk, network, connections, logs, users] =
        await Promise.allSettled([
          this.fetchSystemInfo(),
          this.fetchDiskMetrics(),
          this.fetchNetworkMetrics(),
          this.fetchNetworkConnections(),
          this.fetchSystemLogs(50),
          this.fetchActiveUsers(),
        ]);

      if (system.status === "fulfilled") this.state.systemInfo = system.value;
      if (disk.status === "fulfilled") this.state.disk = disk.value;
      if (network.status === "fulfilled") this.state.network = network.value;
      if (connections.status === "fulfilled")
        this.state.connections = connections.value;
      if (logs.status === "fulfilled") this.state.logs = logs.value;
      if (users.status === "fulfilled") this.state.activeUsers = users.value;
    });
  }

  async withTimeout(promise, timeoutMs = 2000) {
    let timeout;

    const timeoutPromise = new Promise((_, reject) => {
      timeout = setTimeout(() => {
        reject(new Error(`Timeout after ${timeoutMs}ms`));
      }, timeoutMs);
    });

    try {
      return await Promise.race([promise, timeoutPromise]);
    } finally {
      clearTimeout(timeout);
    }
  }

  async trace(name, fn, options = {}) {
    const start = Date.now();
    try {
      const result = await fn();
      return result;
    } catch (error) {
      if (!options.silent) {
        console.error(`[ERROR] ${name}: ${error.message}`);
      }
      throw error;
    }
  }

  /**
   * Resolves a hostname, providing fallbacks for local development if DNS lookup fails.
   * Supports HOST_MAP environment variable (e.g. HOST_MAP=monitoring-sqlserver:127.0.0.1)
   */
  async _resolveHost(host) {
    if (!host) return "127.0.0.1";

    // 1. Check explicit HOST_MAP env var
    const hostMap = process.env.HOST_MAP || "";
    if (hostMap) {
      try {
        const mappings = hostMap.split(",").reduce((acc, curr) => {
          const [k, v] = curr.split(":");
          if (k && v) acc[k.trim()] = v.trim();
          return acc;
        }, {});
        if (mappings[host]) {
          return mappings[host];
        }
      } catch (e) {
        console.warn(
          "[Collector] Failed to parse HOST_MAP env var:",
          e.message,
        );
      }
    }

    // 2. Built-in fallback for local dev with Docker
    // If it fails with ENOTFOUND, it's likely a local dev environment pointing to Docker containers
    // while the agent is running natively.
    try {
      await dns.lookup(host);
    } catch (err) {
      if (err.code === "ENOTFOUND") {
        console.log(
          `[Collector] Host "${host}" not found via DNS. Falling back to "127.0.0.1" (Local Dev/Docker Mode)`,
        );
        return "127.0.0.1";
      }
    }

    return host;
  }

  // ============================================================
  // FIX 1: Merge this.dbConfig with passed config BEFORE routing
  // so that type/db_type set via updateDbConfig() is respected.
  // ============================================================
  async getDatabaseMetrics(config = {}) {
    // Merge stored config with the passed overrides so that
    // type/db_type stored via updateDbConfig() is always visible.
    const mergedConfig = { ...this.dbConfig, ...config };

    console.log(
      "[DEBUG] Collector getDatabaseMetrics started. Config:",
      JSON.stringify({ ...mergedConfig, password: "***" }),
    );
    const metrics = [];

    // Add a heart-beat debug metric so we know the function at least started
    metrics.push({
      identifier: "collector_debug",
      value: 1,
      unit: "status",
      metadata: {
        timestamp: new Date().toISOString(),
        config_type: mergedConfig.type || mergedConfig.db_type || "not_set",
        host: mergedConfig.host || "not_set",
      },
    });

    try {
      if (mergedConfig.type === "mssql" || mergedConfig.db_type === "mssql") {
        console.log("[DEBUG] Routing to MSSQL collector");
        const mssqlMetrics = await this.fetchSqlServerMetrics(mergedConfig);
        return [...metrics, ...mssqlMetrics];
      }

      console.log("[DEBUG] Routing to MySQL collector");
      const mysqlMetrics = await this.fetchDatabaseMetrics(mergedConfig);
      return [...metrics, ...mysqlMetrics];
    } catch (error) {
      console.error("[Collector] Database metrics collection error:", error);
      return [...metrics, { error: error.message, stack: error.stack }];
    }
  }

  async fetchSqlServerMetrics(config = {}) {
    const metrics = [];
    let pool;
    try {
      const { host, port, username, password } = {
        ...this.dbConfig,
        ...config,
      };

      const resolvedHost = await this._resolveHost(host);

      const sqlConfig = {
        user: username,
        password: password,
        server: resolvedHost,
        port: parseInt(port) || 1433,
        options: {
          encrypt: false, // For local dev/internal networks
          trustServerCertificate: true,
        },
        connectTimeout: 5000,
        requestTimeout: 10000,
      };

      pool = await sql.connect(sqlConfig);

      // ================================================================
      // 1. General Metrics — each query is independent so one failing
      //    doesn't kill the rest. Run them individually with try/catch
      //    to match MySQL's resilient pattern.
      // ================================================================

      // 1a. Threads (connections) — mirrors MySQL "Threads_connected"
      try {
        const r = await pool
          .request()
          .query(
            `SELECT ISNULL(COUNT(*), 0) as val FROM sys.dm_exec_sessions WHERE is_user_process = 1`,
          );
        metrics.push({
          identifier: "threads",
          value: parseInt(r.recordset[0]?.val) || 0,
          unit: "threads",
          metadata: { db_type: "mssql" },
        });
      } catch (e) {
        console.error("[MSSQL] threads query failed:", e.message);
      }

      // 1b. Uptime in seconds — mirrors MySQL "Uptime"
      try {
        const r = await pool
          .request()
          .query(
            `SELECT ISNULL(DATEDIFF(second, sqlserver_start_time, GETDATE()), 0) as val FROM sys.dm_os_sys_info`,
          );
        const uptime = parseInt(r.recordset[0]?.val) || 0;
        metrics.push({
          identifier: "uptime",
          value: uptime,
          unit: "seconds",
          metadata: { db_type: "mssql" },
        });
      } catch (e) {
        console.error("[MSSQL] uptime query failed:", e.message);
      }

      // 1c. CPU busy / IO busy
      try {
        const r = await pool
          .request()
          .query(
            `SELECT ISNULL(@@CPU_BUSY, 0) as cpu_busy, ISNULL(@@IO_BUSY, 0) as io_busy`,
          );
        const row = r.recordset[0];
        if (row) {
          metrics.push({
            identifier: "cpu_busy",
            value: parseFloat(row.cpu_busy) || 0,
            unit: "ticks",
            metadata: { db_type: "mssql" },
          });
          metrics.push({
            identifier: "io_busy",
            value: parseFloat(row.io_busy) || 0,
            unit: "ticks",
            metadata: { db_type: "mssql" },
          });
        }
      } catch (e) {
        console.error("[MSSQL] cpu/io query failed:", e.message);
      }

      // 1d. Questions (batch requests) — mirrors MySQL "Questions"
      try {
        const r = await pool.request().query(`
          SELECT ISNULL(SUM(CAST(cntr_value AS BIGINT)), 0) as val
          FROM sys.dm_os_performance_counters
          WHERE counter_name = 'Batch Requests/sec'
            AND object_name LIKE '%SQL Statistics%'
        `);
        const val = parseInt(r.recordset[0]?.val) || 0;

        metrics.push({
          identifier: "questions",
          value: val,
          unit: "queries",
          metadata: { db_type: "mssql" },
        });

        // Calculate QPS delta (like MySQL queries_per_second_avg)
        if (this.lastMssqlQuestions !== undefined && this.lastMssqlUpdate) {
          const diff = Date.now() - this.lastMssqlUpdate;
          if (diff > 0) {
            const qpsValue = (val - this.lastMssqlQuestions) / (diff / 1000);
            metrics.push({
              identifier: "queries_per_second_avg",
              value: parseFloat(Math.max(0, qpsValue).toFixed(2)),
              unit: "qps",
              metadata: { db_type: "mssql" },
            });
          }
        }
        this.lastMssqlQuestions = val;
        this.lastMssqlUpdate = Date.now();
      } catch (e) {
        console.error("[MSSQL] questions query failed:", e.message);
      }

      // 1e. Open tables (compiled plans as proxy) — mirrors MySQL "Open_tables"
      try {
        const r = await pool
          .request()
          .query(
            `SELECT ISNULL(COUNT(*), 0) as val FROM sys.dm_exec_cached_plans`,
          );
        metrics.push({
          identifier: "open_tables",
          value: parseInt(r.recordset[0]?.val) || 0,
          unit: "tables",
          metadata: { db_type: "mssql" },
        });
      } catch (e) {
        console.error("[MSSQL] open_tables query failed:", e.message);
      }

      // 1f. Slow queries count — mirrors MySQL "Slow_queries"
      try {
        const r = await pool.request().query(`
          SELECT ISNULL(COUNT(*), 0) as val
          FROM sys.dm_exec_query_stats s
          WHERE s.execution_count > 0
            AND s.total_elapsed_time / s.execution_count > 5000000
        `);
        metrics.push({
          identifier: "slow_queries",
          value: parseInt(r.recordset[0]?.val) || 0,
          unit: "queries",
          metadata: { db_type: "mssql" },
        });
      } catch (e) {
        console.error("[MSSQL] slow_queries count failed:", e.message);
      }

      // ================================================================
      // 2. Databases List — mirrors MySQL SHOW PROCESSLIST db grouping
      // ================================================================
      try {
        const dbResult = await pool.request().query(`
          SELECT 
            d.name,
            (SELECT COUNT(*) FROM sys.dm_exec_sessions s
             WHERE s.database_id = d.database_id AND s.is_user_process = 1) as connections,
            (SELECT COUNT(*) FROM sys.dm_exec_requests r
             WHERE r.database_id = d.database_id) as active_queries
          FROM sys.databases d
          WHERE d.database_id > 4
        `);

        const databases = (dbResult.recordset || []).map((row) => ({
          name: row.name,
          connections: parseInt(row.connections) || 0,
          active_queries: parseInt(row.active_queries) || 0,
        }));

        metrics.push({
          identifier: "active_databases_list",
          value: databases.length,
          unit: "databases",
          metadata: { databases, db_type: "mssql" },
        });
      } catch (e) {
        console.error("[MSSQL] databases list query failed:", e.message);
      }

      // ================================================================
      // 3. Active Queries — mirrors MySQL SHOW FULL PROCESSLIST
      // ================================================================
      try {
        const activeQueryResult = await pool.request().query(`
          SELECT 
            CAST(r.session_id AS NVARCHAR(20)) as id,
            CAST(ISNULL(s.login_name, 'N/A') AS NVARCHAR(128)) as [user],
            CAST(ISNULL(DB_NAME(r.database_id), 'master') AS NVARCHAR(128)) as db,
            CAST(ISNULL(r.status, 'N/A') AS NVARCHAR(20)) as state,
            CAST(ISNULL(r.total_elapsed_time, 0) / 1000.0 AS NVARCHAR(20)) as time,
            REPLACE(REPLACE(CAST(ISNULL(t.text, 'N/A') AS NVARCHAR(MAX)), CHAR(10), ' '), CHAR(13), ' ') as query,
            CAST(ISNULL(s.host_name, 'N/A') AS NVARCHAR(128)) as host
          FROM sys.dm_exec_requests r
          INNER JOIN sys.dm_exec_sessions s ON r.session_id = s.session_id
          CROSS APPLY sys.dm_exec_sql_text(r.sql_handle) t
          WHERE r.session_id <> @@SPID
        `);

        // Recently completed queries (best-effort, last 30s)
        let recentQueries = [];
        try {
          const recentResult = await pool.request().query(`
            SELECT TOP 5
              'RECENT' as id,
              'N/A' as [user],
              CAST(ISNULL(DB_NAME(t.dbid), 'master') AS NVARCHAR(128)) as db,
              'completed' as state,
              CAST(qs.total_elapsed_time / NULLIF(qs.execution_count, 0) / 1000000.0 AS NVARCHAR(20)) as time,
              REPLACE(REPLACE(CAST(ISNULL(t.text, 'N/A') AS NVARCHAR(MAX)), CHAR(10), ' '), CHAR(13), ' ') as query,
              'N/A' as host
            FROM sys.dm_exec_query_stats qs
            CROSS APPLY sys.dm_exec_sql_text(qs.sql_handle) t
            WHERE qs.last_execution_time > DATEADD(second, -30, GETDATE())
              AND t.text NOT LIKE '%dm_exec_query_stats%'
            ORDER BY qs.last_execution_time DESC
          `);
          recentQueries = recentResult.recordset || [];
        } catch (e) {
          console.error("[MSSQL] Recent queries fetch failed:", e.message);
        }

        const active_queries = [
          ...(activeQueryResult.recordset || []),
          ...recentQueries,
        ].map((row) => ({
          ...row,
          time: parseFloat(row.time) || 0,
        }));

        metrics.push({
          identifier: "active_queries_list",
          value: active_queries.length,
          unit: "queries",
          metadata: { queries: active_queries, db_type: "mssql" },
        });
        metrics.push({
          identifier: "active_queries",
          value: active_queries.length,
          unit: "queries",
          metadata: { db_type: "mssql" },
        });
      } catch (e) {
        console.error("[MSSQL] active queries failed:", e.message);
      }

      // ================================================================
      // 4. Slow Queries List — mirrors MySQL slow_log
      // ================================================================
      try {
        const slowResult = await pool.request().query(`
          SELECT TOP 20 
            REPLACE(REPLACE(CAST(ISNULL(t.text, 'N/A') AS NVARCHAR(MAX)), CHAR(10), ' '), CHAR(13), ' ') as query,
            CAST(
              CAST(ISNULL(s.total_elapsed_time, 0) AS FLOAT)
              / CASE WHEN ISNULL(s.execution_count, 0) = 0 THEN 1 ELSE s.execution_count END
              / 1000000.0
            AS NVARCHAR(20)) as time,
            CAST(s.last_execution_time AS NVARCHAR(32)) as start_time,
            CAST(ISNULL(DB_NAME(t.dbid), 'master') AS NVARCHAR(128)) as db
          FROM sys.dm_exec_query_stats s
          CROSS APPLY sys.dm_exec_sql_text(s.sql_handle) t
          WHERE s.execution_count > 0
          ORDER BY s.total_elapsed_time DESC
        `);

        const slow_queries = (slowResult.recordset || []).map((row) => ({
          ...row,
          id: "MSSQL_SLOW",
          time: parseFloat(row.time) || 0,
          user: "N/A",
          is_historical: true,
        }));

        metrics.push({
          identifier: "slow_queries_list",
          value: slow_queries.length,
          unit: "queries",
          metadata: { queries: slow_queries, db_type: "mssql" },
        });
      } catch (e) {
        console.error("[MSSQL] slow queries list failed:", e.message);
      }
    } catch (err) {
      // Connection-level failure — re-throw so getDatabaseMetrics reports it
      throw err;
    } finally {
      if (pool) {
        try {
          await pool.close();
        } catch (e) {
          /* ignore close errors */
        }
      }
    }
    return metrics;
  }

  async fetchDatabaseMetrics(config = {}) {
    const metrics = [];
    let connection;
    try {
      const mergedConfig = { ...this.dbConfig, ...config };
      const { host, port, username, password } = mergedConfig;

      let dbHost = host || "127.0.0.1";
      if (dbHost === "localhost") dbHost = "127.0.0.1";

      const resolvedHost = await this._resolveHost(dbHost);
      const finalHost = resolvedHost || "127.0.0.1";
      const finalPort = parseInt(port) || 3306;

      console.log(
        `[Database] Mode: Network (TCP) for ${finalHost}:${finalPort}`,
      );

      connection = await mysql.createConnection({
        host: finalHost,
        port: finalPort,
        user: username,
        password: password,
        connectTimeout: 5000,
      });

      // 1. General status via mysqladmin-equivalent (SHOW GLOBAL STATUS)
      const [statusRows] = await connection.query("SHOW GLOBAL STATUS");
      const s = {};
      for (const row of statusRows) {
        s[(row.Variable_name || "").toLowerCase()] = row.Value;
      }

      const uptime = parseInt(s["uptime"]) || 0;
      const threads = parseInt(s["threads_connected"]) || 0;
      const questions = parseInt(s["questions"]) || 0;
      const slowQCount = parseInt(s["slow_queries"]) || 0;
      const opens = parseInt(s["opened_tables"]) || 0;
      const flushTables = parseInt(s["flush_tables"]) || 0;
      const openTables = parseInt(s["open_tables"]) || 0;
      const qps = questions / (uptime || 1);

      if (uptime)
        metrics.push({
          identifier: "uptime",
          value: uptime,
          unit: "seconds",
        });
      if (threads)
        metrics.push({
          identifier: "threads",
          value: threads,
          unit: "threads",
        });
      if (questions)
        metrics.push({
          identifier: "questions",
          value: questions,
          unit: "queries",
        });
      metrics.push({
        identifier: "slow_queries",
        value: slowQCount,
        unit: "queries",
      });
      if (opens)
        metrics.push({
          identifier: "opens",
          value: opens,
          unit: "tables",
        });
      if (flushTables)
        metrics.push({
          identifier: "flush_tables",
          value: flushTables,
          unit: "tables",
        });
      metrics.push({
        identifier: "open_tables",
        value: openTables,
        unit: "tables",
      });
      metrics.push({
        identifier: "queries_per_second_avg",
        value: parseFloat(qps.toFixed(2)),
        unit: "qps",
      });

      // 2. Replication status
      try {
        const [slaveRows] = await connection.query("SHOW SLAVE STATUS");
        if (slaveRows && slaveRows.length > 0) {
          const sl = slaveRows[0];
          const ioRunning = sl.Slave_IO_Running || "";
          const sqlRunning = sl.Slave_SQL_Running || "";

          metrics.push({
            identifier: "slave_io_running",
            value: ioRunning.toLowerCase() === "yes" ? 1 : 0,
            unit: "status",
            metadata: { text: ioRunning },
          });
          metrics.push({
            identifier: "slave_sql_running",
            value: sqlRunning.toLowerCase() === "yes" ? 1 : 0,
            unit: "status",
            metadata: { text: sqlRunning },
          });
          if (sl.Seconds_Behind_Master !== null) {
            metrics.push({
              identifier: "seconds_behind_master",
              value: parseInt(sl.Seconds_Behind_Master),
              unit: "seconds",
            });
          }
        }
      } catch (_e) {}

      // 3. Process list — active databases, running queries, live slow queries
      const [processRows] = await connection.query("SHOW FULL PROCESSLIST");

      const dbCounts = {};
      const activeQueries = {};
      const activeQueriesList = [];
      const slowQueriesList = [];

      for (const row of processRows) {
        const dbName = row.db || "system";
        const command = row.Command || "Sleep";
        const time = parseInt(row.Time) || 0;
        const info = row.Info;
        const user = row.User || "";
        const rowHost = row.Host || "";
        const state = row.State || "";
        const id = row.Id || 0;

        dbCounts[dbName] = (dbCounts[dbName] || 0) + 1;

        if (
          command !== "Sleep" &&
          command !== "Connect" &&
          command !== "Binlog Dump" &&
          command !== "Daemon"
        ) {
          activeQueries[dbName] = (activeQueries[dbName] || 0) + 1;

          if (info && !String(info).includes("SHOW FULL PROCESSLIST")) {
            const qData = {
              id: String(id),
              user,
              host: rowHost,
              db: dbName,
              time,
              state,
              query: String(info),
            };
            activeQueriesList.push(qData);

            if (time >= 5) {
              slowQueriesList.push(qData);
            }
          }
        }
      }

      const databases = Object.keys(dbCounts).map((name) => ({
        name,
        connections: dbCounts[name],
        active_queries: activeQueries[name] || 0,
      }));

      if (databases.length > 0) {
        metrics.push({
          identifier: "active_databases_list",
          value: databases.length,
          unit: "databases",
          metadata: { databases },
        });
      }

      if (activeQueriesList.length > 0) {
        metrics.push({
          identifier: "active_queries_list",
          value: activeQueriesList.length,
          unit: "queries",
          metadata: { queries: activeQueriesList },
        });
        metrics.push({
          identifier: "active_queries",
          value: activeQueriesList.length,
          unit: "queries",
        });
      }

      // 4. Historical slow queries from mysql.slow_log
      const historicalSlowQueries = [];
      try {
        const [slowRows] = await connection.query(
          "SELECT start_time, user_host, query_time, db, CAST(sql_text AS CHAR) as query FROM mysql.slow_log ORDER BY start_time DESC LIMIT 20",
        );
        for (const row of slowRows) {
          const qTimeStr = String(row.query_time || "00:00:00");
          const parts = qTimeStr.split(":");
          let seconds = 0;
          if (parts.length === 3) {
            seconds =
              parseFloat(parts[0]) * 3600 +
              parseFloat(parts[1]) * 60 +
              parseFloat(parts[2]);
          }
          historicalSlowQueries.push({
            id: "HIST",
            user: row.user_host || "",
            db: row.db || "system",
            time: Math.round(seconds),
            query: row.query || "",
            start_time: row.start_time || null,
            is_historical: true,
          });
        }
      } catch (_e) {
        // slow_log table may not exist or not be enabled
      }

      // Merge live + historical (avoid duplicates by query text)
      const mergedSlowQueries = [...slowQueriesList];
      const liveQueriesText = new Set(slowQueriesList.map((q) => q.query));
      for (const hq of historicalSlowQueries) {
        if (!liveQueriesText.has(hq.query)) {
          mergedSlowQueries.push(hq);
        }
      }

      if (mergedSlowQueries.length > 0) {
        metrics.push({
          identifier: "slow_queries_list",
          value: mergedSlowQueries.length,
          unit: "queries",
          metadata: { queries: mergedSlowQueries },
        });
      }

      // 5. Open tables
      try {
        let [openRows] = await connection.query(
          "SHOW OPEN TABLES WHERE In_use > 0 OR Name_locked > 0",
        );
        if (openRows.length === 0) {
          // Fallback: get tables from information_schema
          const [schemaRows] = await connection.query(
            "SELECT TABLE_SCHEMA as `Database`, TABLE_NAME as `Table`, 0 as In_use, 0 as Name_locked FROM information_schema.tables WHERE TABLE_SCHEMA NOT IN ('information_schema', 'mysql', 'performance_schema', 'sys') LIMIT 20",
          );
          openRows = schemaRows;
        }

        const openTablesList = openRows.map((row) => ({
          db: row.Database || row.database || "",
          table: row.Table || row.table || "",
          in_use: parseInt(row.In_use) || 0,
          locked: parseInt(row.Name_locked) || 0,
        }));

        if (openTablesList.length > 0) {
          metrics.push({
            identifier: "open_tables_list",
            value: openTablesList.length,
            unit: "tables",
            metadata: { tables: openTablesList },
          });
        }
      } catch (_e) {}
    } catch (err) {
      if (err.message && !err.message.includes("Execution failed")) {
        console.error("Database metrics collection failed:", err.message);
      }
    } finally {
      if (connection) await connection.end();
    }
    return metrics;
  }

  // ---------------- SYSTEM ----------------

  async getActiveUsers() {
    return this.state.activeUsers;
  }

  async fetchActiveUsers() {
    try {
      const connections = await this.withTimeout(si.networkConnections(), 5000);

      return connections
        .filter(
          (i) =>
            i.peerAddress !== "0.0.0.0" &&
            i.peerAddress !== "127.0.0.1" &&
            i.peerAddress !== "Address" &&
            i.peerAddress !== "[::]" &&
            i.peerAddress !== "::1" &&
            i.peerAddress !== "*" &&
            i.peerAddress !== "::" &&
            i.peerAddress !== "[::1]",
        )
        .map((c) => ({
          ip: c.peerAddress || "unknown",
          local_port: c.localPort,
          remote_port: c.peerPort,
          protocol: c.protocol,
          state: c.state,
          process_name: c.process,
        }));
    } catch {
      return [];
    }
  }

  async getSystemInfo() {
    const data = await this.fetchSystemInfo();
    this.state.systemInfo = data;
    return data;
  }

  async fetchSystemInfo() {
    try {
      const [osInfo, system] = await this.withTimeout(
        Promise.all([si.osInfo(), si.system()]),
        5000,
      );

      return {
        sysName: os.hostname(),
        sysDescr: `${osInfo.distro} ${osInfo.release} ${osInfo.arch}`.trim(),
        sysUpTime: Math.round(os.uptime()),
        platform: osInfo.platform || os.platform(),
        arch: osInfo.arch || os.arch(),
        distro: osInfo.distro || os.type(),
        kernel: osInfo.kernel || os.release(),
        sysContact: system.manufacturer || system.model || "",
        sysLocation: "Local Agent",
      };
    } catch (err) {
      return {
        sysName: os.hostname(),
        sysDescr: `${os.type()} ${os.release()} ${os.arch()}`,
        sysUpTime: Math.round(os.uptime()),
        platform: os.platform(),
        arch: os.arch(),
        distro: os.type(),
        kernel: os.release(),
        sysContact: "",
        sysLocation: "Local Agent",
      };
    }
  }

  // ---------------- CPU ----------------

  async getCpuMetrics() {
    const data = await this.fetchCpuMetrics();
    this.state.cpu = data;
    return data;
  }

  async fetchCpuMetrics() {
    try {
      const currentTicks = this.getCpuTicks();
      const lastTicks = this._lastCpuTimes;
      this._lastCpuTimes = currentTicks;

      const deltaTotal = currentTicks.total - lastTicks.total;
      const deltaIdle = currentTicks.idle - lastTicks.idle;
      const deltaUser = currentTicks.user - lastTicks.user;
      const deltaSystem = currentTicks.sys - lastTicks.sys;

      let currentLoad = 0;
      let currentLoadUser = 0;
      let currentLoadSystem = 0;

      if (deltaTotal > 0) {
        currentLoad = Math.max(
          0,
          Math.min(100, (1 - deltaIdle / deltaTotal) * 100),
        );
        currentLoadUser = Math.max(
          0,
          Math.min(100, (deltaUser / deltaTotal) * 100),
        );
        currentLoadSystem = Math.max(
          0,
          Math.min(100, (deltaSystem / deltaTotal) * 100),
        );
      }

      // We still try to get rich info from systeminformation but with short timeouts
      // and we don't let it override our calculated load if it fails or returns 0 unnecessarily.
      let cpuInfo = {
        brand: "unknown",
        cores: currentTicks.count,
        physicalCores: currentTicks.count,
        speed: 0,
      };
      try {
        const siCpu = await this.withTimeout(si.cpu(), 1000);
        cpuInfo = {
          brand: siCpu.brand,
          cores: siCpu.cores,
          physicalCores: siCpu.physicalCores,
          speed: siCpu.speed,
        };
      } catch (e) {
        const cpus = os.cpus();
        cpuInfo.brand = cpus[0]?.model || "unknown";
      }

      return {
        brand: cpuInfo.brand,
        cores: cpuInfo.cores,
        physicalCores: cpuInfo.physicalCores,
        currentLoad: Number(currentLoad.toFixed(2)),
        currentLoadUser: Number(currentLoadUser.toFixed(2)),
        currentLoadSystem: Number(currentLoadSystem.toFixed(2)),
        avgLoad: !this.isWindows
          ? os.loadavg()[0]
          : Number((currentLoad / 100).toFixed(2)),
        currentSpeed: cpuInfo.speed,
      };
    } catch (err) {
      console.error("[ERROR] fetchCpuMetrics:", err.message);
      const cpus = os.cpus();
      return {
        brand: cpus[0]?.model || "unknown",
        cores: cpus.length,
        physicalCores: cpus.length,
        currentLoad: 0,
        avgLoad: 0,
      };
    }
  }

  // ---------------- MEMORY ----------------

  async getMemoryMetrics() {
    const data = await this.fetchMemoryMetrics();
    this.state.memory = data;
    return data;
  }

  async fetchMemoryMetrics() {
    try {
      const mem = await this.withTimeout(si.mem(), 5000);
      let { total, used, available } = mem;

      const mem_percent = ((total - available) / total) * 100;
      return {
        value: Number(mem_percent.toFixed(2)),
        unit: "%",
        metadata: {
          total_kb: Math.round(total / 1024),
          used_kb: Math.round(used / 1024),
          free_kb: Math.round(available / 1024),
        },
      };
    } catch {
      const total = os.totalmem();
      const free = os.freemem();
      const used = total - free;

      return {
        value: Number(((used / total) * 100).toFixed(2)),
        unit: "%",
        metadata: {
          total_kb: Math.round(total / 1024),
          used_kb: Math.round(used / 1024),
          free_kb: Math.round(free / 1024),
        },
      };
    }
  }

  // ---------------- DISK ----------------

  async getDiskMetrics() {
    const data = await this.fetchDiskMetrics();
    this.state.disk = data;
    return data;
  }

  async fetchDiskMetrics() {
    try {
      const disks = await this.withTimeout(si.fsSize(), 10000);

      return disks
        .filter((d) => d.size > 0)
        .map((disk) => ({
          identifier: disk.mount || disk.fs,
          value: Number((disk.use || 0).toFixed(2)),
          unit: "%",
          metadata: {
            total_kb: Math.round(disk.size / 1024),
            used_kb: Math.round(disk.used / 1024),
            path: disk.mount,
            fs: disk.fs,
          },
        }));
    } catch {
      return [];
    }
  }

  // ---------------- NETWORK ----------------

  async getNetworkMetrics() {
    return this.state.network;
  }

  async fetchNetworkMetrics() {
    try {
      const [ifaces, stats] = await this.withTimeout(
        Promise.all([si.networkInterfaces(), si.networkStats()]),
        10000,
      );

      return ifaces.map((iface) => {
        const stat = stats.find((s) => s.iface === iface.iface);

        return {
          name: iface.iface,
          status: iface.operstate === "up" ? "up" : "down",
          in_octets: stat?.rx_sec || 0,
          out_octets: stat?.tx_sec || 0,
          ip_address: iface.ip4 || iface.ip6,
          mac_address: iface.mac,
        };
      });
    } catch {
      const interfaces = os.networkInterfaces();

      return Object.entries(interfaces).map(([name, info]) => ({
        name,
        status: "unknown",
        ip_address: info?.[0]?.address || "",
        mac_address: info?.[0]?.mac || "",
      }));
    }
  }

  async getNetworkConnections() {
    return this.state.connections;
  }

  async fetchNetworkConnections() {
    try {
      const connections = await this.withTimeout(
        si.networkConnections(),
        10000,
      );
      return connections.map((c) => ({
        local_address: c.localAddress,
        local_port: c.localPort,
        remote_address: c.peerAddress,
        remote_port: c.peerPort,
        state: c.state,
        protocol: c.protocol,
        process: c.process,
      }));
    } catch (err) {
      console.error("Failed to collect network connections:", err);
      return [];
    }
  }

  // ---------------- PROCESSES ----------------

  async getProcesses() {
    return this.state.processes;
  }

  async fetchProcesses(limit = 100) {
    try {
      const data = await this.withTimeout(si.processes(), 5000);

      const list = data.list
        .map((p) => ({
          pid: p.pid,
          name: p.name,
          cpu_percent: Number((p.cpu || 0).toFixed(2)),
          memory: Math.round((p.memRss || 0) / 1024 / 1024),
          user: p.user || "",
          status: p.state || "running",
        }))
        .sort((a, b) => b.cpu_percent - a.cpu_percent);

      return limit > 0 ? list.slice(0, limit) : list;
    } catch {
      return [];
    }
  }

  // ---------------- COMMANDS ----------------

  async executeCommand(command, env = {}, options = {}) {
    return this.trace(
      "executeCommand",
      async () => {
        try {
          // If command is an array, use spawnAsync (SECURE)
          if (Array.isArray(command)) {
            const [cmd, ...args] = command;
            const { stdout, stderr } = await spawnAsync(cmd, args, {
              timeout: 15000,
              env,
            });
            return stdout || stderr;
          }

          // Fallback to exec (legacy/shell commands)
          const { stdout, stderr } = await execAsync(command, {
            timeout: 15000,
            env: { ...process.env, ...env },
          });
          return stdout || stderr;
        } catch (error) {
          if (error.stdout || error.stderr) {
            return (error.stdout || "") + (error.stderr || "");
          }
          throw new Error(`Execution failed: ${error.message}`);
        }
      },
      options,
    );
  }

  // ---------------- LOGS ----------------

  async getSystemLogs() {
    return this.state.logs;
  }

  async fetchSystemLogs(limit = 50) {
    try {
      if (this.isWindows) {
        // Fetch Windows System logs (Error, Warning, Critical)
        const psScript = `Get-WinEvent -FilterHashtable @{LogName='System'; Level=1,2,3} -MaxEvents ${limit} | Select-Object @{N='time_created';E={$_.TimeCreated.ToString('yyyy-MM-dd HH:mm:ss')}}, @{N='level_display_name';E={$_.LevelDisplayName}}, @{N='message';E={$_.Message}} | ConvertTo-Json`;
        const result = await this.executeCommand([
          "powershell",
          "-Command",
          psScript,
        ]);
        if (result) {
          try {
            return JSON.parse(result);
          } catch (e) {
            console.error("Failed to parse Windows logs JSON:", e);
            return [];
          }
        }
      } else {
        // Fetch Linux Journald logs (Error or worse)
        const result = await this.executeCommand([
          "journalctl",
          "-p",
          "3",
          "-n",
          String(limit),
          "--no-pager",
          "-o",
          "json",
        ]);
        if (result) {
          return result
            .trim()
            .split("\n")
            .map((line) => {
              try {
                const log = JSON.parse(line);
                return {
                  time_created: new Date(
                    parseInt(log.__REALTIME_TIMESTAMP) / 1000,
                  ).toISOString(),
                  level_display_name: "Error",
                  message: log.MESSAGE,
                };
              } catch {
                return null;
              }
            })
            .filter(Boolean);
        }
      }
    } catch (error) {
      console.error("Log collection failed:", error.message);
    }
    return [];
  }

  async fetchPaginatedLogs(page = 1, limit = 50, search = "") {
    const offset = (page - 1) * limit;
    
    try {
      if (this.isWindows) {
        let filterCmd = `Get-WinEvent -FilterHashtable @{LogName='System'; Level=1,2,3} -MaxEvents 10000 -ErrorAction SilentlyContinue`;
        if (search) {
          const safeSearch = search.replace(/'/g, "''");
          filterCmd += ` | Where-Object { $_.Message -like '*${safeSearch}*' }`;
        }

        const psScriptCount = `(${filterCmd}).Count`;
        const psScriptData = `
          ${filterCmd} | Select-Object -Skip ${offset} -First ${limit} |
          Select-Object @{N='time_created';E={$_.TimeCreated.ToString('yyyy-MM-dd HH:mm:ss')}}, @{N='level_display_name';E={$_.LevelDisplayName}}, @{N='message';E={$_.Message}} | ConvertTo-Json
        `;
        
        const [countResult, dataResult] = await Promise.all([
          this.executeCommand(["powershell", "-Command", psScriptCount]),
          this.executeCommand(["powershell", "-Command", psScriptData])
        ]);

        let total = 0;
        if (countResult && !isNaN(parseInt(countResult.trim()))) {
          total = parseInt(countResult.trim());
        }

        let logs = [];
        if (dataResult) {
          try {
            const parsed = JSON.parse(dataResult);
            logs = Array.isArray(parsed) ? parsed : (parsed ? [parsed] : []);
          } catch (e) {
            // Ignore parse errors on empty
          }
        }

        return {
          data: logs,
          meta: {
            total,
            per_page: limit,
            current_page: page,
            last_page: Math.ceil(total / limit) || 1
          }
        };
      } else {
        // journalctl doesn't support offset easily. We can use --reverse and grab more, but it's inefficient.
        // A better approach: limit to the last 10000 entries so we don't timeout on huge logs.
        let grepFilter = "";
        if (search) {
          const safeSearch = search.replace(/'/g, "'\\''");
          grepFilter = ` | grep -i '${safeSearch}'`;
        }

        const countResult = await this.executeCommand(["sh", "-c", `journalctl -p 3 --reverse -n 10000${grepFilter} | wc -l`]);
        let total = 0;
        if (countResult && !isNaN(parseInt(countResult.trim()))) {
          total = parseInt(countResult.trim());
          if (total > 10000) total = 10000;
        }

        const awkCmd = `journalctl -p 3 --reverse -n 10000 -o json${grepFilter} | awk 'NR>${offset} && NR<=${offset + limit}'`;
        const dataResult = await this.executeCommand(["sh", "-c", awkCmd]);

        let logs = [];
        if (dataResult) {
          logs = dataResult
            .trim()
            .split("\n")
            .map((line) => {
              try {
                const log = JSON.parse(line);
                return {
                  time_created: new Date(parseInt(log.__REALTIME_TIMESTAMP) / 1000).toISOString(),
                  level_display_name: "Error",
                  message: log.MESSAGE,
                };
              } catch {
                return null;
              }
            })
            .filter(Boolean);
        }

        return {
          data: logs,
          meta: {
            total: total > 0 ? total : 0,
            per_page: limit,
            current_page: page,
            last_page: Math.ceil(total / limit) || 1
          }
        };
      }
    } catch (error) {
      console.error("Paginated Log collection failed:", error.message);
      return { data: [], meta: { total: 0, per_page: limit, current_page: page, last_page: 1 } };
    }
  }

  // ---------------- DOCKER ----------------
  async getDockerContainers() {
    try {
      // 1. Get all containers with basic info
      const { stdout: psStdout } = await spawnAsync(
        "docker",
        ["ps", "-a", "--format", "{{json .}}"],
        { timeout: 10000 },
      );

      const containers = psStdout
        .split("\n")
        .filter((l) => l.trim().startsWith("{"))
        .map((line) => {
          try {
            const data = JSON.parse(line);
            return {
              id: data.ID,
              name: data.Names || "",
              image: data.Image || "",
              state: data.State || "unknown",
              status: data.Status || "",
              created_at: data.CreatedAt || null,
              ports: data.Ports || null,
              cpu_percent: null,
              memory_usage: null,
              memory_percent: null,
              network_rx: null,
              network_tx: null,
              internal_ip: null,
              subnet: null,
              gateway: null,
            };
          } catch {
            return null;
          }
        })
        .filter(Boolean);

      if (containers.length > 0) {
        // 2. Get network details (IP/Subnet/Gateway) for all containers in one batch
        try {
          const ids = containers.map((c) => c.id);
          const { stdout: netStdout } = await spawnAsync(
            "docker",
            [
              "inspect",
              "--format",
              "{{.ID}} {{range .NetworkSettings.Networks}}{{.IPAddress}}/{{.IPPrefixLen}}|{{.Gateway}} {{end}}",
              ...ids,
            ],
            { timeout: 5000 },
          );

          if (netStdout) {
            const netLines = netStdout.split("\n").filter((l) => l.trim());
            for (const line of netLines) {
              const [fullId, ...networkPairs] = line.trim().split(" ");
              const shortId = fullId.substring(0, 12);
              const container = containers.find(
                (c) => c.id === shortId || fullId.startsWith(c.id),
              );

              if (container && networkPairs.length > 0) {
                // Take the first network found as the "internal" one
                const mainNet = networkPairs[0];
                if (mainNet && mainNet.includes("/")) {
                  const [ipSubnet, gateway] = mainNet.split("|");
                  const [ip, prefix] = ipSubnet.split("/");
                  container.internal_ip = ip || null;
                  container.subnet = prefix ? `/${prefix}` : null;
                  container.gateway = gateway || null;
                }
              }
            }
          }
        } catch (err) {
          console.error(
            "[Docker] Network info collection failed:",
            err.message,
          );
        }
      }

      // 3. Get stats for running containers
      try {
        const { stdout: statsStdout } = await spawnAsync(
          "docker",
          ["stats", "--no-stream", "--format", "{{json .}}"],
          { timeout: 10000 },
        );

        if (statsStdout) {
          const statsLines = statsStdout
            .split("\n")
            .filter((l) => l.trim().startsWith("{"));
          const statsMap = new Map();

          for (const line of statsLines) {
            try {
              const s = JSON.parse(line);
              statsMap.set(s.ID || s.Container, s);
            } catch {}
          }

          const parsePercent = (val) => {
            if (val === undefined || val === null) return null;
            const parsed = parseFloat(String(val).replace("%", ""));
            return isNaN(parsed) ? null : parsed;
          };
          const parseNetwork = (val, index) => {
            if (!val) return null;
            const parts = val.split("/");
            if (parts.length < 2) return null;
            const part = parts[index].trim();
            const num = parseFloat(part.replace(/[a-zA-Z]/g, ""));
            return isNaN(num) ? null : num;
          };

          for (const c of containers) {
            const s = statsMap.get(c.id);
            if (s) {
              c.cpu_percent = parsePercent(s.CPUPerc);
              c.memory_usage = s.MemUsage || null;
              c.memory_percent = parsePercent(s.MemPerc);
              c.network_rx = parseNetwork(s.NetIO, 0);
              c.network_tx = parseNetwork(s.NetIO, 1);
            }
          }
        }
      } catch (err) {
        console.error("[Docker] Stats collection failed:", err.message);
      }

      return containers;
    } catch (err) {
      console.error("[ERROR] getDockerContainers:", err.message);
      return [];
    }
  }

  async executeDockerAction(id, action) {
    return this.trace(`executeDockerAction ${action}`, async () => {
      try {
        const { stdout, stderr } = await spawnAsync("docker", [action, id], {
          timeout: 0,
        });
        if (stderr && !stdout) {
          throw new Error(stderr);
        }
        return stdout.trim();
      } catch (error) {
        throw new Error(`Docker ${action} failed: ${error.message}`);
      }
    });
  }

  async getDockerLogs(id, tail = 100) {
    return this.trace(`getDockerLogs ${id}`, async () => {
      try {
        const { stdout, stderr } = await spawnAsync(
          "docker",
          ["logs", "--tail", String(tail), id],
          { timeout: 15000 },
        );
        // Docker logs often go to stderr even if successful, so we combine stdout and stderr.
        return (stdout || "") + (stderr || "");
      } catch (error) {
        // If it's a real error (not just stderr), catch it specifically.
        if (error.stdout || error.stderr) {
          return (error.stdout || "") + (error.stderr || "");
        }
        throw new Error(`Docker logs failed: ${error.message}`);
      }
    });
  }

  async _getCmdVersion(cmd, args, regex) {
    try {
      const { stdout, stderr } = await spawnAsync(cmd, args, { timeout: 3000 });
      const output = (stdout || "") + (stderr || "");
      const match = output.match(regex);
      return match ? match[1] : "unknown";
    } catch (err) {
      if (err.stdout || err.stderr) {
        const output = (err.stdout || "") + (err.stderr || "");
        const match = output.match(regex);
        return match ? match[1] : "unknown";
      }
      return "unknown";
    }
  }

  async _getWebserverDomains(name, matchedProcs) {
    const domains = new Set();
    const procPath = matchedProcs.length > 0 ? matchedProcs[0].path : null;

    try {
      if (name === "nginx") {
        const pathsToSearch = [];
        if (this.isWindows) {
          if (procPath) {
            const baseDir = path.dirname(procPath);
            pathsToSearch.push(path.join(baseDir, 'conf', 'nginx.conf'));
          }
        } else {
          pathsToSearch.push('/etc/nginx/nginx.conf');
          try {
            const files = fs.readdirSync('/etc/nginx/sites-enabled');
            files.forEach(f => pathsToSearch.push(path.join('/etc/nginx/sites-enabled', f)));
          } catch {}
          try {
            const files = fs.readdirSync('/etc/nginx/conf.d');
            files.forEach(f => pathsToSearch.push(path.join('/etc/nginx/conf.d', f)));
          } catch {}
        }

        pathsToSearch.forEach(filePath => {
          try {
            if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
              const content = fs.readFileSync(filePath, 'utf8');
              const regex = /server_name\s+([^;]+);/g;
              let match;
              while ((match = regex.exec(content)) !== null) {
                const names = match[1].trim().split(/\s+/);
                names.forEach(n => {
                  if (n && n !== '_' && !n.startsWith('$') && n !== 'localhost') {
                    domains.add(n);
                  }
                });
              }
            }
          } catch {}
        });
      } else if (name === "apache") {
        const pathsToSearch = [];
        if (this.isWindows) {
          if (procPath) {
            const baseDir = path.dirname(path.dirname(procPath)); // go up from bin/
            pathsToSearch.push(path.join(baseDir, 'conf', 'httpd.conf'));
            pathsToSearch.push(path.join(baseDir, 'conf', 'extra', 'httpd-vhosts.conf'));
          }
        } else {
          pathsToSearch.push('/etc/apache2/apache2.conf');
          pathsToSearch.push('/etc/httpd/conf/httpd.conf');
          try {
            const files = fs.readdirSync('/etc/apache2/sites-enabled');
            files.forEach(f => pathsToSearch.push(path.join('/etc/apache2/sites-enabled', f)));
          } catch {}
          try {
            const files = fs.readdirSync('/etc/httpd/conf.d');
            files.forEach(f => pathsToSearch.push(path.join('/etc/httpd/conf.d', f)));
          } catch {}
        }

        pathsToSearch.forEach(filePath => {
          try {
            if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
              const content = fs.readFileSync(filePath, 'utf8');
              const regexName = /ServerName\s+([^\s\r\n]+)/gi;
              const regexAlias = /ServerAlias\s+([^\r\n]+)/gi;
              
              let match;
              while ((match = regexName.exec(content)) !== null) {
                const n = match[1].trim();
                if (n && n !== 'localhost' && !n.startsWith('*')) {
                  domains.add(n);
                }
              }
              while ((match = regexAlias.exec(content)) !== null) {
                const aliases = match[1].trim().split(/\s+/);
                aliases.forEach(alias => {
                  if (alias && alias !== 'localhost' && !alias.startsWith('*')) {
                    domains.add(alias);
                  }
                });
              }
            }
          } catch {}
        });
      } else if (name === "caddy") {
        const pathsToSearch = [];
        if (this.isWindows) {
          if (procPath) {
            const baseDir = path.dirname(procPath);
            pathsToSearch.push(path.join(baseDir, 'Caddyfile'));
          }
        } else {
          pathsToSearch.push('/etc/caddy/Caddyfile');
        }

        pathsToSearch.forEach(filePath => {
          try {
            if (fs.existsSync(filePath)) {
              const content = fs.readFileSync(filePath, 'utf8');
              const lines = content.split('\n');
              lines.forEach(line => {
                const trimmed = line.trim();
                if (trimmed && !trimmed.startsWith('#') && !trimmed.startsWith('{') && !trimmed.startsWith('}')) {
                  const parts = trimmed.split('{')[0].trim().split(',');
                  parts.forEach(p => {
                    const domain = p.trim();
                    if (domain && domain.includes('.') && !domain.includes('/') && !domain.includes(' ') && !domain.startsWith(':')) {
                      domains.add(domain);
                    }
                  });
                }
              });
            }
          } catch {}
        });

        try {
          const apiRes = await this.withTimeout(spawnAsync('curl', ['-s', 'http://localhost:2019/config/']), 2000);
          if (apiRes && apiRes.stdout) {
            const configObj = JSON.parse(apiRes.stdout);
            const scanObject = (obj) => {
              if (typeof obj === 'string') {
                if (obj.includes('.') && !obj.includes('/') && !obj.includes(' ') && !obj.startsWith(':')) {
                  domains.add(obj);
                }
              } else if (Array.isArray(obj)) {
                obj.forEach(scanObject);
              } else if (obj !== null && typeof obj === 'object') {
                Object.values(obj).forEach(scanObject);
              }
            };
            scanObject(configObj);
          }
        } catch {}
      } else if (name === "iis" && this.isWindows) {
        try {
          const psScript = "Import-Module WebAdministration -ErrorAction SilentlyContinue; Get-WebSite | ForEach-Object { $site = $_; $bindings = $site.Bindings.Collection | ForEach-Object { $_.BindingInformation }; [PSCustomObject]@{ name = $site.Name; status = $site.State.ToString().ToLower(); bindings = $bindings } } | ConvertTo-Json";
          const { stdout } = await spawnAsync("powershell", ["-Command", psScript], { timeout: 10000 });
          const res = stdout;
          if (res) {
            const sites = JSON.parse(res);
            const list = Array.isArray(sites) ? sites : [sites];
            list.forEach(site => {
              const bindings = site.bindings ? (Array.isArray(site.bindings) ? site.bindings : [site.bindings]) : [];
              bindings.forEach(bind => {
                const parts = bind.split(':');
                if (parts.length >= 3 && parts[2]) {
                  domains.add(parts[2].trim());
                }
              });
            });
          }
        } catch {}
      }
    } catch (e) {
      console.error(`[ERROR] Parsing domains for ${name}:`, e.message);
    }

    return Array.from(domains);
  }

  async getWebservers() {
    try {
      const [procData, connData] = await Promise.all([
        this.withTimeout(si.processes(), 5000).catch(() => ({ list: [] })),
        this.withTimeout(si.networkConnections(), 5000).catch(() => [])
      ]);

      const processes = procData.list || [];
      const connections = connData || [];

      // Mappings
      const configs = [
        {
          name: "nginx",
          displayName: "Nginx",
          procNames: ["nginx"],
          verCmd: "nginx",
          verArgs: ["-v"],
          verRegex: /nginx\/(\d+\.\d+\.\d+)/i,
          defaultPorts: [80, 443]
        },
        {
          name: "apache",
          displayName: "Apache",
          procNames: ["apache2", "httpd", "apache"],
          verCmd: this.isWindows ? "httpd" : "apache2",
          verArgs: ["-v"],
          verRegex: /Apache\/(\d+\.\d+\.\d+)/i,
          defaultPorts: [80, 443]
        },
        {
          name: "caddy",
          displayName: "Caddy",
          procNames: ["caddy"],
          verCmd: "caddy",
          verArgs: ["version"],
          verRegex: /v?(\d+\.\d+\.\d+)/i,
          defaultPorts: [80, 443, 2019]
        }
      ];

      // IIS mapping (Windows only)
      if (this.isWindows) {
        configs.push({
          name: "iis",
          displayName: "IIS",
          procNames: ["w3wp", "inetinfo"],
          verCmd: "powershell",
          verArgs: ["-Command", "(Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\InetStp' -ErrorAction SilentlyContinue).VersionString"],
          verRegex: /Version\s+(\d+\.\d+)/i,
          defaultPorts: [80, 443]
        });
      }

      const results = [];

      for (const conf of configs) {
        // Find running processes for this server
        const matchedProcs = processes.filter(p =>
          p.name && conf.procNames.some(name => p.name.toLowerCase().includes(name))
        );

        let status = "not_installed";
        let version = "—";
        let pids = [];
        let cpu = 0;
        let memory = 0;
        let ports = new Set();

        if (matchedProcs.length > 0) {
          status = "running";
          pids = matchedProcs.map(p => p.pid);
          cpu = matchedProcs.reduce((sum, p) => sum + (p.cpu_percent || p.cpu || 0), 0);
          memory = matchedProcs.reduce((sum, p) => sum + (p.memRss || p.mem || 0), 0) / 1024 / 1024;
          if (memory < 0.1) {
            // Fallback if memRss is already in MB or KB
            memory = matchedProcs.reduce((sum, p) => sum + (p.memRss || p.mem || 0), 0);
          }

          // Find ports
          connections.forEach(conn => {
            const isMatch = (conn.pid && pids.includes(conn.pid)) ||
                            (conn.process && conf.procNames.some(name => conn.process.toLowerCase().includes(name)));
            if (isMatch && (conn.state === "LISTEN" || conn.state === "" || !conn.peerPort)) {
              if (conn.localPort) {
                ports.add(parseInt(conn.localPort));
              }
            }
          });

          // Fetch version on-demand
          version = await this._getCmdVersion(conf.verCmd, conf.verArgs, conf.verRegex);
        } else {
          // Check if installed but stopped by running the command check
          const cmdVersion = await this._getCmdVersion(conf.verCmd, conf.verArgs, conf.verRegex);
          if (cmdVersion !== "unknown") {
            status = "stopped";
            version = cmdVersion;
          }
        }

        // If status is running but no ports matched, default to defaultPorts
        if (status === "running" && ports.size === 0) {
          conf.defaultPorts.forEach(p => ports.add(p));
        }

        const domains = await this._getWebserverDomains(conf.name, matchedProcs);

        results.push({
          name: conf.name,
          displayName: conf.displayName,
          status,
          version,
          ports: Array.from(ports),
          pids,
          cpu: parseFloat(cpu.toFixed(2)),
          memory: parseFloat(memory.toFixed(2)),
          domains
        });
      }

      return results;
    } catch (err) {
      console.error("[ERROR] getWebservers:", err.message);
      return [];
    }
  }

  async executeWebserverAction(name, action) {
    if (!["start", "stop", "restart"].includes(action)) {
      throw new Error(`Invalid service action: ${action}`);
    }

    const commandMap = {
      start: "Start",
      stop: "Stop",
      restart: "Restart"
    };

    const psAction = commandMap[action];

    if (this.isWindows) {
      let serviceName = "";
      if (name === "iis") {
        serviceName = "W3SVC";
      } else if (name === "nginx") {
        serviceName = "nginx";
      } else if (name === "apache") {
        serviceName = "Apache2.4";
      } else if (name === "caddy") {
        serviceName = "caddy";
      }

      if (!serviceName) {
        throw new Error(`Unsupported webserver: ${name}`);
      }

      try {
        const { stdout, stderr } = await spawnAsync("powershell", [
          "-Command",
          `${psAction}-Service -Name ${serviceName} -Force`
        ], { timeout: 15000 });
        return (stdout || "") + (stderr || "");
      } catch (err) {
        if (name === "apache") {
          try {
            const { stdout, stderr } = await spawnAsync("powershell", [
              "-Command",
              `${psAction}-Service -Name httpd -Force`
            ], { timeout: 15000 });
            return (stdout || "") + (stderr || "");
          } catch (e) {
            throw new Error(`Failed to ${action} Apache service (tried Apache2.4 and httpd): ${err.message}`);
          }
        }
        throw new Error(`Failed to ${action} ${serviceName} service: ${err.message}`);
      }
    } else {
      let serviceName = name;
      if (name === "apache") {
        try {
          await spawnAsync("systemctl", ["status", "apache2"], { timeout: 2000 });
          serviceName = "apache2";
        } catch {
          serviceName = "httpd";
        }
      }

      try {
        const { stdout, stderr } = await spawnAsync("systemctl", [action, serviceName], { timeout: 15000 });
        return (stdout || "") + (stderr || "");
      } catch (err) {
        try {
          const { stdout, stderr } = await spawnAsync("sudo", ["systemctl", action, serviceName], { timeout: 15000 });
          return (stdout || "") + (stderr || "");
        } catch (sudoErr) {
          throw new Error(`Failed to ${action} ${serviceName} service: ${err.message}`);
        }
      }
    }
  }

  async fetchSecurityLogs(limit = 50) {
    try {
      if (this.isWindows) {
        const psScript = `
          $events = @()
          $secEvents = Get-WinEvent -FilterHashtable @{LogName='Security'} -MaxEvents ${limit} -ErrorAction SilentlyContinue
          if ($secEvents) { $events += $secEvents }
          $tsEvents = Get-WinEvent -FilterHashtable @{LogName='Microsoft-Windows-TerminalServices-LocalSessionManager/Operational'} -MaxEvents ${limit} -ErrorAction SilentlyContinue
          if ($tsEvents) { $events += $tsEvents }
          
          if ($events.Count -eq 0) {
            "[]"
          } else {
            $sorted = $events | Sort-Object TimeCreated -Descending | Select-Object -First ${limit}
            $sorted | Select-Object @{N='time_created';E={$_.TimeCreated.ToString('yyyy-MM-dd HH:mm:ss')}}, @{N='id';E={$_.Id}}, @{N='level_display_name';E={$_.LevelDisplayName}}, @{N='message';E={$_.Message}} | ConvertTo-Json
          }
        `;
        const result = await this.executeCommand([
          "powershell",
          "-Command",
          psScript,
        ]);
        if (result) {
          try {
            let logs = JSON.parse(result);
            if (logs && !Array.isArray(logs)) {
              logs = [logs];
            }
            return logs || [];
          } catch (e) {
            console.error("Failed to parse Windows Security logs JSON:", e);
            return [];
          }
        }
      } else {
        const result = await this.executeCommand([
          "journalctl",
          "SYSLOG_FACILITY=4",
          "SYSLOG_FACILITY=10",
          "-n",
          String(limit),
          "--no-pager",
          "-o",
          "json",
        ]);
        if (result) {
          return result
            .trim()
            .split("\n")
            .map((line) => {
              try {
                const log = JSON.parse(line);
                return {
                  time_created: new Date(
                    parseInt(log.__REALTIME_TIMESTAMP) / 1000,
                  ).toISOString(),
                  id: log.SYSLOG_IDENTIFIER || "auth",
                  level_display_name: log.PRIORITY === "3" ? "Error" : (log.PRIORITY === "4" ? "Warning" : "Info"),
                  message: log.MESSAGE,
                };
              } catch {
                return null;
              }
            })
            .filter(Boolean);
        } else {
          const logFiles = ["/var/log/auth.log", "/var/log/secure"];
          for (const file of logFiles) {
            if (fs.existsSync(file)) {
              try {
                const content = fs.readFileSync(file, "utf8");
                const lines = content.split("\n").map(l => l.trim()).filter(Boolean);
                const lastLines = lines.slice(-limit);
                const logs = [];
                for (const line of lastLines) {
                  logs.push({
                    time_created: new Date().toISOString(),
                    id: "auth",
                    level_display_name: "Info",
                    message: line,
                  });
                }
                return logs;
              } catch (e) {
                // ignore
              }
            }
          }
        }
      }
    } catch (error) {
      console.error("Security logs collection failed:", error.message);
    }
    return [];
  }

  async fetchCommandHistory(limit = 50) {
    try {
      if (this.isWindows) {
        const psScript = `
          $history = @()
          $users = Get-ChildItem C:\\Users -Directory -ErrorAction SilentlyContinue
          foreach ($u in $users) {
              $path = Join-Path $u.FullName "AppData\\Roaming\\Microsoft\\Windows\\PowerShell\\PSReadLine\\ConsoleHost_history.txt"
              if (Test-Path $path) {
                  $lines = Get-Content $path -Tail ${limit} -ErrorAction SilentlyContinue
                  foreach ($line in $lines) {
                      if ($line.trim()) {
                          $history += [PSCustomObject]@{
                              user = $u.Name
                              command = $line.trim()
                          }
                      }
                  }
              }
          }
          if ($history.Count -eq 0) { "[]" } else { $history | ConvertTo-Json }
        `;
        const result = await this.executeCommand(["powershell", "-Command", psScript]);
        if (result) {
          try {
            let historyList = JSON.parse(result);
            if (historyList && !Array.isArray(historyList)) {
              historyList = [historyList];
            }
            return historyList || [];
          } catch (e) {
            console.error("Failed to parse Windows command history JSON:", e);
            return [];
          }
        }
      } else {
        const history = [];
        const users = ["root"];
        try {
          const dirs = fs.readdirSync("/home");
          users.push(...dirs);
        } catch (e) {
          // ignore
        }

        for (const user of users) {
          const homeDir = user === "root" ? "/root" : `/home/${user}`;
          const historyFiles = [".bash_history", ".zsh_history"];
          for (const file of historyFiles) {
            const filePath = path.join(homeDir, file);
            if (fs.existsSync(filePath)) {
              try {
                const content = fs.readFileSync(filePath, "utf8");
                const lines = content.split("\n").map(l => l.trim()).filter(Boolean);
                const lastLines = lines.slice(-limit);
                for (const line of lastLines) {
                  history.push({
                    user,
                    command: line
                  });
                }
              } catch (e) {
                // ignore
              }
            }
          }
        }
        return history;
      }
    } catch (error) {
      console.error("Command history collection failed:", error.message);
    }
    return [];
  }
}

