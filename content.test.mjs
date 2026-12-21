import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { validateVocab, validateGrammar } from '../content-validate.mjs';

test('every content/vocab file passes the schema', () => {
  const dir = new URL('../content/vocab/', import.meta.url);
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.json'));
  assert.ok(files.length > 0);
  for (const f of files) assert.deepEqual(validateVocab(JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8'))), [], f);
});
test('validator rejects bad content', () => {
  const bad = { level: 'N9', title: 't', words: [{ k: 'ねこ', ro: 'neko', r: 'cat', theme: 'a' }, { k: 'ねこ', ro: 'neko', r: 'cat', theme: 'a' }, { k: '猫', ro: 'x', r: 'y', theme: 'a' }, { k: 'いぬ' }] };
  const errs = validateVocab(bad).join('|');
  for (const m of ['level', 'duplicate word', 'duplicate meaning', 'kana only', 'ro missing']) assert.ok(errs.includes(m), m);
});

test('every content/grammar file passes the schema', () => {
  const dir = new URL('../content/grammar/', import.meta.url);
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.json'));
  assert.ok(files.length > 0);
  for (const f of files) assert.deepEqual(validateGrammar(JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8'))), [], f);
});
test('grammar validator rejects bad lessons', () => {
  const l = { id: 'a', title: 't', explanation: 'e', objectives: ['o'], examples: [{ ja: '猫です', ro: 'x', en: 'y' }],
    exercises: [{ type: 'choice', prompt: 'p', options: ['a', 'a'], answer: 0 }, { type: 'choice', prompt: 'p', options: ['a', 'b'], answer: 5 }, { type: 'quiz' }] };
  const errs = validateGrammar({ level: 'N5', lessons: [l, { ...l }] }).join('|');
  for (const m of ['duplicate id', 'kana and punctuation', 'bad choice', 'out of range', 'type must be']) assert.ok(errs.includes(m), m);
});
