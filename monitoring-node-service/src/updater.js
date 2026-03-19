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

    // Send success response BEFORE update starts
    res.json({
      message:
        "Update successful. Finalizing environment and installing dependencies in the background...",
      timestamp: new Date().toISOString(),
    });

    const isWindows = process.platform === "win32";

    console.log("[Updater] Finalizing environment and installing dependencies...");

    const updateCmd = isWindows
      ? "(if exist node_modules rmdir /s /q node_modules) && (if exist package-lock.json del /f /q package-lock.json) && npm install --omit=dev"
      : "rm -rf node_modules package-lock.json && npm install --omit=dev";

    const shell = isWindows ? "cmd.exe" : "sh";
    const args = isWindows ? ["/c", updateCmd] : ["-c", updateCmd];

    const child = spawn(shell, args, {
      cwd: targetDir,
      stdio: "inherit", // Pipe output directly for logging
    });

    child.on("close", (code) => {
      if (code === 0) {
        console.log(
          "[Updater] Update completed successfully. No automatic restart triggered.",
        );
      } else {
        console.error(
          `[Updater] Update process failed with code ${code}. Manual intervention may be required.`,
        );
      }
    });

    child.on("error", (err) => {
      console.error("[Updater] Failed to start update process:", err);
    });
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
