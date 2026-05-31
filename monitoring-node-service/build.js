import * as esbuild from "esbuild";
import JavaScriptObfuscator from "javascript-obfuscator";
import fs from "fs";
import path from "path";

async function build() {
  console.log("Building and obfuscating Node Agent...");

  // 1. Bundle code with esbuild
  console.log("Bundling with esbuild...");
  await esbuild.build({
    entryPoints: ["src/index.js", "src/worker.js"],
    bundle: true,
    platform: "node",
    target: "node16", // Adjust targeting node version
    format: "esm",
    outdir: "dist",
    banner: {
      js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);",
    },
  });

  // 2. Read and obfuscate both bundled files
  const filesToObfuscate = ["dist/index.js", "dist/worker.js"];

  for (const file of filesToObfuscate) {
    console.log(`Reading and obfuscating ${file}...`);
    const code = fs.readFileSync(file, "utf8");

    const obfuscationResult = JavaScriptObfuscator.obfuscate(code, {
      compact: true,
      controlFlowFlattening: true,
      controlFlowFlatteningThreshold: 1,
      numbersToExpressions: true,
      simplify: true,
      stringArrayShuffle: true,
      splitStrings: true,
      splitStringsChunkLength: 5,
      stringArrayThreshold: 1,
      // Disable renaming globals for module compatibility
      renameGlobals: false,
    });

    fs.writeFileSync(
      file,
      obfuscationResult.getObfuscatedCode(),
      "utf8",
    );
  }

  console.log(
    "Build and obfuscation completed successfully. Output files are in dist/",
  );
}

build().catch((err) => {
  console.error("Build failed", err);
  process.exit(1);
});
