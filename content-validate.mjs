// Content schema validator: used by the server at startup and by tests.
export function validateVocab(j) {
  const e = [];
  if (!j || typeof j !== 'object') return ['not an object'];
  if (!/^N[1-5]$/.test(j.level)) e.push('level must be N1-N5');
  if (typeof j.title !== 'string' || !j.title) e.push('title missing');
  if (!Array.isArray(j.words) || !j.words.length) return [...e, 'words must be a non-empty array'];
  const kanaSeen = new Set(), meaningSeen = new Set();
  j.words.forEach((w, i) => {
    const at = `words[${i}]`;
    for (const f of ['k', 'ro', 'r', 'theme']) if (typeof w?.[f] !== 'string' || !w[f].trim()) e.push(`${at}.${f} missing`);
    if (typeof w?.k === 'string') {
      if (!/^[\u3040-\u30ff]+$/.test(w.k)) e.push(`${at}.k must be kana only (kanji arrive in a later phase)`);
      if (kanaSeen.has(w.k)) e.push(`${at} duplicate word ${w.k}`);
      kanaSeen.add(w.k);
    }
    if (typeof w?.r === 'string') { if (meaningSeen.has(w.r)) e.push(`${at} duplicate meaning ${w.r}`); meaningSeen.add(w.r); }
  });
  return e;
}

export function validateGrammar(j) {
  const e = [];
  if (!j || typeof j !== 'object') return ['not an object'];
  if (!/^N[1-5]$/.test(j.level)) e.push('level must be N1-N5');
  if (!Array.isArray(j.lessons) || !j.lessons.length) return [...e, 'lessons must be a non-empty array'];
  const ids = new Set();
  j.lessons.forEach((l, i) => {
    const at = `lessons[${i}]`;
    if (!/^[\w-]{1,60}$/.test(l?.id || '')) e.push(`${at}.id invalid`);
    else { if (ids.has(l.id)) e.push(`${at} duplicate id ${l.id}`); ids.add(l.id); }
    for (const f of ['title', 'explanation']) if (typeof l?.[f] !== 'string' || !l[f]) e.push(`${at}.${f} missing`);
    for (const f of ['objectives', 'examples']) if (!Array.isArray(l?.[f]) || !l[f].length) e.push(`${at}.${f} missing`);
    (l?.examples || []).forEach((x, k) => {
      for (const f of ['ja', 'ro', 'en']) if (typeof x?.[f] !== 'string' || !x[f]) e.push(`${at}.examples[${k}].${f} missing`);
      if (typeof x?.ja === 'string' && !/^[\u3040-\u30ff\u3000 、。？！ー]+$/.test(x.ja)) e.push(`${at}.examples[${k}].ja must be kana and punctuation only`);
    });
    if (!Array.isArray(l?.exercises) || l.exercises.length < 3) e.push(`${at} needs at least 3 exercises`);
    (l?.exercises || []).forEach((x, k) => {
      const ex = `${at}.exercises[${k}]`;
      if (x?.type === 'choice') {
        if (typeof x.prompt !== 'string' || !Array.isArray(x.options) || x.options.length < 2 || new Set(x.options).size !== x.options.length) e.push(`${ex} bad choice`);
        else if (!Number.isInteger(x.answer) || x.answer < 0 || x.answer >= x.options.length) e.push(`${ex}.answer out of range`);
      } else if (x?.type === 'build') {
        if (typeof x.en !== 'string' || !Array.isArray(x.words) || x.words.length < 2) e.push(`${ex} bad build`);
      } else e.push(`${ex}.type must be choice or build`);
    });
  });
  return e;
}
