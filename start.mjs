// Launcher: checks the Node version and adds the SQLite flag that Node 22.5-22.12 needs.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 5)) {
  console.error(`\nNihongo Dojo needs Node.js 22.5 or newer (you have ${process.versions.node}).`);
  console.error('Download the current LTS from https://nodejs.org, then run "npm start" again.\n');
  process.exit(1);
}
const flags = major === 22 && minor < 13 ? ['--experimental-sqlite'] : [];
const dir = path.dirname(fileURLToPath(import.meta.url));
const child = spawn(process.execPath, [...flags, '--no-warnings', path.join(dir, 'server.mjs')], { stdio: 'inherit', cwd: dir });
child.on('exit', code => process.exit(code ?? 0));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => child.kill(s));
