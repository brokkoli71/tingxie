// Glyph origins from English Wiktionary, as kaikki.org extracts them
// (https://kaikki.org/dictionary/Chinese/, CC BY-SA 4.0 / GFDL). Used by
// tools/build-chars.js for the kind, which part gives the meaning and which
// the sound, and a short English sentence about what the character shows.
//
// Wiktionary marks an origin with templates: `liushu` for the kind,
// `Han compound` for the parts (`c1=s` / `c2=p`: semantic, phonetic) and
// `Han simp` for a simplified form told under its traditional one (`f`/`t`:
// which component was simplified to which). Only those are read as facts; the
// sentence is kept in English, unchecked. Read with the stdlib only.
const fs = require('fs');
const readline = require('readline');

// liushu codes, as far as they name a kind tingxie knows. "i" is an indicative
// (指事: 上, 一), which tingxie, like Make Me a Hanzi, counts as a Sinnzeichen.
const KIND = { p: 'Bildzeichen', pic: 'Bildzeichen', ic: 'Sinnzeichen', i: 'Sinnzeichen', si: 'Sinnzeichen', pc: 'Laut-Sinn-Zeichen', psc: 'Laut-Sinn-Zeichen' };

const DASH = /\s[–—-]\s/;
const SCHOLARLY = /\s*\((?:OC|MC|[A-Z][a-z]+(?: et al\.)?,? \d{4})[^)]*\)/g;

// The sentence about what the character shows: after a pictogram's colon or
// "of", or after the dash that follows a compound's parts; the first sentence
// only, readings, reconstructions and pointers cut. A compound's colon only
// leads to its formula, which the parts row says already.
function explanationOf(text, compound) {
  const first = (text || '').split('\n')[0];
  const dash = first.search(DASH);
  const colon = /^[^:–]*\)\s*:\s*/.exec(first);
  const of = /^[^()]*\([^)]*\)\s+of\s+/.exec(first);
  const lead = !compound && colon ? colon[0].length : !compound && of ? of[0].length : dash >= 0 ? dash + 3 : -1;
  if (lead < 0) return '';
  // Brackets go first, so a semicolon inside one cannot end the sentence.
  const sentence = first.slice(lead).replace(SCHOLARLY, '').split(DASH)[0]
    .split(/;\s|(?<=\.)\s+(?=[A-Z\p{Script=Han}])/u)[0]
    .replace(/\s*\([a-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü' ]+\)/g, '')
    .replace(/\s*\((?:contrast|compare|cf\.|see)\b[^)]*\)/gi, '')
    .trim().replace(/[.;]$/, '');
  // About the script's history or the scholars' doubt, not about the picture.
  return /oracle|bronze|seal script|inscription|uncertain|unclear/i.test(sentence) ? '' : sentence;
}

function originOf(record) {
  const ts = record.etymology_templates || [];
  const find = (name) => ts.find((t) => t.name === name);
  const compound = find('Han compound'), liushu = find('liushu'), simp = find('Han simp');
  if (!compound && !liushu && !simp) return null;
  const args = (t) => (t && t.args) || {};
  const code = String(args(compound).ls || args(liushu)['1'] || '');
  const parts = [];
  for (let i = 1; args(compound)[i]; i++) {
    const c = args(compound)['c' + i];
    parts.push({ char: args(compound)[i], role: c === 's' ? 'meaning' : c === 'p' ? 'sound' : null });
  }
  // f/t, f2/t2 …: the components the simplification changed (馬 → 马).
  const simplified = {};
  for (const [k, v] of Object.entries(args(simp))) if (/^f\d*$/.test(k) && args(simp)['t' + k.slice(1)]) simplified[v] = args(simp)['t' + k.slice(1)];
  return {
    kind: KIND[code] || null,
    parts,
    explanation: compound || liushu ? explanationOf(record.etymology_text, Boolean(compound)) : '',
    from: simp && args(simp)['1'] || null,
    simplified,
  };
}

// Every single-character origin in the extract, by character. Only lines that
// carry one of the templates are parsed; the file is over a gigabyte.
async function readOrigins(file) {
  const origins = new Map();
  const lines = readline.createInterface({ input: fs.createReadStream(file, 'utf8'), crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line.includes('"Han compound"') && !line.includes('"liushu"') && !line.includes('"Han simp"')) continue;
    const record = JSON.parse(line);
    // The record's own word: a line also names other words, in synonyms and derived terms.
    if ([...(record.word || '')].length !== 1) continue;
    const origin = originOf(record);
    const had = origins.get(record.word);
    if (origin && (!had || (!had.kind && origin.kind))) origins.set(record.word, origin);
  }
  return origins;
}

module.exports = { readOrigins, explanationOf };
