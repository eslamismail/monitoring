import fs from "fs";
import { execSync } from "child_process";
import AdmZip from "adm-zip";

/**
 * POST /update
 *
 * Applies a ZIP update to the running agent:
 *   1. Extracts the ZIP over the current working directory (overwrites src/, package.json, etc.)
 *   2. Runs `npm install` to apply any dependency changes from the new package.json
 *   3. Sends a success response to the caller
 *   4. Calls process.exit(0) once the response is flushed — PM2 / systemd restarts
 *      the service automatically, loading the new code from disk
 *
 * NOTE: The .env file is never included in the ZIP so credentials are preserved across updates.
 */
export async function handleUpdate(req, res) {
  if (!req.file) {
    return res.status(400).json({ error: "No update file provided" });
  }

  const zipPath = req.file.path;
  const targetDir = process.cwd();

  try {
    console.log(`[Updater] Received update ZIP: ${zipPath}`);

    // ── 1. Extract new source files ───────────────────────────────
    const zip = new AdmZip(zipPath);
    zip.extractAllTo(targetDir, /* overwrite */ true);
    console.log("[Updater] Files extracted successfully.");

    // ── 2. Install / refresh dependencies ─────────────────────────
    // --omit=dev  : skip devDependencies in production
    // --prefer-offline : use local cache first for speed
    console.log("[Updater] Running npm install...");
    execSync("npm install --omit=dev --prefer-offline", {
      cwd: targetDir,
      stdio: "pipe", // capture output; don't flood the service log
      shell: true,   // use platform default shell (cmd.exe on Windows)
    });
    console.log("[Updater] npm install complete.");

    // ── 3. Clean up the temp ZIP ──────────────────────────────────
    fs.unlinkSync(zipPath);

    // ── 4. Respond, then restart ──────────────────────────────────
    res.json({
      message: "Update applied. Service is restarting with the new version.",
      timestamp: new Date().toISOString(),
    });

    // Exit only after the HTTP response has been fully flushed to the client.
    // PM2 (Restart=always) or systemd will bring the service back up immediately.
    res.on("finish", () => {
      console.log("[Updater] Response sent. Exiting for restart...");
      process.exit(0);
    });
  } catch (error) {
    console.error("[Updater] Update failed:", error.message);

    // Clean up the temp ZIP even on failure
    if (fs.existsSync(zipPath)) {
      try {
        fs.unlinkSync(zipPath);
      } catch {
        // ignore secondary cleanup errors
      }
    }

    res.status(500).json({
      error: "Update failed",
      details: error.message,
    });
  }
}
