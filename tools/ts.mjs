// run any TypeScript file: node tools/ts.mjs file.ts [args]
import { build } from 'esbuild'; import { pathToFileURL } from 'url'; import os from 'os'; import path from 'path'; import fs from 'fs';
const f = process.argv[2], out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ts-')), 'o.mjs');
await build({ entryPoints: [f], bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'error' }); await import(pathToFileURL(out));
