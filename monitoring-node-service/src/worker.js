import { parentPort } from "worker_threads";
import dotenv from "dotenv";
import { SystemCollector } from "./collector-impl.js";

// Load environment variables in the worker context
dotenv.config({ override: true });

const collector = new SystemCollector();

// Proxy state updates to the main thread
collector.state = new Proxy(collector.state, {
  set(target, prop, value) {
    target[prop] = value;
    // Send a shallow clone of the state to avoid proxy-related cross-thread issues
    parentPort.postMessage({ type: "stateUpdated", state: { ...target } });
    return true;
  },
});

parentPort.on("message", async (msg) => {
  if (msg.type === "setDbMonitorEnabled") {
    collector.dbMonitorEnabled = msg.value;
  } else if (msg.type === "updateDbConfig") {
    collector.updateDbConfig(msg.config);
  } else if (msg.type === "call") {
    const { requestId, method, args = [] } = msg;
    try {
      if (typeof collector[method] !== "function") {
        throw new Error(`Method ${method} not found on SystemCollector`);
      }
      const result = await collector[method](...args);
      parentPort.postMessage({ requestId, success: true, result });
    } catch (err) {
      parentPort.postMessage({
        requestId,
        success: false,
        error: { message: err.message, stack: err.stack },
      });
    }
  }
});
