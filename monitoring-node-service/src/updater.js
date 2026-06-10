import fs from "fs";
import path from "path";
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
    
    // Security: Check for Zip Slip vulnerability
    const zipEntries = zip.getEntries();
    const resolvedTargetDir = path.resolve(targetDir);
    for (const entry of zipEntries) {
      if (entry.isDirectory) continue;
      const resolvedEntryPath = path.resolve(targetDir, entry.entryName);
      if (!resolvedEntryPath.startsWith(resolvedTargetDir)) {
        throw new Error(`Potential Zip Slip attack detected: ${entry.entryName}`);
      }

      // On Windows, if the file exists and is locked, rename it to .bak first
      if (process.platform === "win32" && fs.existsSync(resolvedEntryPath)) {
        try {
          const bakPath = resolvedEntryPath + ".bak";
          if (fs.existsSync(bakPath)) {
            try {
              fs.unlinkSync(bakPath);
            } catch {
              // ignore if backup is also locked
            }
          }
          fs.renameSync(resolvedEntryPath, bakPath);
        } catch (err) {
          console.warn(`[Updater] Could not rename ${entry.entryName}: ${err.message}`);
        }
      }
    }

    zip.extractAllTo(targetDir, /* overwrite */ true);
    console.log("[Updater] Files extracted successfully.");

    // ── 2. Dependencies ────────────────────────────────────────────
    // node_modules is shipped inside the ZIP (copied from the server),
    // so there is no need to run `npm install` on the agent machine.
    console.log(
      "[Updater] Dependencies included in ZIP — skipping npm install.",
    );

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
      setTimeout(() => {
        process.exit(0);
      }, 1000);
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
