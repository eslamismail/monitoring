/**
 * stress.js (formerly cpu-stress.js)
 * ─────────────────────────────────────────────────────────────────────────────
 * Stress test tool for CPU and RAM to test monitoring stacks.
 *
 * Usage:
 *   node cpu-stress.js --cpu 80 --ram 1024 --duration 60
 *
 * Arguments:
 *   --cpu <percent>    Target CPU load across selected cores (default: 0)
 *   --cores <n>        Number of cores to stress (default: all)
 *   --ram <mb>         Target RAM usage in MB (default: 0)
 *   --duration <sec>   Auto-stop after N seconds (default: infinite)
 * ─────────────────────────────────────────────────────────────────────────────
 */

"use strict";

const { Worker, isMainThread, workerData } = require("worker_threads");
const os = require("os");

// ── Argument Parsing ─────────────────────────────────────────────────────────
function parseArgs() {
  const args = {};
  for (let i = 2; i < process.argv.length; i++) {
    const arg = process.argv[i];
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const val = process.argv[i + 1];
      if (val && !val.startsWith("--")) {
        args[key] = val;
        i++;
      } else {
        args[key] = true;
      }
    }
  }
  return args;
}

const ARGS = parseArgs();

const TARGET_CPU = Math.min(100, Math.max(0, parseInt(ARGS.cpu) || 90));
const TARGET_RAM_MB = Math.max(0, parseInt(ARGS.ram) || 1024 * 10);
const DURATION = parseInt(ARGS.duration) || 30;
const NUM_CORES = Math.min(
  os.cpus().length,
  parseInt(ARGS.cores) || os.cpus().length,
);

const WINDOW_MS = 100;
const BURN_MS = WINDOW_MS * (TARGET_CPU / 100);
const SLEEP_MS = WINDOW_MS - BURN_MS;

// ── Worker Thread (CPU Stress) ───────────────────────────────────────────────
if (!isMainThread) {
  const { burnMs, sleepMs } = workerData;
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  async function burn() {
    while (true) {
      const end = Date.now() + burnMs;
      while (Date.now() < end) {
        // Intensive CPU activity
        Math.sqrt(Math.random() * Math.random());
      }
      if (sleepMs > 0) {
        await sleep(sleepMs);
      } else {
        // If 100% load, yield slightly to keep process responsive
        await new Promise((resolve) => setImmediate(resolve));
      }
    }
  }

  burn();
  return;
}

// ── Main Thread ──────────────────────────────────────────────────────────────
console.log("┌─────────────────────────────────────────────┐");
console.log("│         Stress Test – Monitoring tool       │");
console.log("└─────────────────────────────────────────────┘");
console.log(`  Target CPU load : ${TARGET_CPU}% on ${NUM_CORES} cores`);
console.log(
  `  Target RAM      : ${TARGET_RAM_MB > 0 ? TARGET_RAM_MB + " MB" : "None"}`,
);
console.log(
  `  Duration        : ${DURATION > 0 ? DURATION + "s" : "Infinite"}`,
);
console.log("");
console.log("  Press Ctrl+C to stop manually\n");

// ── CPU Workers ──────────────────────────────────────────────────────────────
const workers = [];
if (TARGET_CPU > 0) {
  for (let i = 0; i < NUM_CORES; i++) {
    const w = new Worker(__filename, {
      workerData: { burnMs: BURN_MS, sleepMs: SLEEP_MS },
    });
    w.on("error", (err) => console.error(`Worker ${i} error:`, err));
    workers.push(w);
  }
}

// ── RAM Stress ───────────────────────────────────────────────────────────────
let ramAllocation = [];
if (TARGET_RAM_MB > 0) {
  console.log(`  Stressing RAM: Allocating ~${TARGET_RAM_MB} MB...`);
  const CHUNK_SIZE = 10 * 1024 * 1024; // 10MB chunks
  const numChunks = Math.floor((TARGET_RAM_MB * 1024 * 1024) / CHUNK_SIZE);

  try {
    for (let i = 0; i < numChunks; i++) {
      const buf = Buffer.alloc(CHUNK_SIZE);
      // Fill with some data to ensure physical allocation
      for (let j = 0; j < CHUNK_SIZE; j += 4096) {
        buf[j] = Math.floor(Math.random() * 256);
      }
      ramAllocation.push(buf);
    }
    console.log(`  ✓ Allocated ${ramAllocation.length * 10} MB RAM\n`);
  } catch (e) {
    console.error(`  Error allocating RAM: ${e.message}`);
  }
}

// ── Live Stats ───────────────────────────────────────────────────────────────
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
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMemPerc = (((totalMem - freeMem) / totalMem) * 100)
    .toFixed(1)
    .padStart(5);
  const usedMemMB = ((totalMem - freeMem) / 1024 / 1024 / 1024).toFixed(1);
  const totalMemGB = (totalMem / 1024 / 1024 / 1024).toFixed(1);

  const uptime = Math.floor(process.uptime());
  const h = String(Math.floor(uptime / 3600)).padStart(2, "0");
  const m = String(Math.floor((uptime % 3600) / 60)).padStart(2, "0");
  const s = String(uptime % 60).padStart(2, "0");

  process.stdout.write(
    `\r  CPU: ${usage}% | RAM: ${usedMemPerc}% (${usedMemMB}/${totalMemGB} GB) | Time: ${h}:${m}:${s}   `,
  );

  if (DURATION > 0 && uptime >= DURATION) {
    console.log("\n\n  Duration reached. Stopping...");
    shutdown("TIMER");
  }
}, 1000);

// ── Shutdown ─────────────────────────────────────────────────────────────────
function shutdown(signal) {
  console.log(`\n  Received ${signal} – cleaning up…`);
  clearInterval(statsInterval);
  workers.forEach((w) => w.terminate());
  ramAllocation = []; // Release references
  if (global.gc) global.gc();
  console.log("  Done. Bye!\n");
  process.exit(0);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
