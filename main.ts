// Fastest top-10 word frequency in Node.
//
// One pass over the input Buffer, byte by byte. A word of up to 10
// letters packs exactly into a double (base 32, leading 1, digits
// 1..26), so counting never allocates a string per token and the key
// compared is the word itself, never a bare hash:
//   - 1-3 letters: a direct count array indexed by the packed key;
//   - 4-10 letters: a Map from packed key to count;
//   - over 10 letters: a Map from the word's own string to count, so
//     long words sharing a 2,999-letter prefix stay distinct.
// Counts live in Uint32 slots / Map numbers, past 65,535. The 10th
// count comes from a histogram over distinct counts; words above it
// win outright and the tie at it is settled lexicographically.
const { readFileSync, readdirSync, writeFileSync } = require('node:fs');

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
let id = '';
for (const name of readdirSync(inDir)) {
  if (name.endsWith('.in')) { id = name.slice(0, -3); break; }
}
const buf = readFileSync(inDir + '/' + id + '.in');
const n = buf.length;

const direct = new Uint32Array(60251); // every packed key of 1-3 letters
const directKeys = [];
const counts = new Map();
let max = 0;
let i = 0;
while (i < n) {
  if (buf[i] < 97) { i++; continue; } // whitespace: space, tab, LF, CR
  const start = i;
  let k = 1;
  let left = 10;
  do {
    k = k * 32 + buf[i] - 96;
    i++;
  } while (--left && i < n && buf[i] >= 97);
  if (i < n && buf[i] >= 97) {
    // Longer than 10 letters: count by the word itself.
    while (i < n && buf[i] >= 97) i++;
    const word = buf.toString('latin1', start, i);
    const c = (counts.get(word) || 0) + 1;
    counts.set(word, c);
    if (c > max) max = c;
  } else if (left >= 7) {
    const c = ++direct[k];
    if (c === 1) directKeys.push(k);
    if (c > max) max = c;
  } else {
    const c = (counts.get(k) || 0) + 1;
    counts.set(k, c);
    if (c > max) max = c;
  }
}

// The 10th-highest count, from a histogram of the distinct counts.
const hist = new Uint32Array(max + 1);
for (const k of directKeys) hist[direct[k]]++;
for (const c of counts.values()) hist[c]++;
let threshold = 0;
let above = 0;
for (let c = max; c >= 1; c--) {
  if (above + hist[c] >= 10) { threshold = c; break; }
  above += hist[c];
}
const distinct = directKeys.length + counts.size;
const need = Math.min(10, distinct) - above;

function wordOf(key) {
  if (typeof key === 'string') return key;
  let k = key;
  const codes = [];
  while (k > 1) {
    codes.push(k % 32 + 96);
    k = Math.floor(k / 32);
  }
  codes.reverse();
  return String.fromCharCode(...codes);
}

const winners = [];
const ties = [];
for (const k of directKeys) {
  const c = direct[k];
  if (c > threshold) winners.push([wordOf(k), c]);
  else if (c === threshold && need > 0) ties.push(wordOf(k));
}
for (const [key, c] of counts) {
  if (c > threshold) winners.push([wordOf(key), c]);
  else if (c === threshold && need > 0) ties.push(wordOf(key));
}
ties.sort();
for (let j = 0; j < need; j++) winners.push([ties[j], threshold]);

winners.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
let out = '';
for (const [word, c] of winners) out += word + ' ' + c + '\n';
writeFileSync(outDir + '/' + id + '.out', out);
