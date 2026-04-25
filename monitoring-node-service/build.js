import * as esbuild from 'esbuild';
import JavaScriptObfuscator from 'javascript-obfuscator';
import fs from 'fs';
import path from 'path';

async function build() {
    console.log('Building and obfuscating Node Agent...');
    
    // 1. Bundle code with esbuild
    console.log('Bundling with esbuild...');
    const buildResult = await esbuild.build({
        entryPoints: ['src/index.js'],
        bundle: true,
        platform: 'node',
        target: 'node16', // Adjust targeting node version
        format: 'esm',
        outfile: 'dist/index.js',
        external: ['express', 'multer', 'systeminformation', 'dotenv', 'adm-zip'] // Exclude core node modules from bundle if necessary, or include them to obscure completely. BUT native-like dependencies normally shouldn't be bundled or they break. We'll externalize them to be safe.
    });
    
    // 2. Read the bundled output
    console.log('Reading bundled file...');
    const code = fs.readFileSync('dist/index.js', 'utf8');
    
    // 3. Obfuscate the code
    console.log('Obfuscating code...');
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
        // Because node modules and ESM imports are tricky sometimes, we disable renaming globals if needed
        renameGlobals: false
    });
    
    // 4. Write obfuscated code back
    fs.writeFileSync('dist/index.js', obfuscationResult.getObfuscatedCode(), 'utf8');
    
    console.log('Build and obfuscation completed successfully. Output is in dist/index.js');
}

build().catch((err) => {
    console.error('Build failed', err);
    process.exit(1);
});
