import { toEnglishDigits } from './mfsDigits';

// Bangla numbers 0–99 are irregular, so each has its own word.
const WORDS = (
  'শূন্য এক দুই তিন চার পাঁচ ছয় সাত আট নয় দশ এগারো বারো তেরো চৌদ্দ পনেরো ষোল সতেরো আঠারো উনিশ ' +
  'বিশ একুশ বাইশ তেইশ চব্বিশ পঁচিশ ছাব্বিশ সাতাশ আটাশ উনত্রিশ ত্রিশ একত্রিশ বত্রিশ তেত্রিশ চৌত্রিশ পঁয়ত্রিশ ছত্রিশ সাঁইত্রিশ আটত্রিশ উনচল্লিশ ' +
  'চল্লিশ একচল্লিশ বিয়াল্লিশ তেতাল্লিশ চুয়াল্লিশ পঁয়তাল্লিশ ছেচল্লিশ সাতচল্লিশ আটচল্লিশ উনপঞ্চাশ পঞ্চাশ একান্ন বায়ান্ন তিপ্পান্ন চুয়ান্ন পঞ্চান্ন ছাপ্পান্ন সাতান্ন আটান্ন উনষাট ' +
  'ষাট একষট্টি বাষট্টি তেষট্টি চৌষট্টি পঁয়ষট্টি ছেষট্টি সাতষট্টি আটষট্টি উনসত্তর সত্তর একাত্তর বাহাত্তর তিয়াত্তর চুয়াত্তর পঁচাত্তর ছিয়াত্তর সাতাত্তর আটাত্তর উনআশি ' +
  'আশি একাশি বিরাশি তিরাশি চুরাশি পঁচাশি ছিয়াশি সাতাশি আটাশি উননব্বই নব্বই একানব্বই বিরানব্বই তিরানব্বই চুরানব্বই পঁচানব্বই ছিয়ানব্বই সাতানব্বই আটানব্বই নিরানব্বই'
).split(' ');

// য় can arrive as one code point or two; NFC makes both the same.
const nfc = (s: string) => s.normalize('NFC');
const NUMBERS = new Map(WORDS.map((w, i) => [nfc(w), i]));
Object.entries({ 'দু': 2, 'ষোলো': 16, 'পনের': 15, 'এগার': 11, 'বার': 12, 'দেড়': 1.5, 'আড়াই': 2.5 }).forEach(([w, n]) =>
  NUMBERS.set(nfc(w), n)
);

const SCALES: [string, number][] = [
  ['হাজার', 1000], ['লক্ষ', 100000], ['লাখ', 100000], ['কোটি', 10000000], ['শত', 100], ['শো', 100], ['শ', 100],
];
const FRACTIONS: Record<string, number> = { [nfc('সাড়ে')]: 0.5, [nfc('সোয়া')]: 0.25, [nfc('পৌনে')]: -0.25 };

type Part = { value?: number; scale?: number; fraction?: number };

/** Splits one word such as "পাঁচশো" or "500টাকা" into number parts, or null. */
function readWord(word: string): Part[] | null {
  const w = word.replace(/(টাকা|টা)$/, '') || word;
  if (w in FRACTIONS) return [{ fraction: FRACTIONS[w] }];
  if (/^\d+(\.\d+)?$/.test(w)) return [{ value: Number(w) }];
  const whole = NUMBERS.get(w);
  if (whole !== undefined) return [{ value: whole }];
  for (const [suffix, scale] of SCALES) {
    if (!w.endsWith(suffix)) continue;
    if (w === suffix) return [{ scale }];
    const head = readWord(w.slice(0, -suffix.length));
    if (head) return [...head, { scale }];
  }
  return null;
}

function toNumber(parts: Part[]): number {
  let total = 0;
  let current = 0;
  let fraction = 0;
  for (const p of parts) {
    if (p.fraction !== undefined) fraction = p.fraction;
    else if (p.value !== undefined) current += p.value;
    else if (p.scale !== undefined) {
      const unit = (current || 1) + fraction;
      fraction = 0;
      if (p.scale === 100) current = unit * 100;
      else {
        total += unit * p.scale;
        current = 0;
      }
    }
  }
  return total + current + fraction;
}

export interface SpokenEntry {
  type: 'income' | 'expense';
  amount: number;
  description: string;
}

/** Turns "বাজার পাঁচশো টাকা" into an entry the user can check before saving. */
export function parseSpokenEntry(text: string): SpokenEntry | null {
  const words = toEnglishDigits(nfc(text)).replace(/(\d),(?=\d)/g, '$1').replace(/[।,!?৳]/g, ' ').split(/\s+/).filter(Boolean);

  const runs: { start: number; end: number; parts: Part[]; money: boolean }[] = [];
  for (let i = 0; i < words.length; i++) {
    let parts = readWord(words[i]);
    if (!parts) continue;
    const run = { start: i, end: i, parts: [...parts], money: /টাকা$/.test(words[i]) };
    while (run.end + 1 < words.length && (parts = readWord(words[run.end + 1]))) {
      run.parts.push(...parts);
      run.end++;
      run.money ||= /টাকা$/.test(words[run.end]);
    }
    if (words[run.end + 1] === 'টাকা') run.money = true;
    runs.push(run);
    i = run.end;
  }

  // Prefer the number said with "টাকা"; "এক কেজি চাল ১০০ টাকা" is 100, not 1.
  const best = runs.sort((a, b) => Number(b.money) - Number(a.money) || toNumber(b.parts) - toNumber(a.parts))[0];
  const amount = best ? toNumber(best.parts) : 0;
  if (!(amount > 0)) return null;

  const description = words.filter((w, i) => (i < best.start || i > best.end) && w !== 'টাকা').join(' ');
  const income = new RegExp(nfc('বেতন|পেলাম|পেয়েছি|পাইলাম|আয়|বিক্রি')).test(nfc(text));

  return { type: income ? 'income' : 'expense', amount, description };
}

const PAUSES = /[।,;!?\n]+|(?<=^|\s)(?:আর|এবং|তারপর|এরপর)(?=\s|$)/;

/** Cuts a part that names several "… টাকা" amounts into one piece per amount. */
function splitAtTaka(segment: string): string[] {
  const words = segment.split(/\s+/).filter(Boolean);
  // Index of the last word of each amount that was said with "টাকা".
  const ends: number[] = [];
  const starts: number[] = [];
  words.forEach((w, i) => {
    const stem = w.replace(/টাকা$/, '');
    const attached = stem !== w && stem !== '' && readWord(stem) !== null;
    const separate = w === 'টাকা' && i > 0 && readWord(words[i - 1]) !== null;
    if (!attached && !separate) return;
    let start = separate ? i - 1 : i;
    while (start > 0 && readWord(words[start - 1])) start--;
    starts.push(start);
    ends.push(i);
  });
  if (ends.length < 2) return [segment];

  // "বাজার ৫০০ টাকা রিকশা ৫০ টাকা" cuts after each amount;
  // "৫০০ টাকা বাজার ৫০ টাকা রিকশা" cuts before each one.
  const cuts = starts[0] === 0 ? starts.slice(1) : ends.slice(0, -1).map((e) => e + 1);
  return [0, ...cuts].map((from, i) => words.slice(from, cuts[i] ?? words.length).join(' '));
}

/** Reads every entry in one recording, in the order spoken. */
export function parseSpokenEntries(text: string): SpokenEntry[] {
  const clean = toEnglishDigits(nfc(text)).replace(/(\d),(?=\d)/g, '$1');
  const segments: string[] = [];
  let waiting = '';

  for (const piece of clean.split(PAUSES)) {
    const joined = `${waiting} ${piece ?? ''}`.trim();
    // A piece with no amount ("চাল" in "চাল আর ডাল ১০০ টাকা") joins the next one.
    if (!parseSpokenEntry(joined)) {
      waiting = joined;
      continue;
    }
    segments.push(...splitAtTaka(joined));
    waiting = '';
  }
  if (waiting && segments.length) segments[segments.length - 1] += ` ${waiting}`;

  return segments.map(parseSpokenEntry).filter((e): e is SpokenEntry => e !== null);
}
