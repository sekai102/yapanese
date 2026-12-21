import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-'));
const port = 4900 + Math.floor(Math.random() * 90);
const start = () => new Promise(res => {
  const p = spawn('node', ['--no-warnings', 'server.mjs'], {
    env: { ...process.env, PORT: port, DB_PATH: path.join(dir, 't.db') }, stdio: ['ignore', 'pipe', 'inherit'] });
  p.stdout.on('data', d => /listening/.test(d) && res(p));
});
const api = (p, b, m) => fetch(`http://127.0.0.1:${port}/api/${p}`,
  b || m ? { method: m || 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) } : undefined).then(r => r.json());

test('progress survives SIGKILL; export -> change -> import restores it', async () => {
  let p = await start();
  for (let i = 0; i < 5; i++) await api('review', { uuid: 'u' + i, key: 'あいうえお'[i], rating: 3, ms: 900, mode: 'read' });
  await api('review', { uuid: 'u0', key: 'あ', rating: 3, ms: 1 }); // duplicate must be ignored
  await api('settings', { key: 'goal', value: 30 }, 'PUT');
  await api('lesson', { id: 'n5-wa-desu', score: 100 });
  await api('lesson', { id: 'n5-wa-desu', score: 100 }); // no double XP
  await api('lesson', { id: 'n5-no', score: 60 }); // failed attempt is not stored
  assert.equal((await api('lesson', { id: 'nope', score: 100 })).error, 'bad lesson');
  const before = await api('state');
  assert.equal(before.xp, 100);
  assert.equal(before.lessons['n5-wa-desu'].status, 'completed');
  assert.equal(before.lessons['n5-no'], undefined);
  assert.equal(before.settings.goal, 30);
  let ex = new Promise(r => p.on('exit', r)); p.kill('SIGKILL'); await ex; // simulated power cut
  p = await start();
  assert.deepEqual(await api('state'), before);
  const exp = await api('export');
  await api('review', { uuid: 'x', key: 'か', rating: 1, ms: 1 });
  await api('import', exp);
  assert.deepEqual(await api('state'), before);
  assert.equal((await api('import', { nope: 1 })).error, 'not a Nihongo Dojo export');
  p.kill();
});
