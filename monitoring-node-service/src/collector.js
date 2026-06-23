import { Worker } from "worker_threads";
import { fileURLToPath } from "url";
import path from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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
    this._dbMonitorEnabled = true;

    // Dynamically resolve worker path (handles both src/ and dist/ environments)
    const workerPath = path.resolve(__dirname, "worker.js");
    this.worker = new Worker(workerPath);

    this.pendingRequests = new Map();
    this.requestCounter = 0;

    this.worker.on("message", (msg) => {
      if (msg.type === "stateUpdated") {
        this.state = msg.state;
      } else if (msg.requestId !== undefined) {
        const promise = this.pendingRequests.get(msg.requestId);
        if (promise) {
          this.pendingRequests.delete(msg.requestId);
          if (msg.success) {
            promise.resolve(msg.result);
          } else {
            const err = new Error(msg.error.message);
            err.stack = msg.error.stack;
            promise.reject(err);
          }
        }
      }
    });

    this.worker.on("error", (err) => {
      console.error("[Collector Client] Worker thread error:", err);
    });

    this.worker.on("exit", (code) => {
      if (code !== 0) {
        console.error(`[Collector Client] Worker thread stopped with exit code ${code}`);
      }
    });
  }

  set dbMonitorEnabled(value) {
    this._dbMonitorEnabled = value;
    this.worker.postMessage({ type: "setDbMonitorEnabled", value });
  }

  get dbMonitorEnabled() {
    return this._dbMonitorEnabled;
  }

  _callWorker(method, args = []) {
    return new Promise((resolve, reject) => {
      const requestId = ++this.requestCounter;
      this.pendingRequests.set(requestId, { resolve, reject });
      this.worker.postMessage({ requestId, type: "call", method, args });
    });
  }

  async startPolling() {
    return this._callWorker("startPolling");
  }

  async getSystemInfo() {
    return this._callWorker("getSystemInfo");
  }

  async getCpuMetrics() {
    return this._callWorker("getCpuMetrics");
  }

  async getMemoryMetrics() {
    return this._callWorker("getMemoryMetrics");
  }

  async getDiskMetrics() {
    return this._callWorker("getDiskMetrics");
  }

  async getNetworkMetrics() {
    return this._callWorker("getNetworkMetrics");
  }

  async getNetworkConnections() {
    return this._callWorker("getNetworkConnections");
  }

  async getProcesses() {
    return this._callWorker("getProcesses");
  }

  async fetchActiveUsers() {
    return this._callWorker("fetchActiveUsers");
  }

  async getDatabaseMetrics(config) {
    return this._callWorker("getDatabaseMetrics", [config]);
  }

  async fetchPaginatedLogs(page, limit, search) {
    return this._callWorker("fetchPaginatedLogs", [page, limit, search]);
  }

  async executeCommand(command) {
    return this._callWorker("executeCommand", [command]);
  }

  async getDockerContainers() {
    return this._callWorker("getDockerContainers");
  }

  async executeDockerAction(id, action) {
    return this._callWorker("executeDockerAction", [id, action]);
  }

  async getDockerLogs(id, tail) {
    return this._callWorker("getDockerLogs", [id, tail]);
  }

  async getWebservers() {
    return this._callWorker("getWebservers");
  }

  async executeWebserverAction(name, action) {
    return this._callWorker("executeWebserverAction", [name, action]);
  }

  async fetchSecurityLogs(limit) {
    return this._callWorker("fetchSecurityLogs", [limit]);
  }

  async fetchCommandHistory(limit) {
    return this._callWorker("fetchCommandHistory", [limit]);
  }

  updateDbConfig(config) {
    this.worker.postMessage({ type: "updateDbConfig", config });
  }
}
