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
          sysDescr: `${os.type()} ${os.release()}`,
          sysUpTime: Math.round(os.uptime()),
          platform: os.platform(),
          arch: os.arch(),
          distro: os.type(),
          kernel: os.release(),
        };
      }
    });
  }

  // ---------------- CPU ----------------

  async getCpuMetrics() {
    return this.trace("getCpuMetrics", async () => {
      try {
        // Sample CPU times twice over a short interval to calculate real-time load
        const startUsage = os.cpus();
        await new Promise((resolve) => setTimeout(resolve, 200));
        const endUsage = os.cpus();

        let totalIdle = 0;
        let totalTick = 0;

        for (let i = 0; i < startUsage.length; i++) {
          const start = startUsage[i].times;
          const end = endUsage[i].times;

          const idle = end.idle - start.idle;
          const tick =
            Object.values(end).reduce((a, b) => a + b, 0) -
            Object.values(start).reduce((a, b) => a + b, 0);

          totalIdle += idle;
          totalTick += tick;
        }

        const currentLoad =
          totalTick === 0 ? 0 : 100 - (100 * totalIdle) / totalTick;
        const cpu0 = endUsage[0];

        let avgLoad = 0;
        if (!this.isWindows) {
          const loadAvg = os.loadavg();
          avgLoad = Number(loadAvg[0].toFixed(2));
        } else {
          avgLoad = Number((currentLoad / 100).toFixed(2));
        }

        return {
          manufacturer: "Processor",
          brand: cpu0.model,
          cores: endUsage.length,
          physicalCores: endUsage.length,
          currentLoad: Number(currentLoad.toFixed(2)),
          currentLoadUser: 0,
          currentLoadSystem: 0,
          avgLoad,
          currentSpeed: cpu0.speed,
          maxSpeed: cpu0.speed,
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

        return {
          value: Number((((total - free) / total) * 100).toFixed(2)),
          unit: "%",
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
        return [];
      }
    });
  }

  // ---------------- NETWORK ----------------

  async getNetworkMetrics() {
    return this.trace("getNetworkMetrics", async () => {
      try {
        const [ifaces, stats] = await Promise.all([
          si.networkInterfaces(),
          si.networkStats(),
        ]);

        return ifaces.map((iface) => {
          const stat = stats.find((s) => s.iface === iface.iface);

          return {
            name: iface.iface,
            status: iface.operstate === "up" ? "up" : "down",
            in_octets: stat?.rx_bytes || 0,
            out_octets: stat?.tx_bytes || 0,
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
}
