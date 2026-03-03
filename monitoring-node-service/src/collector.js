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
  }

  // ---------- Safe Timeout Wrapper ----------
  async withTimeout(promise, timeoutMs = 1500) {
    let timeout;
    const timeoutPromise = new Promise((_, reject) => {
      timeout = setTimeout(
        () => reject(new Error(`Operation timed out after ${timeoutMs}ms`)),
        timeoutMs,
      );
    });

    try {
      return await Promise.race([promise, timeoutPromise]);
    } finally {
      if (timeout) {
        clearTimeout(timeout);
      }
    }
  }

  async trace(name, fn) {
    const start = Date.now();
    try {
      const result = await fn();
      console.log(`[TRACE] ${name} finished in ${Date.now() - start}ms`);
      return result;
    } catch (error) {
      console.error(`[ERROR] ${name}:`, error.message);
      // FIX 1: Re-throw with more context instead of just logging
      throw new Error(`Failed to execute ${name}: ${error.message}`);
    }
  }

  // ---------- SYSTEM ----------
  async getSystemInfo() {
    return this.trace("getSystemInfo", async () => {
      try {
        // Cache static system info to reduce resource usage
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
          sysDescr:
            `${osInfo.distro || ""} ${osInfo.release || ""} ${osInfo.arch || ""}`.trim() ||
            `${os.type()} ${os.release()}`,
          sysUpTime: Math.round(os.uptime()),
          sysLocation: "",
          sysContact: system.manufacturer || system.model || "",
          platform: osInfo.platform || os.platform(),
          arch: osInfo.arch || os.arch(),
          distro: osInfo.distro || os.type(),
          kernel: osInfo.kernel || os.release(),
        };
      } catch (error) {
        // FIX 3: Log the fallback reason
        console.warn(
          `Falling back to OS module for system info: ${error.message}`,
        );

        return {
          sysName: os.hostname(),
          sysDescr: `${os.type()} ${os.release()} ${os.arch()}`,
          sysUpTime: Math.round(os.uptime()),
          sysLocation: "",
          sysContact: "",
          platform: os.platform(),
          arch: os.arch(),
          distro: os.type(),
          kernel: os.release(),
        };
      }
    });
  }

  // ---------- CPU ----------
  async getCpuMetrics() {
    return this.trace("getCpuMetrics", async () => {
      try {
        if (!this.staticCache.cpu) {
          this.staticCache.cpu = await this.withTimeout(si.cpu(), 5000);
        }

        const load = await this.withTimeout(si.currentLoad(), 8000);
        const cpu = this.staticCache.cpu;

        // FIX 4: Calculate average load correctly
        const loadAvg = os.loadavg();
        const avgLoad = loadAvg.length > 0 ? Number(loadAvg[0].toFixed(2)) : 0;

        return {
          manufacturer: cpu.manufacturer || "",
          brand: cpu.brand || "Unknown",
          cores: cpu.cores || os.cpus().length, // logical cores
          physicalCores: cpu.physicalCores || os.cpus().length, // fallback to logical if physical not available
          currentLoad: Number((load.currentLoad || 0).toFixed(2)),
          currentLoadUser: Number((load.currentLoadUser || 0).toFixed(2)),
          currentLoadSystem: Number((load.currentLoadSystem || 0).toFixed(2)),
          avgLoad: avgLoad,
          currentSpeed: cpu.speed || 0,
          maxSpeed: cpu.speedMax || cpu.speed || 0,
        };
      } catch (error) {
        console.warn(
          `Falling back to OS module for CPU metrics: ${error.message}`,
        );

        const cpus = os.cpus();
        const loadAvg = os.loadavg();

        // FIX 5: Calculate approximate CPU load from OS module
        let currentLoad = 0;
        if (cpus.length > 0) {
          // Calculate approximate load based on times
          const totalIdle = cpus.reduce((acc, cpu) => acc + cpu.times.idle, 0);
          const totalTick = cpus.reduce((acc, cpu) => {
            return (
              acc + Object.values(cpu.times).reduce((sum, val) => sum + val, 0)
            );
          }, 0);
          currentLoad =
            totalTick > 0
              ? Number((((totalTick - totalIdle) / totalTick) * 100).toFixed(2))
              : 0;
        }

        return {
          manufacturer: "",
          brand: cpus[0]?.model || "Unknown",
          cores: cpus.length,
          physicalCores: cpus.length, // Can't determine physical cores from OS module
          currentLoad: currentLoad,
          currentLoadUser: 0, // Can't determine from OS module
          currentLoadSystem: 0, // Can't determine from OS module
          avgLoad: loadAvg.length > 0 ? Number(loadAvg[0].toFixed(2)) : 0,
          currentSpeed: cpus[0]?.speed || 0,
          maxSpeed: cpus[0]?.speed || 0, // Can't determine max speed from OS module
        };
      }
    });
  }

  // ---------- MEMORY ----------
  async getMemoryMetrics() {
    return this.trace("getMemoryMetrics", async () => {
      try {
        // FIX 6: Use systeminformation for more accurate memory metrics
        const memData = await this.withTimeout(si.mem(), 2000);

        const total = memData.total || os.totalmem();
        const used = memData.used || os.totalmem() - os.freemem();

        return {
          value: total > 0 ? Number(((used / total) * 100).toFixed(2)) : 0,
          unit: "%",
          metadata: {
            total_kb: Math.round(total / 1024),
            used_kb: Math.round(used / 1024),
            free_kb: Math.round((total - used) / 1024),
            source: "systeminformation",
          },
        };
      } catch (error) {
        console.warn(
          `Falling back to OS module for memory metrics: ${error.message}`,
        );

        const total = os.totalmem();
        const free = os.freemem();
        const used = total - free;

        return {
          value: total > 0 ? Number(((used / total) * 100).toFixed(2)) : 0,
          unit: "%",
          metadata: {
            total_kb: Math.round(total / 1024),
            used_kb: Math.round(used / 1024),
            free_kb: Math.round(free / 1024),
            source: "node:os",
          },
        };
      }
    });
  }

  // ---------- DISK ----------
  async getDiskMetrics() {
    return this.trace("getDiskMetrics", async () => {
      try {
        const fsSize = await this.withTimeout(si.fsSize(), 3000);

        if (!Array.isArray(fsSize) || fsSize.length === 0) {
          return [];
        }

        return fsSize
          .filter((disk) => disk.size > 0) // FIX 7: Filter out disks with zero size
          .map((disk) => ({
            identifier: disk.mount || disk.fs || "unknown",
            value: Number((disk.use || 0).toFixed(2)),
            unit: "%",
            metadata: {
              total_kb: Math.round((disk.size || 0) / 1024),
              used_kb: Math.round((disk.used || 0) / 1024),
              available_kb: Math.round(
                ((disk.size || 0) - (disk.used || 0)) / 1024,
              ),
              path: disk.mount || "",
              fs: disk.fs || "",
              type: disk.type || "",
            },
          }));
      } catch (error) {
        console.error("Disk collection failed:", error.message);
        return [];
      }
    });
  }

  // ---------- NETWORK ----------
  async getNetworkMetrics() {
    return this.trace("getNetworkMetrics", async () => {
      try {
        const [ifaces, stats] = await this.withTimeout(
          Promise.all([si.networkInterfaces(), si.networkStats()]),
          8000, // Increased from 3000 to handle slow Windows responses
        );

        if (!Array.isArray(ifaces)) {
          throw new Error("Invalid network interfaces data");
        }

        return ifaces.map((iface) => {
          const stat = Array.isArray(stats)
            ? stats.find(
                (s) =>
                  s?.iface === iface?.iface ||
                  (s?.iface &&
                    iface?.iface &&
                    s.iface.toLowerCase() === iface.iface.toLowerCase()),
              )
            : null;

          return {
            name: iface.iface || "unknown",
            status: iface.operstate === "up" ? "up" : "down",
            in_octets: stat?.rx_bytes ?? 0,
            out_octets: stat?.tx_bytes ?? 0,
            ip_address: iface.ip4 || iface.ip6 || "",
            mac_address: iface.mac || "",
          };
        });
      } catch (error) {
        console.warn(
          `Falling back to OS module for network metrics: ${error.message}`,
        );

        const interfaces = os.networkInterfaces();
        return Object.entries(interfaces)
          .map(([name, info]) => {
            if (!Array.isArray(info) || info.length === 0) return null;

            const ipv4 = info.find((i) => i.family === "IPv4");
            return {
              name,
              status: "unknown", // Can't determine status from OS module
              in_octets: 0, // Can't get stats from OS module
              out_octets: 0, // Can't get stats from OS module
              ip_address: ipv4?.address || info[0]?.address || "",
              mac_address: info[0]?.mac || "",
            };
          })
          .filter((iface) => iface !== null);
      }
    });
  }

  // ---------- PROCESSES ----------
  async getProcesses() {
    return this.trace("getProcesses", async () => {
      try {
        const procs = await this.withTimeout(si.processes(), 4000);

        if (!procs || !Array.isArray(procs.list)) {
          return [];
        }

        // FIX 8: Sort by CPU usage and limit to top processes
        return procs.list
          .filter((p) => p && p.pid) // Filter out invalid processes
          .map((p) => ({
            pid: p.pid,
            name: p.name || "unknown",
            cpu_percent: Number((p.cpu || 0).toFixed(2)),
            memory: Math.round((p.memRss || 0) / 1024 / 1024), // Convert to MB
            status: p.state || "running",
            user: p.user || "",
          }))
          .sort((a, b) => b.cpu_percent - a.cpu_percent) // Sort by CPU usage descending
          .slice(0, 50); // Limit to top 50 processes to prevent large responses
      } catch (error) {
        console.error("Process collection failed:", error.message);
        return [];
      }
    });
  }

  // ---------- EXEC ----------
  async executeCommand(command) {
    return this.trace(`executeCommand:${command}`, async () => {
      // FIX 9: Add command validation and sanitization
      if (!command || typeof command !== "string") {
        throw new Error("Invalid command: command must be a non-empty string");
      }

      // Basic security check - prevent dangerous commands
      const dangerousPatterns = [
        /rm\s+-rf\s+\//,
        /format\s+[c-z]:/,
        /mkfs/,
        /dd\s+if=/,
        />\s*\/dev\/sda/,
        /chmod\s+777\s+\//,
        /sudo/,
        /su\s/,
      ];

      const commandLower = command.toLowerCase();
      for (const pattern of dangerousPatterns) {
        if (pattern.test(commandLower)) {
          throw new Error(
            "Command rejected: potentially dangerous operation detected",
          );
        }
      }

      try {
        const { stdout, stderr } = await this.withTimeout(
          execAsync(command),
          8000,
        );

        if (stderr) {
          console.warn(`Command executed with warnings: ${stderr}`);
        }

        return stdout ? stdout.trim() : "";
      } catch (error) {
        throw new Error(`Command execution failed: ${error.message}`);
      }
    });
  }
}
