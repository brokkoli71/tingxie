// Builds dict/chars.json.gz: an automatic character breakdown for every
// character in Make Me a Hanzi (dictionary.txt, LGPL-3.0+), in the shape of
// CHARS in index.html, plus "auto": true. Run by hand when updating:
//
//   node tools/build-chars.js path/to/makemeahanzi/dictionary.txt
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

const src = process.argv[2];
if (!src) { console.error('usage: node tools/build-chars.js dictionary.txt'); process.exit(1); }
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

const KIND = { pictographic: 'Bildzeichen', ideographic: 'Sinnzeichen', pictophonetic: 'Laut-Sinn-Zeichen' };
const out = {};
let withParts = 0;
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
  out[c] = entry;
}
const dest = path.join(root, 'dict', 'chars.json.gz');
fs.writeFileSync(dest, zlib.gzipSync(JSON.stringify(out), { level: 9 }));
console.log(`${Object.keys(out).length} characters (${withParts} with parts), ${handChecked.size} hand-checked skipped -> ${dest} (${fs.statSync(dest).size} bytes)`);
