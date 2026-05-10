import os from "os";
import si from "systeminformation";
import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);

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
      for (const key in config) {
        if (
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

  async getDatabaseMetrics(config = {}) {
    if (config.type === "mssql" || config.db_type === "mssql") {
      const metrics = await this.fetchSqlServerMetrics(config);
      this.state.database_mssql = metrics;
      return metrics;
    }
    const metrics = await this.fetchDatabaseMetrics(config);
    this.state.database = metrics;
    return metrics;
  }

  async fetchSqlServerMetrics(config = {}) {
    const metrics = [];
    try {
      const { host, port, username, password } = { ...this.dbConfig, ...config };
      
      // Comprehensive query for MSSQL
      const sqlQuery = `
        SET NOCOUNT ON;
        -- 1. General Metrics
        SELECT 'connections', COUNT(dbid) FROM sys.sysprocesses;
        SELECT 'uptime_min', DATEDIFF(mi, login_time, GETDATE()) FROM sys.sysprocesses WHERE spid = 1;
        SELECT 'cpu_busy', @@CPU_BUSY;
        SELECT 'io_busy', @@IO_BUSY;
        SELECT 'questions', SUM(CAST(cntr_value AS BIGINT)) FROM sys.dm_os_performance_counters WHERE counter_name = 'Batch Requests/sec' AND object_name LIKE '%SQL Statistics%';
        SELECT 'open_tables', COUNT(*) FROM sys.dm_os_memory_cache_entries WHERE cacheobjtype = 'Compiled Plan';
        
        -- 2. Databases List
        SELECT '---databases---';
        SELECT DB_NAME(dbid), COUNT(dbid) FROM sys.sysprocesses WHERE dbid > 0 GROUP BY dbid;
        
        -- 3. Active Queries
        SELECT '---queries---';
        SELECT CAST(r.session_id AS NVARCHAR(20)) + '|' + CAST(s.login_name AS NVARCHAR(128)) + '|' + CAST(ISNULL(DB_NAME(r.database_id), 'master') AS NVARCHAR(128)) + '|' + CAST(r.status AS NVARCHAR(20)) + '|' + CAST(r.total_elapsed_time / 1000 AS NVARCHAR(20)) + '|' + REPLACE(REPLACE(CAST(t.text AS NVARCHAR(MAX)), CHAR(10), ' '), CHAR(13), ' ')
        FROM sys.dm_exec_requests r
        INNER JOIN sys.dm_exec_sessions s ON r.session_id = s.session_id
        CROSS APPLY sys.dm_exec_sql_text(r.sql_handle) t
        WHERE r.session_id <> @@SPID;

        -- 4. Slow Queries (most expensive)
        SELECT '---slow_queries---';
        SELECT TOP 20 REPLACE(REPLACE(CAST(t.text AS NVARCHAR(MAX)), CHAR(10), ' '), CHAR(13), ' ') + '|' + CAST(s.total_elapsed_time / 1000000 AS NVARCHAR(20)) + '|' + CAST(s.last_execution_time AS NVARCHAR(32)) + '|' + CAST(ISNULL(DB_NAME(st.dbid), 'master') AS NVARCHAR(128))
        FROM sys.dm_exec_query_stats s
        CROSS APPLY sys.dm_exec_sql_text(s.sql_handle) t
        CROSS APPLY sys.dm_exec_sql_text(s.sql_handle) st
        ORDER BY s.total_elapsed_time DESC;
      `.replace(/\n/g, " ").trim();

      // Auto-detect if host is a running Docker container
      const containerId = await this.executeCommand(
        `docker ps -q -f name=^${host}$`,
        {},
        { silent: true },
      )
        .then((out) => out?.trim())
        .catch(() => null);

      const isDocker = !!containerId;

      let cmd;
      if (isDocker) {
        // Find the correct sqlcmd path first to avoid complex shell syntax errors
        const findBin = `docker exec -i ${host} sh -c "command -v /opt/mssql-tools18/bin/sqlcmd || command -v /opt/mssql-tools/bin/sqlcmd || command -v sqlcmd"`;
        const binPath = await this.executeCommand(findBin, {}, { silent: true })
          .then((out) => out?.trim())
          .catch(() => "sqlcmd");

        cmd = `docker exec -i ${host} ${binPath} -S localhost -U ${username} -P "${password}" -C -W -h -1 -y 0 -Q "${sqlQuery}"`;
      } else {
        cmd = `sqlcmd -S ${host},${port || 1433} -U ${username} -P "${password}" -C -W -h -1 -y 0 -Q "${sqlQuery}"`;
      }

      const output = await this.executeCommand(cmd, {}, { silent: true });

      if (output) {
        const sections = output.split(/---(\w+)---/);
        const generalLines = sections[0].split("\n");
        
        // Parse General Metrics
        generalLines.forEach((line) => {
          const parts = line.trim().split(/\s+/);
          if (parts.length >= 2) {
            const [label, value] = parts;
            const allowed = ['connections', 'uptime_min', 'cpu_busy', 'io_busy', 'questions', 'open_tables'];
            if (allowed.includes(label)) {
              const val = parseFloat(value) || 0;
              
              // QPS calculation for 'questions'
              if (label === 'questions') {
                 if (this.lastMssqlQuestions !== undefined && this.lastMssqlUpdate) {
                    const diff = Date.now() - this.lastMssqlUpdate;
                    if (diff > 0) {
                      const qpsValue = (val - this.lastMssqlQuestions) / (diff / 1000);
                      metrics.push({
                          identifier: 'queries_per_second_avg',
                          value: Math.max(0, qpsValue),
                          unit: 'qps',
                          metadata: { db_type: 'mssql' }
                      });
                    }
                 }
                 this.lastMssqlQuestions = val;
                 this.lastMssqlUpdate = Date.now();
              }

              metrics.push({
                identifier: label,
                value: val,
                unit: label.includes("busy") ? "ticks" : label.includes("min") ? "minutes" : "count",
                metadata: { db_type: "mssql" },
              });
            }
          }
        });

        // Parse Databases
        const dbIdx = sections.indexOf('databases');
        if (dbIdx !== -1 && sections[dbIdx + 1]) {
            const dbLines = sections[dbIdx + 1].trim().split('\n').filter(l => l.trim());
            const databases = dbLines.map(line => {
                const parts = line.trim().split(/\s+/);
                if (parts.length >= 2) {
                    return { name: parts[0], connections: parseInt(parts[1]) || 0, active_queries: 0 };
                }
                return null;
            }).filter(Boolean);
            
            metrics.push({
                identifier: 'active_databases_list',
                value: databases.length,
                unit: 'databases',
                metadata: { databases, db_type: 'mssql' }
            });
        }

        // Parse Active Queries
        const queryIdx = sections.indexOf('queries');
        if (queryIdx !== -1 && sections[queryIdx + 1]) {
            const queryLines = sections[queryIdx + 1].trim().split('\n').filter(l => l.trim());
            const active_queries = queryLines.map(line => {
                const parts = line.trim().split('|');
                if (parts.length >= 6) {
                    return {
                        id: parts[0],
                        user: parts[1],
                        db: parts[2],
                        state: parts[3],
                        time: parseInt(parts[4]) || 0,
                        query: parts[5]
                    };
                }
                return null;
            }).filter(Boolean);

            metrics.push({
                identifier: 'active_queries_list',
                value: active_queries.length,
                unit: 'queries',
                metadata: { queries: active_queries, db_type: 'mssql' }
            });
            
            metrics.push({
                identifier: 'active_queries',
                value: active_queries.length,
                unit: 'queries',
                metadata: { db_type: 'mssql' }
            });
        }

        // Parse Slow Queries
        const slowIdx = sections.indexOf('slow_queries');
        if (slowIdx !== -1 && sections[slowIdx + 1]) {
            const slowLines = sections[slowIdx + 1].trim().split('\n').filter(l => l.trim());
            const slow_queries = slowLines.map(line => {
                const parts = line.trim().split('|');
                if (parts.length >= 4) {
                    return {
                        id: 'MSSQL_SLOW',
                        query: parts[0],
                        time: parseInt(parts[1]) || 0,
                        start_time: parts[2],
                        db: parts[3],
                        user: 'N/A',
                        is_historical: true
                    };
                }
                return null;
            }).filter(Boolean);

            metrics.push({
                identifier: 'slow_queries_list',
                value: slow_queries.length,
                unit: 'queries',
                metadata: { queries: slow_queries, db_type: 'mssql' }
            });
            
             metrics.push({
                identifier: 'slow_queries',
                value: slow_queries.length,
                unit: 'queries',
                metadata: { db_type: 'mssql' }
            });
        }
      }
    } catch (err) {
      console.error("[MSSQL] Collection failed:", err.message);
    }
    return metrics;
  }

  async fetchDatabaseMetrics(config = {}) {
    const metrics = [];
    try {
      const mergedConfig = { ...this.dbConfig, ...config };
      const { host, port, username, password, type } = mergedConfig;

      const dbUser = username;
      const dbPass = password;
      const dbPort = port || 3306;
      let dbHost = host || "127.0.0.1";

      // Auto-detect if dbHost is a running Docker container
      const containerId = await this.executeCommand(
        `docker ps -q -f name=^${dbHost}$`,
        {},
        { silent: true },
      )
        .then((out) => out?.trim())
        .catch(() => null);

      const isDocker = !!containerId || type === "docker";

      // If host is localhost, force 127.0.0.1 to avoid socket/named pipe issues
      if (dbHost === "localhost") dbHost = "127.0.0.1";

      const env = {};
      if (dbPass) env.MYSQL_PWD = dbPass;

      // Base authentication and connection arguments
      const commonArgs = `--connect-timeout=5 --protocol=tcp`;

      let auth = `${commonArgs}`;
      if (dbUser) auth += ` -u${dbUser}`;

      // When using Docker exec, we usually connect to localhost inside the container
      if (isDocker) {
        auth += ` -h127.0.0.1`;
        // Some docker environments prefer -p directly
        if (dbPass) auth += ` -p${dbPass}`;
      } else {
        if (dbPort) auth += ` -P${dbPort}`;
        auth += ` -h${dbHost}`;
      }

      const runCmd = async (baseCmd) => {
        let fullCmd = baseCmd;
        let finalEnv = { ...env };

        if (isDocker) {
          // Explicitly pass MYSQL_PWD to docker exec
          fullCmd = `docker exec -i -e MYSQL_PWD=${dbPass || ""} ${dbHost} ${baseCmd}`;
          finalEnv = {}; // Clear host env since we passed it via -e
        }

        return this.executeCommand(fullCmd, finalEnv, { silent: false }).catch(
          (err) => {
            console.error(`[Database] Command failed: ${fullCmd}`, err.message);
            return null;
          },
        );
      };

      console.log(
        `[Database] Mode: ${isDocker ? "Docker (exec)" : "Network (TCP)"} for ${dbHost}`,
      );

      // 1. Try to get general status via mysqladmin (fast)
      const statusOutput = await runCmd(`mysqladmin ${auth} status`);

      if (statusOutput) {
        // Example output: Uptime: 1234  Threads: 5  Questions: 678 ...
        const uptime = statusOutput.match(/Uptime:\s+(\d+)/);
        const threads = statusOutput.match(/Threads:\s+(\d+)/);
        const questions = statusOutput.match(/Questions:\s+(\d+)/);
        const slowQueries = statusOutput.match(/Slow queries:\s+(\d+)/);
        const opens = statusOutput.match(/Opens:\s+(\d+)/);
        const flushTables = statusOutput.match(/Flush tables:\s+(\d+)/);
        const openTables = statusOutput.match(/Open tables:\s+(\d+)/);
        const qps = statusOutput.match(/Queries per second avg:\s+([\d.]+)/);

        if (uptime)
          metrics.push({
            identifier: "uptime",
            value: parseInt(uptime[1]),
            unit: "seconds",
          });
        if (threads)
          metrics.push({
            identifier: "threads",
            value: parseInt(threads[1]),
            unit: "threads",
          });
        if (questions)
          metrics.push({
            identifier: "questions",
            value: parseInt(questions[1]),
            unit: "queries",
          });
        if (slowQueries)
          metrics.push({
            identifier: "slow_queries",
            value: parseInt(slowQueries[1]),
            unit: "queries",
          });
        if (opens)
          metrics.push({
            identifier: "opens",
            value: parseInt(opens[1]),
            unit: "tables",
          });
        if (flushTables)
          metrics.push({
            identifier: "flush_tables",
            value: parseInt(flushTables[1]),
            unit: "tables",
          });
        if (openTables)
          metrics.push({
            identifier: "open_tables",
            value: parseInt(openTables[1]),
            unit: "tables",
          });
        if (qps)
          metrics.push({
            identifier: "queries_per_second_avg",
            value: parseFloat(qps[1]),
            unit: "qps",
          });
      }

      // 2. Try to get replication status (crucial for this project context)
      const slaveOutput = await runCmd(
        `mysql ${auth} -e "SHOW SLAVE STATUS\\G"`,
      );

      if (slaveOutput) {
        const ioRunning = slaveOutput.match(/Slave_IO_Running:\s+(\w+)/);
        const sqlRunning = slaveOutput.match(/Slave_SQL_Running:\s+(\w+)/);
        const behind = slaveOutput.match(/Seconds_Behind_Master:\s+(\d+)/);

        if (ioRunning)
          metrics.push({
            identifier: "slave_io_running",
            value: ioRunning[1].toLowerCase() === "yes" ? 1 : 0,
            unit: "status",
            metadata: { text: ioRunning[1] },
          });
        if (sqlRunning)
          metrics.push({
            identifier: "slave_sql_running",
            value: sqlRunning[1].toLowerCase() === "yes" ? 1 : 0,
            unit: "status",
            metadata: { text: sqlRunning[1] },
          });
        if (behind)
          metrics.push({
            identifier: "seconds_behind_master",
            value: parseInt(behind[1]),
            unit: "seconds",
          });
      }

      // 3. Get active databases with connection counts and find slow queries
      const processOutput = await runCmd(
        `mysql ${auth} -e "SHOW FULL PROCESSLIST\\G"`,
      );

      if (processOutput) {
        const blocks = processOutput.split("***************************");
        const dbCounts = {};
        const activeQueries = {};
        const activeQueriesList = [];
        const slowQueriesList = [];

        blocks.forEach((block) => {
          if (!block.trim()) return;

          const idMatch = block.match(/Id:\s+(\d+)/);
          const userMatch = block.match(/User:\s+([^\n]+)/);
          const hostMatch = block.match(/Host:\s+([^\n]+)/);
          const dbMatch = block.match(/db:\s+([^\n]+)/);
          const commandMatch = block.match(/Command:\s+([^\n]+)/);
          const timeMatch = block.match(/Time:\s+(\d+)/);
          const stateMatch = block.match(/State:\s+([^\n]+)/);
          const infoMatch = block.match(/Info:\s+([\s\S]+)$/);

          if (idMatch) {
            const dbName =
              !dbMatch || dbMatch[1].trim() === "NULL"
                ? "system"
                : dbMatch[1].trim();
            const command = commandMatch ? commandMatch[1].trim() : "Sleep";
            const time = timeMatch ? parseInt(timeMatch[1]) : 0;
            const info = infoMatch ? infoMatch[1].trim() : "";
            const user = userMatch ? userMatch[1].trim() : "";
            const host = hostMatch ? hostMatch[1].trim() : "";
            const state = stateMatch ? stateMatch[1].trim() : "";

            dbCounts[dbName] = (dbCounts[dbName] || 0) + 1;
            if (
              command !== "Sleep" &&
              command !== "Connect" &&
              command !== "Binlog Dump"
            ) {
              activeQueries[dbName] = (activeQueries[dbName] || 0) + 1;

              if (info && !info.includes("SHOW FULL PROCESSLIST")) {
                const qData = {
                  id: idMatch[1],
                  user,
                  host,
                  db: dbName,
                  time,
                  state,
                  query: info,
                };
                activeQueriesList.push(qData);

                // If query takes more than 5 seconds, consider it slow for the live view
                if (time >= 5) {
                  slowQueriesList.push(qData);
                }
              }
            }
          }
        });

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
        }

        if (slowQueriesList.length > 0) {
          // Identify live queries to avoid duplicates later
        }

        // 4. Try to get historical slow queries from mysql.slow_log if available
        const historyOutput = await runCmd(
          `mysql ${auth} -e "SELECT start_time, user_host, query_time, db, CAST(sql_text AS CHAR) as query FROM mysql.slow_log ORDER BY start_time DESC LIMIT 20\\G"`,
        );

        const historicalSlowQueries = [];
        if (historyOutput) {
          const hBlocks = historyOutput.split("***************************");
          hBlocks.forEach((block) => {
            if (!block.trim()) return;
            const timeMatch = block.match(/start_time:\s+([^\n]+)/);
            const userMatch = block.match(/user_host:\s+([^\n]+)/);
            const qTimeMatch = block.match(/query_time:\s+([^\n]+)/);
            const dbMatch = block.match(/db:\s+([^\n]+)/);
            const queryMatch = block.match(/query:\s+([\s\S]+)$/);

            if (queryMatch) {
              // Convert query time like '00:00:05.123456' to seconds
              const qTimeStr = qTimeMatch ? qTimeMatch[1].trim() : "00:00:00";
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
                user: userMatch ? userMatch[1].trim() : "",
                db:
                  !dbMatch || dbMatch[1].trim() === "NULL"
                    ? "system"
                    : dbMatch[1].trim(),
                time: Math.round(seconds),
                query: queryMatch[1].trim(),
                start_time: timeMatch ? timeMatch[1].trim() : null,
                is_historical: true,
              });
            }
          });
        }

        // Merge Live and Historical (avoid duplicates by query text)
        const mergedSlowQueries = [...slowQueriesList];
        const liveQueriesText = new Set(slowQueriesList.map((q) => q.query));

        historicalSlowQueries.forEach((hq) => {
          // If a query is already in live list, we don't add it as historical
          // (it's better to show it as "Live")
          if (!liveQueriesText.has(hq.query)) {
            mergedSlowQueries.push(hq);
          }
        });

        if (mergedSlowQueries.length > 0) {
          metrics.push({
            identifier: "slow_queries_list",
            value: mergedSlowQueries.length,
            unit: "queries",
            metadata: { queries: mergedSlowQueries },
          });
        }

        // 5. Get list of open tables
        const openTablesOutput = await runCmd(
          `mysql ${auth} -e "SHOW OPEN TABLES WHERE In_use > 0 OR Name_locked > 0\\G"`,
        );

        const openTablesList = [];
        if (openTablesOutput) {
          const otBlocks = openTablesOutput.split("***************************");
          otBlocks.forEach((block) => {
            if (!block.trim()) return;
            const dbMatch = block.match(/Database:\s+([^\n]+)/);
            const tableMatch = block.match(/Table:\s+([^\n]+)/);
            const inUseMatch = block.match(/In_use:\s+(\d+)/);
            const lockedMatch = block.match(/Name_locked:\s+(\d+)/);

            if (tableMatch) {
              openTablesList.push({
                db: dbMatch ? dbMatch[1].trim() : "",
                table: tableMatch[1].trim(),
                in_use: inUseMatch ? parseInt(inUseMatch[1]) : 0,
                locked: lockedMatch ? parseInt(lockedMatch[1]) : 0,
              });
            }
          });
        }

        if (openTablesList.length > 0) {
          metrics.push({
            identifier: "open_tables_list",
            value: openTablesList.length,
            unit: "tables",
            metadata: { tables: openTablesList },
          });
        }
      }
    } catch (err) {
      // Still log but only if it's not a silenced command error
      if (err.message && !err.message.includes("Execution failed")) {
        console.error("Database metrics collection failed:", err.message);
      }
    } finally {
      // No shared promise to clear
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

  async fetchProcesses() {
    try {
      const data = await this.withTimeout(si.processes(), 5000);

      return data.list
        .map((p) => ({
          pid: p.pid,
          name: p.name,
          cpu_percent: Number((p.cpu || 0).toFixed(2)),
          memory: Math.round((p.memRss || 0) / 1024 / 1024),
          user: p.user || "",
          status: p.state || "running",
        }))
        .sort((a, b) => b.cpu_percent - a.cpu_percent);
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
          const { stdout, stderr } = await execAsync(command, {
            timeout: 10000,
            env: { ...process.env, ...env },
          });
          if (stderr && !stdout) {
            return stderr;
          }
          return stdout;
        } catch (error) {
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
        const cmd = `powershell "Get-WinEvent -FilterHashtable @{LogName='System'; Level=1,2,3} -MaxEvents ${limit} | Select-Object @{N='time_created';E={$_.TimeCreated.ToString('yyyy-MM-dd HH:mm:ss')}}, @{N='level_display_name';E={$_.LevelDisplayName}}, @{N='message';E={$_.Message}} | ConvertTo-Json"`;
        const result = await this.executeCommand(cmd);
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
        const cmd = `journalctl -p 3 -n ${limit} --no-pager -o json`;
        const result = await this.executeCommand(cmd);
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

  // ---------------- DOCKER ----------------
  async getDockerContainers() {
    try {
      // 1. Get all containers with basic info
      const { stdout: psStdout } = await execAsync(
        `docker ps -a --format "{{json .}}"`,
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
          const ids = containers.map((c) => c.id).join(" ");
          const { stdout: netStdout } = await execAsync(
            `docker inspect --format "{{.ID}} {{range .NetworkSettings.Networks}}{{.IPAddress}}/{{.IPPrefixLen}}|{{.Gateway}} {{end}}" ${ids}`,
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
        const { stdout: statsStdout } = await execAsync(
          `docker stats --no-stream --format "{{json .}}"`,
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
        const { stdout, stderr } = await execAsync(`docker ${action} ${id}`, {
          timeout: 15000,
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
        const { stdout, stderr } = await execAsync(
          `docker logs --tail ${tail} ${id}`,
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
}
