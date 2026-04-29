import fs from "fs";
import express from "express";
import dotenv from "dotenv";
import { SystemCollector } from "./collector.js";
import multer from "multer";
import { handleUpdate } from "./updater.js";

dotenv.config({ override: true });

// Clean up any leftover temp files from a previous update cycle
const tempDir = "temp/";
if (fs.existsSync(tempDir)) {
  for (const file of fs.readdirSync(tempDir)) {
    try {
      fs.unlinkSync(`${tempDir}${file}`);
    } catch {
      // ignore
    }
  }
}

const app = express();
const port = process.env.PORT || 3001;
const collector = new SystemCollector();
const upload = multer({ dest: "temp/" }); // Multer configuration for file uploads
app.use(express.json());

// Basic Auth & Logging Middleware
const AUTH_TOKEN = process.env.AUTH_TOKEN || "secure-token";
app.use((req, res, next) => {
  const start = Date.now();

  /* 
  res.on("finish", () => {
    const duration = Date.now() - start;
    if (res.statusCode < 400) {
      console.log(
        `[${new Date().toISOString()}] ${req.method} ${req.originalUrl} - ${res.statusCode} (${duration}ms)`,
      );
    }
  });
  */

  // Enforce x-auth-token header
  const token = req.headers["x-auth-token"];

  if (!token || token !== AUTH_TOKEN) {
    /*
    console.warn(
      `[${new Date().toISOString()}] ${req.method} ${req.originalUrl} - 401 Unauthorized (Invalid Token)`,
    );
    */
    return res
      .status(401)
      .json({ error: "Unauthorized: Invalid or missing token" });
  }

  next();
});

app.get("/health", (req, res) => {
  res.json({ status: "OK", timestamp: new Date().toISOString() });
});

app.get("/system", async (req, res) => {
  try {
    const data = await collector.getSystemInfo();
    res.json(data);
  } catch (error) {
    console.error("System info error:", error);
    res.status(500).json({ error: "Failed to collect system info" });
  }
});

app.get("/cpu", async (req, res) => {
  try {
    const data = await collector.getCpuMetrics();
    res.json(data);
  } catch (error) {
    console.error("CPU metrics error:", error);
    res.status(500).json({ error: "Failed to collect CPU metrics" });
  }
});

app.get("/memory", async (req, res) => {
  try {
    const data = await collector.getMemoryMetrics();
    res.json(data);
  } catch (error) {
    console.error("Memory metrics error:", error);
    res.status(500).json({ error: "Failed to collect memory metrics" });
  }
});

app.get("/disk", async (req, res) => {
  try {
    const data = await collector.getDiskMetrics();
    res.json(data);
  } catch (error) {
    console.error("Disk metrics error:", error);
    res.status(500).json({ error: "Failed to collect disk metrics" });
  }
});

app.get("/network", async (req, res) => {
  try {
    const data = await collector.getNetworkMetrics();
    res.json(data);
  } catch (error) {
    console.error("Network metrics error:", error);
    res.status(500).json({ error: "Failed to collect network metrics" });
  }
});

app.get("/connections", async (req, res) => {
  try {
    const data = await collector.getNetworkConnections();
    res.json(data);
  } catch (error) {
    console.error("Connections error:", error);
    res.status(500).json({ error: "Failed to collect connections" });
  }
});

app.get("/processes", async (req, res) => {
  try {
    const data = await collector.getProcesses();
    res.json(data);
  } catch (error) {
    console.error("Processes error:", error);
    res.status(500).json({ error: "Failed to collect processes" });
  }
});

app.get("/users", async (req, res) => {
  try {
    const data = await collector.fetchActiveUsers();
    res.json(data);
  } catch (error) {
    console.error("Users error:", error);
    res.status(500).json({ error: "Failed to collect active users" });
  }
});

app.get("/database", async (req, res) => {
  try {
    if (req.query.db_monitor !== undefined) {
      collector.dbMonitorEnabled = req.query.db_monitor === "true";
    }

    if (req.query.db_username || req.query.db_password || req.query.db_port) {
      /*
      console.log(`[${new Date().toISOString()}] Updating DB config from request params:`, {
        host: req.query.db_host,
        user: req.query.db_username,
        port: req.query.db_port
      });
      */
      collector.updateDbConfig({
        username: req.query.db_username,
        password: req.query.db_password,
        port: req.query.db_port,
        host: req.query.db_host,
        type: req.query.db_type,
      });
    }

    // console.log(`[${new Date().toISOString()}] GET /database - Collecting database metrics...`);
    const data = await collector.getDatabaseMetrics(collector.dbConfig);
    // console.log(`[${new Date().toISOString()}] GET /database - Success: ${data?.length || 0} metrics found`);
    res.json(data);
  } catch (error) {
    console.error("Database error:", error);
    res.status(500).json({ error: "Failed to collect database metrics" });
  }
});

app.get("/logs", async (req, res) => {
  try {
    const data = await collector.getSystemLogs();
    res.json(data);
  } catch (error) {
    console.error("Logs error:", error);
    res.status(500).json({ error: "Failed to collect system logs" });
  }
});

app.post("/execute", async (req, res) => {
  try {
    const { command } = req.body;
    if (!command) {
      return res.status(400).json({ error: "Command is required" });
    }

    // Security check - don't allow dangerous commands
    const dangerousCommands = [
      "rm",
      "sudo",
      "chmod",
      "chown",
      "dd",
      "mkfs",
      "format",
    ];
    const commandLower = command.toLowerCase();
    if (dangerousCommands.some((cmd) => commandLower.includes(cmd))) {
      return res
        .status(403)
        .json({ error: "Command contains forbidden operations" });
    }

    const result = await collector.executeCommand(command);
    res.json({ result });
  } catch (error) {
    console.error("Command execution error:", error);
    res.status(500).json({ error: error.message });
  }
});

app.get("/docker/containers", async (req, res) => {
  try {
    const data = await collector.getDockerContainers();
    res.json(data);
  } catch (error) {
    console.error("Docker metrics error:", error);
    res.status(500).json({ error: "Failed to collect docker containers" });
  }
});

app.post("/docker/containers/:id/:action", async (req, res) => {
  try {
    const { id, action } = req.params;
    if (!["start", "stop", "restart"].includes(action)) {
      return res.status(400).json({ error: "Invalid action" });
    }
    const result = await collector.executeDockerAction(id, action);
    res.json({ success: true, result });
  } catch (error) {
    console.error(`Docker action ${req.params.action} error:`, error);
    res.status(500).json({ error: error.message });
  }
});

app.get("/docker/containers/:id/logs", async (req, res) => {
  try {
    const { id } = req.params;
    const { tail } = req.query;
    const logs = await collector.getDockerLogs(id, tail);
    res.send(logs);
  } catch (error) {
    console.error(`Docker logs error for ${req.params.id}:`, error);
    res.status(500).json({ error: error.message });
  }
});

// Aggregate endpoint for full snapshot
app.get("/all", async (req, res) => {
  try {
    if (req.query.db_monitor !== undefined) {
      collector.dbMonitorEnabled = req.query.db_monitor === "true";
    }

    if (req.query.db_username || req.query.db_password || req.query.db_port) {
      collector.updateDbConfig({
        username: req.query.db_username,
        password: req.query.db_password,
        port: req.query.db_port,
        host: req.query.db_host,
        type: req.query.db_type,
      });
    }
    // console.log(`[${new Date().toISOString()}] GET /all - Collecting all metrics snapshot...`);
    const database = await collector.getDatabaseMetrics(collector.dbConfig);
    res.json({
      timestamp: new Date().toISOString(),
      ...collector.state,
      database,
    });
    // console.log(`[${new Date().toISOString()}] GET /all - Success`);
  } catch (error) {
    console.error("All metrics error:", error);
    res.status(500).json({ error: "Failed to collect all metrics" });
  }
});

// Update endpoint for receiving ZIP updates
app.post("/update", upload.single("update"), handleUpdate);

// Add 404 handler for undefined routes
app.use((req, res) => {
  res.status(404).json({ error: "Endpoint not found" });
});

// Add error handling middleware
app.use((err, req, res, next) => {
  console.error("Unhandled error:", err);
  res.status(500).json({ error: "Internal server error" });
});

collector.startPolling().then(() => {
  app.listen(port, "0.0.0.0", () => {
    // console.log(`Monitoring service running on http://0.0.0.0:${port}`);
  });
});
