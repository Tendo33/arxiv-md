/**
 * 图里的字有一半是坐标轴上的刻度，去掉它们，剩下的才看得懂。
 * 刻度排成一行或一列，数值和位置成比例（对数轴是指数成比例）；柱子上标的 93.5、流程图里的 n = 24 不是这样，都留着。
 */
const NUMBER = /^[−–-]?(?:\d+(?:,\d{3})*(?:\.\d+)?|\.\d+)[%kKM]?$/;
const POWER = /^(?:[\d.]+\s?[×x·]\s?)?10(?:\s?<sup>\s*[−–-]?\d+\s*<\/sup>|[−–]\d+)?$/;
const MANY = 3;
/** 轴上写的是年份：说明数据是哪几年的，留着 */
const areYears = (numbers) => numbers.every(({ value }) => Number.isInteger(value) && value >= 1900 && value <= 2100);

const valueOf = (word) => parseFloat(word.replace(/,/g, '').replace(/[−–]/, '-'));

/** 一截字里的数，连同大约在哪：[{ seg, value, x, y }]；有别的字就是 null */
function numbersIn(seg) {
  const words = seg.text.trim().split(/\s+/);
  if (!words.every((word) => NUMBER.test(word))) return null;
  const wide = (seg.x1 - seg.x0) / seg.text.length;
  const digit = Math.min(wide, seg.size * 0.55); // 隔得远的两个数也在一截里：头尾的位置是准的，中间的按字数估
  let from = 0;
  return words.map((word, i) => {
    const at = seg.text.indexOf(word, from);
    from = at + word.length;
    const long = word.length * digit;
    const x0 = i === 0 ? seg.x0 : i === words.length - 1 ? seg.x1 - long : seg.x0 + at * wide;
    const x1 = i === words.length - 1 ? seg.x1 : x0 + long;
    return { seg, value: valueOf(word), x: (x0 + x1) / 2, x0, x1, y: seg.y };
  });
}

/** 数值和位置成比例的，至少三个 */
function onScale(list, place, close) {
  let best = [];
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      const [a, b] = [list[i], list[j]];
      const rate = (place(b) - place(a)) / (b.value - a.value);
      if (!Number.isFinite(rate) || Math.abs(place(b) - place(a)) < close * 2) continue;
      const fits = list.filter((o) => Math.abs(place(a) + (o.value - a.value) * rate - place(o)) <= close);
      if (fits.length > best.length && new Set(fits.map((o) => o.value)).size >= MANY) best = fits;
    }
  }
  return best;
}

/** 「0 2000 4000 … 0 2000 4000」：一截里每三个以上一段，差都相等 */
function inSteps(numbers) {
  let run = 1;
  for (let i = 1; i <= numbers.length; i += 1) {
    const step = numbers[i]?.value - numbers[i - 1].value;
    const same = i < numbers.length && step !== 0 && (run === 1 || Math.abs(step - (numbers[i - 1].value - numbers[i - 2].value)) < Math.abs(step) * 0.01);
    if (same) run += 1;
    else { if (run < MANY) return false; run = 1; }
  }
  return true;
}

/** @param {object[]} segs 一张图里的字 @returns {object[]} 去掉刻度和零碎标点以后的 */
export function withoutTicks(segs) {
  const ticks = new Set();
  const read = segs.map(numbersIn).filter(Boolean);
  for (const numbers of read) if (numbers.length >= MANY && inSteps(numbers) && !areYears(numbers)) numbers.forEach((n) => ticks.add(n));
  const all = read.flat();
  const sweep = (near, place, close) => {
    for (const start of all) {
      for (;;) { // 一行里并排几张图，就有几段
        if (ticks.has(start)) break;
        const fits = onScale(all.filter((o) => !ticks.has(o) && near(start, o)), place, close);
        if (!fits.length || areYears(fits)) break;
        fits.forEach((o) => ticks.add(o));
      }
    }
  };
  sweep((a, b) => Math.min(Math.abs(a.x0 - b.x0), Math.abs(a.x1 - b.x1), Math.abs(a.x - b.x)) < 1.5, (o) => o.y, 1.5);
  sweep((a, b) => Math.abs(a.y - b.y) < 1.5, (o) => o.x, 3);
  // 对数轴：一列或一行的「10」，指数在右上角，常常自成一截
  const powers = segs.filter((s) => POWER.test((s.shown || s.text).trim()));
  const line = (s) => powers.filter((o) => Math.abs(o.x0 - s.x0) < 3 || Math.abs(o.x1 - s.x1) < 3 || Math.abs(o.y - s.y) < 1.5);
  const logs = powers.filter((s) => line(s).length >= MANY);
  const isExponent = (s) => /^[−–-]?\d{1,2}$/.test(s.text.trim()) && logs.some((o) => s.x0 - o.x1 > -s.size && s.x0 - o.x1 < o.size && s.y - o.y > 0 && s.y - o.y < o.size);
  const gone = (s) => !/[\p{L}\p{N}]/u.test(s.text) || logs.includes(s) || isExponent(s);
  return segs.filter((s) => {
    const numbers = read.find(([n]) => n.seg === s);
    return !gone(s) && !(numbers && numbers.every((n) => ticks.has(n)));
  });
}

const WORD = /\p{L}{2}/u;
const plain = (word) => word.replace(/<[^>]*>/g, '');

/** 一样的词只写一次（六张小图，六个「Steps」）；流程图里两处「n = 24」是两件事，都留着。一个词也没有，就不用写 */
export function wordsOnce(words) {
  if (!words.some((word) => WORD.test(plain(word)))) return [];
  const seen = new Set();
  return words.filter((word) => {
    if (!WORD.test(plain(word)) || word.includes('=')) return true;
    return !seen.has(word) && seen.add(word);
  });
}
