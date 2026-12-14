// Fastest top-10 word frequency: single-pass byte scan over the input
// Buffer. Words of up to 10 letters pack exactly into a double (base 32,
// leading 1), so a custom open-addressing table keyed by that packed
// integer counts them with no string allocation and an exact word
// comparison (the packed key is the word). Words of 1-3 letters index a
// direct count array by their packed key. Longer words go to a second
// open-addressing table keyed by a hash of the whole word, and every
// probe hit compares the actual bytes in the input buffer before it
// counts, so hash collisions never merge different words.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
let id = '';
for (const name of readdirSync(inDir)) {
  if (name.endsWith('.in')) { id = name.slice(0, -3); break; }
}
const buf = readFileSync(inDir + '/' + id + '.in');
const n = buf.length;

// Direct counts for 1-3 letter words, indexed by packed key (< 60251).
const direct = new Uint32Array(60251);
const directKeys = [];

// Short-word table (4-10 letters): packed key -> count.
let sCap = 32768;
let sMask = sCap - 1;
let sKeys = new Float64Array(sCap);
let sCounts = new Uint32Array(sCap);
const sSlots = [];

// Long-word table (>10 letters): hash + offset + length -> count.
let lCap = 8192;
let lMask = lCap - 1;
let lHash = new Uint32Array(lCap);
let lOff = new Int32Array(lCap);
let lLen = new Int32Array(lCap);
let lCounts = new Uint32Array(lCap);
const lSlots = [];

let maxCount = 0;

function growShort() {
  const oldKeys = sKeys, oldCounts = sCounts;
  sCap *= 2; sMask = sCap - 1;
  sKeys = new Float64Array(sCap);
  sCounts = new Uint32Array(sCap);
  for (let j = 0; j < sSlots.length; j++) {
    const os = sSlots[j];
    const k = oldKeys[os];
    let idx = (Math.imul((k | 0) ^ Math.floor(k / 4294967296), 2654435761) >>> 13) & sMask;
    while (sKeys[idx] !== 0) idx = (idx + 1) & sMask;
    sKeys[idx] = k;
    sCounts[idx] = oldCounts[os];
    sSlots[j] = idx;
  }
}

function growLong() {
  const oH = lHash, oO = lOff, oL = lLen, oC = lCounts;
  lCap *= 2; lMask = lCap - 1;
  lHash = new Uint32Array(lCap);
  lOff = new Int32Array(lCap);
  lLen = new Int32Array(lCap);
  lCounts = new Uint32Array(lCap);
  for (let j = 0; j < lSlots.length; j++) {
    const os = lSlots[j];
    let idx = (oH[os] >>> 13) & lMask;
    while (lHash[idx] !== 0) idx = (idx + 1) & lMask;
    lHash[idx] = oH[os]; lOff[idx] = oO[os]; lLen[idx] = oL[os]; lCounts[idx] = oC[os];
    lSlots[j] = idx;
  }
}

let i = 0;
while (i < n) {
  if (buf[i] < 97) { i++; continue; }
  const start = i;
  let k = 1;
  // Pack up to the first 10 letters.
  do {
    k = k * 32 + buf[i] - 96;
    i++;
  } while (i < n && buf[i] >= 97 && i - start < 10);
  const len10 = i - start;
  if (i < n && buf[i] >= 97) {
    // Long word: hash the packed prefix, then every remaining byte.
    let h = Math.imul((k | 0) ^ Math.floor(k / 4294967296), 2654435761);
    do {
      h = Math.imul(h ^ buf[i], 16777619);
      i++;
    } while (i < n && buf[i] >= 97);
    const len = i - start;
    h = (h ^ len) >>> 0;
    if (h === 0) h = 1;
    let idx = (h >>> 13) & lMask;
    for (;;) {
      const eh = lHash[idx];
      if (eh === 0) {
        if ((lSlots.length + 1) * 2 > lCap) { growLong(); idx = (h >>> 13) & lMask; continue; }
        lHash[idx] = h; lOff[idx] = start; lLen[idx] = len; lCounts[idx] = 1;
        lSlots.push(idx);
        if (maxCount < 1) maxCount = 1;
        break;
      }
      if (eh === h && lLen[idx] === len &&
          buf.compare(buf, lOff[idx], lOff[idx] + len, start, start + len) === 0) {
        const c = ++lCounts[idx];
        if (c > maxCount) maxCount = c;
        break;
      }
      idx = (idx + 1) & lMask;
    }
  } else if (len10 <= 3) {
    const c = ++direct[k];
    if (c === 1) directKeys.push(k);
    if (c > maxCount) maxCount = c;
  } else {
    let idx = (Math.imul((k | 0) ^ Math.floor(k / 4294967296), 2654435761) >>> 13) & sMask;
    for (;;) {
      const ek = sKeys[idx];
      if (ek === k) {
        const c = ++sCounts[idx];
        if (c > maxCount) maxCount = c;
        break;
      }
      if (ek === 0) {
        if ((sSlots.length + 1) * 2 > sCap) { growShort(); idx = (Math.imul((k | 0) ^ Math.floor(k / 4294967296), 2654435761) >>> 13) & sMask; continue; }
        sKeys[idx] = k; sCounts[idx] = 1;
        sSlots.push(idx);
        if (maxCount < 1) maxCount = 1;
        break;
      }
      idx = (idx + 1) & sMask;
    }
  }
}

// Enumerate distinct words into parallel arrays. pad is the packed key
// scaled so numeric order equals lexicographic order (for long words,
// the first 10 letters scaled the same way; exact except when two long
// words share their first 10 letters, resolved by a byte comparison).
const POW32 = [1, 32, 1024, 32768, 1048576, 33554432, 1073741824,
  34359738368, 1099511627776, 35184372088832, 1125899906842624];
const distinct = directKeys.length + sSlots.length + lSlots.length;
const dCount = new Uint32Array(distinct);
const dPad = new Float64Array(distinct);
const dKey = new Float64Array(distinct); // packed key (short/direct)
const dOff = new Int32Array(distinct).fill(-1); // buffer offset (long)
const dLen = new Int32Array(distinct);
let d = 0;
for (let j = 0; j < directKeys.length; j++, d++) {
  const k = directKeys[j];
  const len = k < 59 ? 1 : k < 1883 ? 2 : 3;
  dCount[d] = direct[k]; dKey[d] = k; dLen[d] = len;
  dPad[d] = k * POW32[10 - len];
}
for (let j = 0; j < sSlots.length; j++, d++) {
  const idx = sSlots[j];
  const k = sKeys[idx];
  // Length from magnitude: packed key of len L lies in [32^L, 32^(L+1)).
  let len = 4;
  while (k >= POW32[len + 1]) len++;
  dCount[d] = sCounts[idx]; dKey[d] = k; dLen[d] = len;
  dPad[d] = k * POW32[10 - len];
}
for (let j = 0; j < lSlots.length; j++, d++) {
  const idx = lSlots[j];
  const off = lOff[idx];
  let k = 1;
  for (let t = 0; t < 10; t++) k = k * 32 + buf[off + t] - 96;
  dCount[d] = lCounts[idx]; dOff[d] = off; dLen[d] = lLen[idx];
  dPad[d] = k;
}

// The 10th-highest count, via a histogram over distinct counts.
const hist = new Uint32Array(maxCount + 1);
for (let j = 0; j < distinct; j++) hist[dCount[j]]++;
let threshold = 0, above = 0;
for (let c = maxCount; c >= 1; c--) {
  if (above + hist[c] >= 10) { threshold = c; break; }
  above += hist[c];
}
const need = Math.min(10, distinct) - above;

// Full lexicographic comparison of two distinct entries (rare path:
// only when their padded keys are equal).
function byteAt(e, t) {
  if (dOff[e] >= 0) return buf[dOff[e] + t];
  const len = dLen[e];
  return Math.floor(dKey[e] / POW32[len - 1 - t]) % 32 + 96;
}
function lexCmp(a, b) {
  if (dPad[a] !== dPad[b]) return dPad[a] < dPad[b] ? -1 : 1;
  const la = dLen[a], lb = dLen[b];
  const m = la < lb ? la : lb;
  for (let t = 0; t < m; t++) {
    const ca = byteAt(a, t), cb = byteAt(b, t);
    if (ca !== cb) return ca < cb ? -1 : 1;
  }
  return la === lb ? 0 : la < lb ? -1 : 1;
}

// Winners: every word above the threshold, plus the lexicographically
// smallest `need` words at the threshold (kept as a small sorted list;
// most tie candidates are rejected by one padded-key comparison).
const winners = [];
const sel = [];
for (let j = 0; j < distinct; j++) {
  const c = dCount[j];
  if (c > threshold) { winners.push(j); continue; }
  if (c < threshold || need === 0) continue;
  if (sel.length === need && lexCmp(j, sel[need - 1]) >= 0) continue;
  let p = sel.length < need ? sel.length : need - 1;
  while (p > 0 && lexCmp(j, sel[p - 1]) < 0) { sel[p] = sel[p - 1]; p--; }
  sel[p] = j;
}
for (const j of sel) winners.push(j);

function wordOf(e) {
  if (dOff[e] >= 0) return buf.toString('latin1', dOff[e], dOff[e] + dLen[e]);
  let k = dKey[e];
  const chars = new Array(dLen[e]);
  for (let t = dLen[e] - 1; t >= 0; t--) {
    chars[t] = String.fromCharCode(k % 32 + 96);
    k = Math.floor(k / 32);
  }
  return chars.join('');
}

const rows = winners.map((e) => [wordOf(e), dCount[e]]);
rows.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
let out = '';
for (const [w, c] of rows) out += w + ' ' + c + '\n';
writeFileSync(outDir + '/' + id + '.out', out);
