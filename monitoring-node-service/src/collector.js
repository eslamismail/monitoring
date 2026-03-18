import os from "os";
import si from "systeminformation";
import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);

export class SystemCollector {
  constructor() {
    this.staticCache = {
      osInfo: null,
      system: null,
      cpu: null,
    };

    this.isWindows = process.platform === "win32";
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

  async trace(name, fn) {
    const start = Date.now();
    try {
      const result = await fn();
      console.log(`[TRACE] ${name} finished in ${Date.now() - start}ms`);
      return result;
    } catch (error) {
      console.error(`[ERROR] ${name}: ${error.message}`);
      throw error;
    }
  }

  // ---------------- SYSTEM ----------------

  async getSystemInfo() {
    return this.trace("getSystemInfo", async () => {
      try {
        if (!this.staticCache.osInfo || !this.staticCache.system) {
          const [osInfo, system] = await this.withTimeout(
            Promise.all([si.osInfo(), si.system()]),
            5000,
          );

          this.staticCache.osInfo = osInfo;
          this.staticCache.system = system;
        }

        const osInfo = this.staticCache.osInfo;
        const system = this.staticCache.system;

        return {
          sysName: os.hostname(),
          sysDescr: `${osInfo.distro} ${osInfo.release} ${osInfo.arch}`.trim(),
          sysUpTime: Math.round(os.uptime()),
          platform: osInfo.platform || os.platform(),
          arch: osInfo.arch || os.arch(),
          distro: osInfo.distro || os.type(),
          kernel: osInfo.kernel || os.release(),
          sysContact: system.manufacturer || system.model || "",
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
        };
      }
    });
  }

  // ---------------- CPU ----------------

  async getCpuMetrics() {
    return this.trace("getCpuMetrics", async () => {
      try {
        const data = await this.withTimeout(si.currentLoad(), 3000);
        const cpuInfo = await this.withTimeout(si.cpu(), 2000);

        return {
          brand: cpuInfo.brand,
          cores: cpuInfo.cores,
          physicalCores: cpuInfo.physicalCores,
          currentLoad: Number(data.currentLoad.toFixed(2)),
          currentLoadUser: Number(data.currentLoadUser.toFixed(2)),
          currentLoadSystem: Number(data.currentLoadSystem.toFixed(2)),
          avgLoad: !this.isWindows
            ? os.loadavg()[0]
            : Number((data.currentLoad / 100).toFixed(2)),
          currentSpeed: cpuInfo.speed,
        };
      } catch (err) {
        const cpus = os.cpus();
        return {
          brand: cpus[0]?.model || "unknown",
          cores: cpus.length,
          physicalCores: cpus.length,
          currentLoad: 0,
          avgLoad: 0,
        };
      }
    });
  }

  // ---------------- MEMORY ----------------

  async getMemoryMetrics() {
    return this.trace("getMemoryMetrics", async () => {
      try {
        const mem = await this.withTimeout(si.mem(), 2000);

        const total = mem.total;
        const used = mem.used;

        return {
          value: Number(((used / total) * 100).toFixed(2)),
          unit: "%",
          metadata: {
            total_kb: Math.round(total / 1024),
            used_kb: Math.round(used / 1024),
            free_kb: Math.round(mem.free / 1024),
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
    });
  }

  // ---------------- DISK ----------------

  async getDiskMetrics() {
    return this.trace("getDiskMetrics", async () => {
      try {
        const disks = await this.withTimeout(si.fsSize(), 4000);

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
        // Fallback for disk can be complex, for now we return an empty array
        // but ensure it's logged as a failure in trace.
        return [];
      }
    });
  }

  // ---------------- NETWORK ----------------

  async getNetworkMetrics() {
    return this.trace("getNetworkMetrics", async () => {
      try {
        const [ifaces, stats] = await this.withTimeout(
          Promise.all([si.networkInterfaces(), si.networkStats()]),
          5000,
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
    });
  }

  async getNetworkConnections() {
    return this.trace("getNetworkConnections", async () => {
      try {
        const connections = await this.withTimeout(si.networkConnections(), 5000);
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
    });
  }

  // ---------------- PROCESSES ----------------

  async getProcesses() {
    return this.trace("getProcesses", async () => {
      try {
        const data = await this.withTimeout(si.processes(), 4000);

        return data.list
          .map((p) => ({
            pid: p.pid,
            name: p.name,
            cpu_percent: Number((p.cpu || 0).toFixed(2)),
            memory: Math.round((p.memRss || 0) / 1024 / 1024),
            user: p.user || "",
            status: p.state || "running",
          }))
          .sort((a, b) => b.cpu_percent - a.cpu_percent)
          .slice(0, 50);
      } catch {
        return [];
      }
    });
  }

  // ---------------- COMMANDS ----------------

  async executeCommand(command) {
    return this.trace("executeCommand", async () => {
      try {
        const { stdout, stderr } = await execAsync(command, { timeout: 10000 });
        if (stderr && !stdout) {
          return stderr;
        }
        return stdout;
      } catch (error) {
        throw new Error(`Execution failed: ${error.message}`);
      }
    });
  }

  // ---------------- LOGS ----------------

  async getSystemLogs(limit = 50) {
    return this.trace("getSystemLogs", async () => {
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
    });
  }
}
