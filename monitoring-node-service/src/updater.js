import fs from "fs";
import AdmZip from "adm-zip";

/**
 * Handles the code update via ZIP file.
 * 1. Receives a ZIP from multer.
 * 2. Extracts it to the current working directory (overwrites files).
 * 3. Returns success response.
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
    zip.extractAllTo(targetDir, true);

    console.log("[Updater] Extraction complete. Cleaning up ZIP file...");
    fs.unlinkSync(zipPath);

    // Send success response
    res.json({
      message: "Update successful. Files extracted to the current directory.",
      timestamp: new Date().toISOString(),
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
