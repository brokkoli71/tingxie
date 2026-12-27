// Builds dict/chars.json.gz: an automatic character breakdown for every
// character in Make Me a Hanzi (dictionary.txt, LGPL-3.0+), in the shape of
// CHARS in index.html, plus "auto": true. Run by hand when updating:
//
//   node tools/build-chars.js path/to/makemeahanzi/dictionary.txt [kaikki-Chinese.jsonl]
//
// With the second file, English Wiktionary's glyph origins (tools/wiktionary.js)
// take over the origin where they fit: the kind, which part gives the meaning
// and which the sound, and an English sentence. Make Me a Hanzi stays the
// source of the shape — which components a character is drawn with — so
// Wiktionary is used only where its parts are those components (人 for 亻, and
// for a simplified form, 馬 for 马 as its `Han simp` says). Checked against
// tingxie's own CHARS, Wiktionary's kind agrees in 85 % of characters, MMAH's
// in 74 %: MMAH calls 你, 他, 听, 字 "ideographic", with folk hints.
//
// What a script can do honestly: pinyin, the kind (from MMAH's etymology
// type), the parts with a German gloss for the meaning part and the reading
// of the sound part, and a German meaning (HanDeDict's first sense, see
// dict/handedict.tsv.gz). No German stories: for sound-meaning characters the
// parts row already says it all. MMAH's English hint for pictographs and
// ideographs ("A horse galloping to the left") is kept as is in `en`,
// untranslated and unchecked; the app shows it as English. MMAH's own errors (it calls
// 王 "a man bridging heaven and earth") carry over into the kind, which is why
// the app labels these entries as automatic and offers to request a checked
// one.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const { readOrigins } = require('./wiktionary');

const [src, kaikki] = process.argv.slice(2);
if (!src) { console.error('usage: node tools/build-chars.js dictionary.txt [kaikki-Chinese.jsonl]'); process.exit(1); }
const root = path.join(__dirname, '..');

// German glosses for meaning components. Checked entries in CHARS come
// first (they're what the app already says); this fills in the rest.
const GLOSS = {
  '氵': 'Wasser', '水': 'Wasser', '冫': 'Eis', '艹': 'Pflanze', '口': 'Mund', '木': 'Baum, Holz',
  '扌': 'Hand', '手': 'Hand', '钅': 'Metall', '釒': 'Metall', '金': 'Metall', '虫': 'Insekt',
  '亻': 'Mensch', '人': 'Mensch', '土': 'Erde', '⺼': 'Fleisch, Körper', '肉': 'Fleisch',
  '月': 'Mond; Fleisch, Körper', '忄': 'Herz, Gefühl', '心': 'Herz, Gefühl', '⺗': 'Herz, Gefühl',
  '纟': 'Faden, Seide', '糹': 'Faden, Seide', '糸': 'Faden, Seide', '言': 'Sprache', '讠': 'Sprache',
  '疒': 'Krankheit', '女': 'Frau', '⺮': 'Bambus', '阝': 'Hügel; Stadt', '足': 'Fuß', '辶': 'gehen',
  '石': 'Stein', '火': 'Feuer', '灬': 'Feuer', '王': 'Jade', '玉': 'Jade', '山': 'Berg',
  '犭': 'Tier, Hund', '犬': 'Hund', '目': 'Auge', '鱼': 'Fisch', '魚': 'Fisch', '鸟': 'Vogel',
  '鳥': 'Vogel', '隹': 'Vogel', '日': 'Sonne', '衤': 'Kleidung', '衣': 'Kleidung', '刂': 'Messer',
  '刀': 'Messer', '酉': 'Krug, Gärung', '禾': 'Getreide', '马': 'Pferd', '馬': 'Pferd',
  '贝': 'Muschel, Geld', '貝': 'Muschel, Geld', '车': 'Wagen', '車': 'Wagen', '力': 'Kraft',
  '米': 'Reis', '宀': 'Dach', '頁': 'Kopf', '页': 'Kopf', '广': 'Halle, Gebäude', '礻': 'Altar, Ritus',
  '示': 'Altar, Ritus', '穴': 'Höhle', '飠': 'Essen', '饣': 'Essen', '食': 'Essen', '巾': 'Tuch',
  '攵': 'schlagen, handeln', '彳': 'Schritt', '行': 'gehen', '舟': 'Boot', '雨': 'Regen',
  '歹': 'Tod, Knochen', '耳': 'Ohr', '门': 'Tor', '門': 'Tor', '牛': 'Rind', '气': 'Luft, Dampf',
  '革': 'Leder', '皮': 'Haut, Leder', '囗': 'Umrandung', '弓': 'Bogen', '走': 'laufen',
  '欠': 'gähnen, Atem', '羽': 'Feder', '田': 'Feld', '耒': 'Pflug', '骨': 'Knochen', '鬼': 'Geist',
  '髟': 'Haar', '毛': 'Haar, Fell', '皿': 'Schale', '厂': 'Felswand', '齒': 'Zahn', '齿': 'Zahn',
  '尸': 'Körper', '戈': 'Hellebarde', '瓦': 'Ziegel, Ton', '角': 'Horn', '黑': 'schwarz',
  '罒': 'Netz', '见': 'sehen', '見': 'sehen', '匚': 'Kasten', '子': 'Kind', '白': 'weiß',
  '豸': 'Raubtier', '缶': 'Tongefäß', '彡': 'Muster, Haar', '大': 'groß', '鹿': 'Hirsch',
  '方': 'Fahne; Richtung', '羊': 'Schaf', '鼠': 'Maus', '矢': 'Pfeil', '户': 'Tür', '文': 'Schrift',
  '立': 'stehen', '殳': 'Waffe, schlagen', '風': 'Wind', '风': 'Wind', '夂': 'Fuß', '十': 'zehn',
  '斤': 'Beil', '瓜': 'Melone', '豕': 'Schwein', '勹': 'umhüllen', '止': 'Fuß, anhalten',
  '斗': 'Schöpfkelle', '林': 'Wald', '父': 'Vater', '片': 'Scheibe', '身': 'Körper', '一': 'eins',
  '又': 'Hand', '卩': 'Siegel, kniender Mensch', '生': 'Leben, wachsen', '老': 'alt', '龙': 'Drache',
  '龍': 'Drache', '谷': 'Tal', '豆': 'Bohne', '青': 'grün, blau', '面': 'Gesicht', '鹿 ': 'Hirsch',
  '黽': 'Frosch', '黾': 'Frosch', '鼻': 'Nase', '儿': 'Mensch', '冖': 'Decke', '几': 'Tisch',
  '至': 'ankommen', '矛': 'Speer', '匕': 'Löffel', '寸': 'Hand, Maß', '士': 'Gelehrter',
  '夕': 'Abend', '廴': 'schreiten', '舌': 'Zunge', '虍': 'Tiger', '赤': 'rot', '辛': 'bitter, scharf',
  '里': 'Dorf', '非': 'nicht', '香': 'Duft', '鼓': 'Trommel', '乙': 'zweiter', '二': 'zwei',
  '冂': 'Rahmen', '亠': 'Deckel', '八': 'acht, teilen', '小': 'klein', '工': 'Arbeit',
  '己': 'selbst', '干': 'Schild', '幺': 'klein, zart', '弋': 'Pfeil', '爪': 'Kralle', '爫': 'Kralle',
  '牜': 'Rind', '疋': 'Fuß', '癶': 'Füße', '矛 ': 'Speer', '竹': 'Bambus', '缶 ': 'Tongefäß',
  '网': 'Netz', '耂': 'alt', '臼': 'Mörser', '舛': 'gegensätzlich', '色': 'Farbe', '血': 'Blut',
  '西': 'Westen', '覀': 'Deckel', '谷 ': 'Tal', '采': 'pflücken', '长': 'lang', '長': 'lang',
  '阜': 'Hügel', '邑': 'Stadt', '音': 'Klang', '首': 'Kopf', '高': 'hoch', '鬥': 'kämpfen',
  '麥': 'Weizen', '麦': 'Weizen', '黍': 'Hirse', '鼎': 'Dreifuß', '齐': 'gleichmäßig',
  '卜': 'Orakel', '厶': 'privat', '夊': 'Fuß', '女 ': 'Frau', '屮': 'Spross', '川': 'Fluss',
  '巛': 'Fluss', '彐': 'Schnauze', '戶': 'Tür', '支': 'Zweig', '无': 'nicht', '曰': 'sagen',
  '比': 'vergleichen', '氏': 'Sippe', '爻': 'kreuzen', '牙': 'Zahn', '甘': 'süß', '用': 'benutzen',
  '疒 ': 'Krankheit', '自': 'selbst; Nase', '臣': 'Diener', '艮': 'hart', '虎': 'Tiger', '酒': 'Alkohol',
  '镸': 'lang', '韦': 'Leder', '韋': 'Leder', '鹵': 'Salz', '卤': 'Salz', '黄': 'gelb',
};
for (const k of Object.keys(GLOSS)) if (k !== k.trim()) { GLOSS[k.trim()] = GLOSS[k]; delete GLOSS[k]; }

// Glosses the app already uses in CHARS win (consistency with checked entries).
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const chars = html.slice(html.indexOf('const CHARS = {'), html.indexOf('\n};', html.indexOf('const CHARS = {')));
const handChecked = new Set();
for (const m of chars.matchAll(/^  "(.)":\{/gm)) handChecked.add(m[1]);
for (const m of chars.matchAll(/\["([^"]+)", "([^"]+)"\]/g)) {
  // "(Vollform …)" glosses belong to the radical short-form entries.
  if (m[2] !== 'Lautteil' && !m[2].includes('Vollform') && !(m[1] in GLOSS)) GLOSS[m[1]] = m[2];
}

// German meaning: HanDeDict's first sense for the character itself.
const deOf = new Map();
for (const line of zlib.gunzipSync(fs.readFileSync(path.join(root, 'dict', 'handedict.tsv.gz'))).toString('utf8').split('\n')) {
  const [h, , m] = line.split('\t');
  if (h && m && [...h].length === 1 && !deOf.has(h)) deOf.set(h, m.split(';')[0].replace(/^Radikal Nr\. ?\d+ ?= ?/, '').trim().slice(0, 60));
}

const mmah = new Map();
for (const line of fs.readFileSync(src, 'utf8').split('\n')) {
  if (!line.trim()) continue;
  const d = JSON.parse(line);
  mmah.set(d.character, d);
}
const firstReading = (c) => { const d = mmah.get(c); return d && d.pinyin && d.pinyin[0] || ''; };
const gloss = (c) => GLOSS[c] || (deOf.get(c) && deOf.get(c).split(/[,(]/)[0].trim()) || '';

// Radical forms as they stand in a character, and the full character
// Wiktionary names for them (你 is 人 + 尔 there, 亻 + 尔 in Make Me a Hanzi).
const FULL = { '亻': '人', '氵': '水', '扌': '手', '忄': '心', '艹': '艸', '犭': '犬', '讠': '言', '訁': '言', '钅': '金', '釒': '金',
  '饣': '食', '飠': '食', '纟': '糸', '糹': '糸', '冫': '仌', '礻': '示', '衤': '衣', '刂': '刀', '月': '肉', '⺼': '肉', '王': '玉',
  '灬': '火', '攵': '攴', '罒': '网', '辶': '辵', '⻌': '辵', '阝': '阜', '氺': '水', '爫': '爪', '⺮': '竹', '耂': '老', '覀': '襾',
  '𧾷': '足', '⻊': '足', '牜': '牛', '𠆢': '人', '丷': '八', '⺈': '刀', '龵': '手', '㐅': '五' };
const same = (form, part) => form === part || FULL[form] === part || (part === '冰' && form === '冫') || (part === '邑' && form === '阝');

// A character's components as Make Me a Hanzi draws them: the top-level
// operands of its description and every character inside it.
const ARITY = { '⿲': 3, '⿳': 3 };
function componentsOf(ids) {
  const leaves = [...(ids || '')].filter((x) => !/[⿰-⿻？]/.test(x));
  const top = [];
  const chars = [...(ids || '')];
  let at = 0;
  const operand = () => {
    const start = at;
    const op = chars[at++];
    if (/[⿰-⿻]/.test(op)) for (let n = ARITY[op] || 2; n > 0; n--) operand();
    return chars.slice(start, at).join('');
  };
  if (chars.length && /[⿰-⿻]/.test(chars[0])) { const op = chars[at++]; for (let n = ARITY[op] || 2; n > 0; n--) top.push(operand()); }
  return [...new Set([...top.filter((x) => [...x].length === 1), ...leaves])];
}

const KIND = { pictographic: 'Bildzeichen', ideographic: 'Sinnzeichen', pictophonetic: 'Laut-Sinn-Zeichen' };
// The rest waits for the extract, read as a stream.
(async () => {
const origins = kaikki ? await readOrigins(kaikki) : null;
const toneless = (py) => (py || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const words = (t) => new Set((t.toLowerCase().match(/[a-z]+/g) || []).filter((w) => !['a', 'an', 'the', 'of', 'to', 'and'].includes(w)));

// The entry as Wiktionary tells the origin, over the shape Make Me a Hanzi
// gives — or null where Wiktionary has no origin, or its parts are not the
// components the character is drawn with (书 is told under 書 as 聿 + 者).
function wiktionaryEntry(c, d, entry) {
  let origin = origins.get(c);
  let simplified = {};
  if (origin && !origin.kind && origin.from && origins.get(origin.from)) {
    simplified = origin.simplified;
    origin = origins.get(origin.from);
  }
  if (!origin || !origin.kind) return null;
  const comps = componentsOf(d.decomposition);
  const used = new Set();
  const parts = [];
  for (const part of origin.parts) {
    const target = simplified[part.char] || part.char;
    // A simplified component stands for the old one only if it is said the
    // same (馬 → 马 mǎ); 陰's sound part 侌 yīn became 月 yuè, which says nothing.
    if (target !== part.char && toneless(firstReading(target)) !== toneless(firstReading(part.char))) return null;
    const form = comps.find((x) => !used.has(x) && same(x, target));
    if (!form) return null;
    used.add(form);
    parts.push({ form, full: target, role: part.role });
  }
  const told = { py: entry.py, auto: true, wk: true, kind: origin.kind };
  if (entry.de) told.de = entry.de;
  const glossOf = (p) => gloss(p.form) || gloss(p.full);
  if (origin.kind === 'Laut-Sinn-Zeichen' && parts.length >= 2 && parts.every((p) => p.role)) {
    // Meaning first, then sound, as every other entry in the app reads.
    told.parts = [...parts].sort((x, y) => (x.role === 'sound') - (y.role === 'sound')).map((p) => {
      if (p.role === 'meaning') return [p.form, glossOf(p) || 'Bedeutungsteil'];
      const r = firstReading(p.form) || firstReading(p.full);
      return r ? [p.form, 'Lautteil', r] : [p.form, 'Lautteil'];
    });
  } else if (origin.kind === 'Laut-Sinn-Zeichen' && entry.kind === 'Laut-Sinn-Zeichen' && entry.parts) {
    told.parts = entry.parts; // Wiktionary names no roles; Make Me a Hanzi's agree on the kind
  } else if (origin.kind === 'Sinnzeichen' && parts.length >= 2 && parts.every(glossOf)) {
    told.parts = parts.map((p) => [p.form, glossOf(p)]);
  }
  // Wiktionary's sentence, unless it only repeats the meaning ("the sun");
  // else Make Me a Hanzi's hint, but only where both agree on the kind — a
  // hint for a kind Wiktionary contradicts is the folk etymology ("Pronoun 尔
  // for a person 亻").
  const sentence = origin.explanation;
  if (sentence && ![...words(sentence)].every((w) => words(d.definition || '').has(w))) told.en = sentence;
  else if (entry.en && entry.kind === origin.kind) told.en = entry.en;
  if (told.kind !== entry.kind) kindChanged++;
  return told;
}

const out = {};
let withParts = 0, fromWiktionary = 0, kindChanged = 0;
for (const [c, d] of mmah) {
  if (handChecked.has(c)) continue; // the checked entry in CHARS stays the source
  const e = d.etymology || {};
  const entry = { py: (d.pinyin || []).join(', '), auto: true };
  const de = deOf.get(c);
  if (de) entry.de = de;
  if (KIND[e.type]) entry.kind = KIND[e.type];
  // A sound-meaning hint is just the meaning part's English name ("water"),
  // which the parts row already says in German.
  if (e.hint && (e.type !== 'pictophonetic' || e.hint.split(' ').length > 2)) entry.en = e.hint;
  if (e.type === 'pictophonetic' && (e.semantic || e.phonetic)) {
    const parts = [];
    if (e.semantic) parts.push(gloss(e.semantic) ? [e.semantic, gloss(e.semantic)] : [e.semantic, 'Bedeutungsteil']);
    if (e.phonetic) {
      const r = firstReading(e.phonetic);
      parts.push(r ? [e.phonetic, 'Lautteil', r] : [e.phonetic, 'Lautteil']);
    }
    // No story: "Wasser 氵 + 每 měi für den Klang" would only repeat the
    // parts row the app shows right above it.
    entry.parts = parts;
    withParts++;
  } else if (e.type === 'ideographic') {
    // Parts from the plain decomposition when it is two or three components.
    // Not for pictographs: 山 is a picture, not 凵 + 丨.
    const comps = (d.decomposition || '').replace(/[⿰-⿻？]/g, '');
    const list = [...comps].filter((x) => x.trim());
    if (list.length >= 2 && list.length <= 3 && list.every((x) => gloss(x))) { entry.parts = list.map((x) => [x, gloss(x)]); withParts++; }
  }
  const told = origins && wiktionaryEntry(c, d, entry);
  if (told) fromWiktionary++;
  out[c] = told || entry;
}
const dest = path.join(root, 'dict', 'chars.json.gz');
fs.writeFileSync(dest, zlib.gzipSync(JSON.stringify(out), { level: 9 }));
console.log(`${Object.keys(out).length} characters (${withParts} with parts from Make Me a Hanzi; ${fromWiktionary} told by Wiktionary, ${kindChanged} of them with another kind), ${handChecked.size} hand-checked skipped -> ${dest} (${fs.statSync(dest).size} bytes)`);
})();
