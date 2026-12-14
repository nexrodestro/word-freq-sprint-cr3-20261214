# Fastest Top-10 Word Frequency Sprint in Node

Entry for the make.fun competition
[u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636).

![competition](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)
![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/nexrodestro/word-freq-sprint-cr3-20261214/rank.svg)
![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/nexrodestro/word-freq-sprint-cr3-20261214/reward.svg)

`main.ts` (plain JavaScript, Node standard library only) reads the one
`/input/<id>.in` file (honouring `MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR`)
and writes the ten most frequent lowercase words to `/output/<id>.out`,
one `<word> <count>` line each, count descending then word ascending.

## Method

One pass over the input Buffer, byte by byte. A word of up to 10 letters
packs exactly into a double (base 32, leading 1, digits 1..26), so no
string is allocated per token and the key compared is the word itself,
never a bare hash:

- 1-3 letters: a direct `Uint32Array` count table indexed by packed key;
- 4-10 letters: a `Map` from packed key to count;
- over 10 letters: a `Map` keyed by the word's own string, so words
  sharing a 2,999-letter prefix (and the word `constructor`) stay exact.

The 10th count comes from a histogram over distinct counts; words above
it win outright, the tie at it is settled lexicographically, and fewer
than ten distinct words are all written.

## Verification

- All 4 kit examples (`ex1-brief`, `ex2-edges`, `ex3-few`,
  `p1-practice`) reproduce their reference output byte for byte.
- 62 oracle cases against a split-and-Map reference, 0 failures:
  seeded corpora (1 to 30,000 distinct words, zipf and uniform, mixed
  space/tab/LF/CR/CRLF separators), `constructor`, prefix ties
  (`ab aba abaa abab abb ...`), counts up to 131,074, all 702 one- and
  two-letter words, 3,000-letter words sharing a 2,999-letter prefix,
  a 38,400-way tie at the 10th count, and no trailing whitespace.
- Determinism: two runs on the practice input write identical bytes.
- Cold-spawn head-to-head on this machine against split+Map,
  split+Map+threshold, a custom open-addressing packed table, and a
  scan+numeric-Map variant over seven hidden-test-shaped corpora
  (practice, 430k few-distinct, 88k distinct, 20k prose, 38k ties,
  4 MB long words, 702 short words): this design had the lowest total
  median time of the variants tried.
