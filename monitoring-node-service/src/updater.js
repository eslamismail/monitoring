import fs from "fs";
import path from "path";
import { spawn } from "child_process";
import AdmZip from "adm-zip";

/**
 * Handles the code update via ZIP file.
 * 1. Receives a ZIP from multer.
 * 2. Extracts it to the current working directory (overwrites files).
 * 3. Restarts the server after a short delay.
 */
export async function handleUpdate(req, res) {
  if (!req.file) {
    console.error("[Updater] No file received in the request.");
    return res.status(400).json({ error: "No update file provided" });
  }

  const zipPath = req.file.path;
  const targetDir = process.cwd();

  try {
    console.log(`[Updater] Processing update from: ${zipPath}`);
    console.log(`[Updater] Target directory: ${targetDir}`);

    const zip = new AdmZip(zipPath);

    // Extract everything to the current directory
    // This will overwrite existing files.
    // It's recommended that the ZIP contains 'src', 'package.json', etc.
    zip.extractAllTo(targetDir, true);

    console.log("[Updater] Extraction complete. Cleaning up ZIP file...");
    fs.unlinkSync(zipPath);

    // Send success response BEFORE exiting
    res.json({
      message:
        "Update successful. Cleaning environment, reinstalling dependencies, and restarting server...",
      timestamp: new Date().toISOString(),
    });

    const isWindows = process.platform === "win32";

    if (isWindows) {
      console.log("[Updater] Restarting server in 2 seconds...");

      const restartArgs = [
        "/c",
        "timeout /t 2 /nobreak && (if exist node_modules rmdir /s /q node_modules) && (if exist package-lock.json del /f /q package-lock.json) && npm install --omit=dev && npm start",
      ];

      // Spawn a detached process to handle the restart
      const child = spawn("cmd.exe", restartArgs, {
        detached: true,
        stdio: "ignore", // Important for Windows to let the current process exit
        cwd: targetDir,
      });

      child.unref(); // Allow the parent process to exit independently

      // Exit current process after a short delay to allow response to be sent
      setTimeout(() => {
        console.log("[Updater] Exiting current process for restart.");
        process.exit(0);
      }, 1000);
    } else {
      console.log("[Updater] Starting sequential update for Linux...");

      const updateCmd =
        "sleep 1 && rm -rf node_modules package-lock.json && npm install --omit=dev";

      const child = spawn("sh", ["-c", updateCmd], { cwd: targetDir });

      child.stdout.on("data", (data) => console.log(`[Updater] ${data}`));
      child.stderr.on("data", (data) => console.error(`[Updater] ${data}`));

      child.on("close", (code) => {
        console.log(`[Updater] Update process exited with code ${code}`);
        console.log("[Updater] Exiting current process for systemd restart.");
        process.exit(0);
      });

      child.on("error", (err) => {
        console.error("[Updater] Failed to start update process:", err);
        process.exit(1);
      });
    }
  } catch (error) {
    console.error("[Updater] Error during update process:", error);

    // Cleanup on error
    if (fs.existsSync(zipPath)) {
      try {
        fs.unlinkSync(zipPath);
      } catch (unlinkError) {
        console.error("[Updater] Failed to cleanup ZIP file:", unlinkError);
      }
    }

    res.status(500).json({
      error: "Update failed",
      details: error.message,
    });
  }
}
