/**
 * cpu-stress.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Consumes a configurable fraction of CPU (default 60%) across all available
 * logical cores so you can test the SNMP monitoring stack end-to-end.
 *
 * Usage:
 *   node cpu-stress.js              # 60% load, all cores
 *   node cpu-stress.js 80           # 80% load
 *   node cpu-stress.js 60 4         # 60% load, only 4 cores
 *   node cpu-stress.js stop         # only needed if run in background
 *
 * How it works:
 *   Each worker thread burns CPU in a tight loop for `load`% of every
 *   100 ms window, then sleeps for the remaining (100 - load)%.
 * ─────────────────────────────────────────────────────────────────────────────
 */

"use strict";

const { Worker, isMainThread, workerData } = require("worker_threads");
const os = require("os");

// ── Configuration ────────────────────────────────────────────────────────────
const TARGET_LOAD = Math.min(100, Math.max(1, parseInt(process.argv[2]) || 60));

const NUM_CORES = Math.min(
  os.cpus().length,
  parseInt(process.argv[3]) || os.cpus().length,
);

const WINDOW_MS = 100; // measurement window in milliseconds
const BURN_MS = WINDOW_MS * (TARGET_LOAD / 100);
const SLEEP_MS = WINDOW_MS - BURN_MS;

// ── Worker thread logic ──────────────────────────────────────────────────────
if (!isMainThread) {
  const { burnMs, sleepMs } = workerData;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  async function burn() {
    while (true) {
      const end = Date.now() + burnMs;
      // Tight CPU loop for `burnMs` milliseconds
      while (Date.now() < end) {
        /* intentional busy-wait */
      }
      // Sleep for the idle portion
      await sleep(sleepMs);
    }
  }

  burn();
  return;
}

// ── Main thread ──────────────────────────────────────────────────────────────
console.log("┌─────────────────────────────────────────────┐");
console.log("│          CPU Stress – Monitoring Test        │");
console.log("└─────────────────────────────────────────────┘");
console.log(`  Target CPU load : ${TARGET_LOAD}%`);
console.log(
  `  Worker threads  : ${NUM_CORES} / ${os.cpus().length} logical cores`,
);
console.log(
  `  Burn window     : ${BURN_MS.toFixed(1)} ms burn / ${SLEEP_MS.toFixed(1)} ms sleep`,
);
console.log("");
console.log("  Press  Ctrl+C  to stop\n");

const workers = [];

for (let i = 0; i < NUM_CORES; i++) {
  const w = new Worker(__filename, {
    workerData: { burnMs: BURN_MS, sleepMs: SLEEP_MS },
  });

  w.on("error", (err) => console.error(`Worker ${i} error:`, err));
  w.on("exit", (code) => {
    if (code !== 0) console.error(`Worker ${i} exited with code ${code}`);
  });

  workers.push(w);
}

console.log(
  `  ✓  ${NUM_CORES} worker(s) started – stressing at ~${TARGET_LOAD}% CPU\n`,
);

// ── Live stats reporter ──────────────────────────────────────────────────────
let prevCpuTimes = os.cpus().map((c) => ({ ...c.times }));

function getCpuUsage() {
  const cpus = os.cpus();
  let totalIdle = 0,
    totalTick = 0;

  cpus.forEach((cpu, i) => {
    const prev = prevCpuTimes[i];
    const curr = cpu.times;
    const idle = curr.idle - prev.idle;
    const tick =
      Object.values(curr).reduce((a, b) => a + b, 0) -
      Object.values(prev).reduce((a, b) => a + b, 0);
    totalIdle += idle;
    totalTick += tick;
  });

  prevCpuTimes = cpus.map((c) => ({ ...c.times }));
  return totalTick ? (1 - totalIdle / totalTick) * 100 : 0;
}

const statsInterval = setInterval(() => {
  const usage = getCpuUsage().toFixed(1).padStart(5);
  const mem = (((os.totalmem() - os.freemem()) / os.totalmem()) * 100)
    .toFixed(1)
    .padStart(5);
  const uptime = Math.floor(process.uptime());
  const h = String(Math.floor(uptime / 3600)).padStart(2, "0");
  const m = String(Math.floor((uptime % 3600) / 60)).padStart(2, "0");
  const s = String(uptime % 60).padStart(2, "0");
  process.stdout.write(
    `\r  CPU: ${usage}%  RAM: ${mem}%  Elapsed: ${h}:${m}:${s}   `,
  );
}, 2000);

// ── Graceful shutdown ────────────────────────────────────────────────────────
function shutdown(signal) {
  console.log(`\n\n  Received ${signal} – stopping workers…`);
  clearInterval(statsInterval);
  workers.forEach((w) => w.terminate());
  console.log("  Done. Bye!\n");
  process.exit(0);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
