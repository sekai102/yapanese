import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const pickRound = new Function(html.match(/const uniq=[\s\S]*?\n}\n/)[0] + ';return pickRound')();
const cards = Array.from({ length: 300 }, (_, i) => ({ k: 'c' + i }));
const dueSrs = n => Object.fromEntries(cards.slice(0, n).map((c, i) => [c.k, { due: 1000 + i }]));
const keys = r => r.map(c => c.k);
const noDupes = r => assert.equal(new Set(keys(r)).size, r.length);

test('round is exactly the requested size and has no repeats when many cards are due', () => {
  const r = pickRound(cards, dueSrs(40), cards, 10, 5000);
  assert.equal(r.length, 10); noDupes(r);
});
test('new cards fill at most half the round and never repeat', () => {
  const r = pickRound(cards, dueSrs(4), cards, 20, 5000);
  assert.equal(r.length, 14); noDupes(r); // 4 due + 10 new
});
test('duplicate entries in the source list are collapsed', () => {
  const r = pickRound([...cards.slice(0, 5), ...cards.slice(0, 5)], {}, [...cards.slice(0, 5), ...cards.slice(0, 5)], 100, 5000);
  assert.equal(r.length, 5); noDupes(r);
});
test('round larger than what is available just returns each card once', () => {
  const r = pickRound(cards.slice(0, 8), {}, cards.slice(0, 8), 100, 5000);
  assert.equal(r.length, 8); noDupes(r);
});
