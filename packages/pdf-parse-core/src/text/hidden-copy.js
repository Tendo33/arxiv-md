// 图是从 Word 稿的整页里裁出来的（MDPI 常见）：裁掉的正文看不见，文字层还在，和真正的正文叠在一起，
// 读出来每句话都是两遍。找出只在图里用的字体写的、别处又有一模一样的那些行，去掉；图里自己的字不动。

const RUN = 4; // 连着几个词一样才算同一段话

const DRAFT_HEADER = /FOR PEER REVIEW|^\s*\d+ of \d+\s*$/; // 稿子自己的页眉

const family = (it) => (it.font || '').replace(/^[A-Z]{6}\+/, '').replace(/[-,].*$/, '');
const wordsOf = (text) => text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
const sameLine = (a, b) => Math.abs(a.y - b.y) < Math.min(a.size, b.size) * 0.3;
const overlap = (a, b) => Math.abs(a.y - b.y) < Math.max(a.size, b.size) * 0.9 && Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > a.size;

const runsOf = (words) => words.slice(0, Math.max(0, words.length - RUN + 1)).map((_, i) => words.slice(i, i + RUN).join(' '));

/** 一页里的文字片段连成行：[{ items, words }] */
function linesOf(items) {
  const lines = [];
  for (const it of items) {
    const line = lines.at(-1);
    if (line && sameLine(line.items.at(-1), it) && it.x >= line.items.at(-1).x) line.items.push(it); else lines.push({ items: [it] });
  }
  for (const line of lines) line.words = wordsOf(line.items.map((it) => it.str).join(''));
  return lines;
}

/**
 * @param {{ items: object[] }[]} pages
 * @returns {{ items: object[] }[]} 去掉看不见的那一份以后的各页；没有这种情形时原样返回
 */
export function withoutHiddenCopies(pages) {
  const used = new Map();
  for (const [n, page] of pages.entries()) for (const it of page.items || []) if (it.str?.trim()) used.set(family(it), (used.get(family(it)) || new Set()).add(n));
  const rare = new Set([...used].filter(([name, on]) => name && on.size <= pages.length * 0.4).map(([name]) => name));
  if (!rare.size) return pages;
  const isRare = (it) => rare.has(family(it));
  const words = pages.map((page) => wordsOf((page.items || []).filter((it) => !isRare(it)).map((it) => it.str).join(' ')));
  const real = words.map((list) => new Set(runsOf(list)));
  return pages.map((page, n) => {
    const items = page.items || [];
    const near = [real[n - 1], real[n], real[n + 1]].filter(Boolean); // 稿子的一页比印出来的长，会写到前后一页去
    const known = (run) => near.some((set) => set.has(run));
    const lines = linesOf(items.filter((it) => isRare(it) && it.str));
    // 只是引了同一句话的不算：看不见的那一份和正文叠在一起
    const plain = items.filter((it) => !isRare(it) && it.str?.trim());
    const covered = (line) => line.items.some((it) => it.str.trim() && plain.some((o) => overlap(it, o)));
    const long = new Set(lines.filter((line) => { const runs = runsOf(line.words); return runs.length > 1 && runs.filter(known).length >= runs.length * 0.6; }));
    if (![...long].some(covered)) return page;
    // 几个词的短行（小标题、表头）：整行在正文里有，又压在正文上
    const all = ` ${[words[n - 1], words[n], words[n + 1]].filter(Boolean).flat().join(' ')} `;
    const said = (line) => line.words.length > 0 && line.words.length < RUN + 2 && all.includes(` ${line.words.join(' ')} `);
    const copies = new Set(lines.filter((line) => long.has(line) || (said(line) && covered(line)) || DRAFT_HEADER.test(line.items.map((it) => it.str).join(''))));
    // 一段话的最后一行可能只剩一个词，压不到正文：紧接在去掉的那行下面、左边对齐的也是
    for (const [i, line] of lines.entries()) {
      const [above, first] = [lines[i - 1]?.items[0], line.items[0]];
      if (long.has(lines[i - 1]) && said(line) && Math.abs(first.x - above.x) < first.size * 2.5 && above.y - first.y > 0 && above.y - first.y < first.size * 1.8) copies.add(line);
    }
    const gone = new Set([...copies].flatMap((line) => line.items));
    return { ...page, items: items.filter((it) => !gone.has(it)) };
  });
}
