// Builds dict/handedict.tsv.gz from HanDeDict's handedict_nb.u8 (the CEDICT-
// style release, e.g. handedict-20110528). Run by hand when updating:
//
//   node tools/build-dict.js path/to/handedict_nb.u8
//
// Output, one line per reading: simplified \t pinyin (tone marks) \t German.
// Kept small on purpose: proper names (Eig) are dropped, grammar/topic tags
// and "(u.E.)" are stripped, and only the first two senses are kept — the app
// shows these as suggestions to be checked, not as a dictionary.
// HanDeDict is CC BY-SA 2.0 DE; the output is a derived work under the same
// licence, see dict/LICENSE.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const src = process.argv[2];
if (!src) { console.error('usage: node tools/build-dict.js handedict_nb.u8'); process.exit(1); }

const MARKS = { a: 'āáǎà', e: 'ēéěè', i: 'īíǐì', o: 'ōóǒò', u: 'ūúǔù', 'ü': 'ǖǘǚǜ' };
function syllable(s) {
  const m = s.match(/^([a-zA-Zü:]+)([1-5])$/);
  if (!m) return s;
  let syl = m[1].replace(/u:|v/g, 'ü').replace(/U:|V/g, 'Ü');
  const tone = Number(m[2]);
  if (tone === 5) return syl;
  const lower = syl.toLowerCase();
  let i = lower.indexOf('a');
  if (i < 0) i = lower.indexOf('e');
  if (i < 0) i = lower.indexOf('ou');
  if (i < 0) for (let k = lower.length - 1; k >= 0; k--) if ('iouü'.includes(lower[k])) { i = k; break; }
  if (i < 0) return syl;
  let mark = MARKS[lower[i]][tone - 1];
  if (syl[i] !== lower[i]) mark = mark.toUpperCase();
  return syl.slice(0, i) + mark + syl.slice(i + 1);
}

// A parenthesis of tags only: "(S)", "(Adj)", "(S, Chem)", "(Eig, Geo)".
const TAGS = /\(\s*[A-ZÄÖÜa-zäöü.]{1,8}(\s*,\s*[A-ZÄÖÜa-zäöü.]{1,10})*\s*\)/g;
function cleanSense(s) {
  // Entities come double-escaped at times ("&amp;gt;") or without their
  // semicolon ("&gt"), so decode leniently, twice;
  // then drop "< poet. >"-style register notes like the other tags.
  for (let i = 0; i < 2; i++) {
    s = s.replace(/&amp;?/g, '&').replace(/&gt;?/g, '>').replace(/&lt;?/g, '<').replace(/&quot;?/g, '"');
  }
  return s.replace(/<[^<>]*>/g, '')
    .replace(/\(u\.\s?E\.\)/g, '').replace(TAGS, '').replace(/\s+/g, ' ')
    .replace(/\s+([,;.!?])/g, '$1').trim();
}

const out = [];
let read = 0;
for (const line of fs.readFileSync(src, 'utf8').split('\n')) {
  if (!line || line.startsWith('#')) continue;
  const m = line.match(/^(\S+)\s+(\S+)\s+\[([^\]]*)\]\s+\/(.*)\/\s*$/);
  if (!m) continue;
  read++;
  const [, , simp, py, rest] = m;
  const senses = rest.split('/')
    .filter((s) => s.trim() && !/\(\s*[^)]*\bEig\b[^)]*\)/.test(s) && !/English:/i.test(s))
    .map(cleanSense).filter(Boolean);
  if (!senses.length) continue;
  const pinyin = py.trim().split(/\s+/).map(syllable).join(' ');
  const meaning = senses.slice(0, 2).join('; ').slice(0, 120);
  out.push(`${simp}\t${pinyin}\t${meaning.replace(/\t/g, ' ')}`);
}
out.sort();
const dest = path.join(__dirname, '..', 'dict', 'handedict.tsv.gz');
fs.writeFileSync(dest, zlib.gzipSync(out.join('\n') + '\n', { level: 9 }));
console.log(`${read} entries read, ${out.length} kept -> ${dest} (${fs.statSync(dest).size} bytes)`);
