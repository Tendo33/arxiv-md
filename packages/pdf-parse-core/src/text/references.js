// 参考文献在 PDF 里只是一行行字。这里看一份文献表是怎么分条的：「1.」「[1]」、没有点的「1」，
// 还是按姓名排、条与条之间空得大一点。

const MARKED = /^(?:\[(\d{1,4})\]|(\d{1,3})\.)(?:\s+|$)/;
const BARE = /^(\d{1,3})(?:\s+|$)/; // BMJ：「1 Afonso NM, …」
const AUTHOR = /^\p{Lu}[\p{L}’'‐-]+(?: \p{Lu}[\p{L}’'‐-]+)?,? (?:\p{Lu}\.|\p{Lu}{1,3}[,.]|\p{Lu}[\p{L}’'-]+,|and )|^\p{Lu}[\p{L}’'‐ -]+(?:\.| \((?=\d{4}[a-z]?\)\.)) ?(?:19|20)\d\d|^(?:[Vv]an|[Vv]on|[Dd]e|[Dd]el|[Dd]i)(?: (?:der|den|de|la))? \p{Lu}[\p{L}’'‐-]+, \p{Lu}\./u;

/** 开头的编号，没有就是 0 */
export const refNumber = (text, bare = false) => Number(text.match(MARKED)?.slice(1).find(Boolean) || (bare && text.match(BARE)?.[1]) || 0);

/** 写出来：「[12] Li E, …」，和正文里的 [12] 对得上；按姓名排的是列表 */
export function refEntry(text, number) {
  return number ? `[${number}] ${text.replace(MARKED.test(text) ? MARKED : BARE, '')}` : `- ${text}`;
}

/**
 * @param {{ text: string, y: number, size: number, col: string }[]} lines 从第一条文献开始的每一行
 * @returns {{ numbered: boolean, bare: boolean, gap: number }} gap：行距大过它就是下一条，0 表示条与条之间不空
 */
export function refStyle(lines) {
  const numbered = refNumber(lines[0].text) > 0;
  // 没有点的编号：要接连看到 1、2、3 才算
  let want = 1;
  if (!numbered && refNumber(lines[0].text, true) === 1) for (const s of lines) if (want < 4 && refNumber(s.text, true) === want) want += 1;
  const bare = want === 4;
  const gaps = [];
  for (let i = 1; i < lines.length; i += 1) {
    const [a, b] = [lines[i - 1], lines[i]];
    if (a.col === b.col && Math.abs(a.size - lines[0].size) < 0.5 && Math.abs(b.size - lines[0].size) < 0.5 && a.y > b.y && a.y - b.y < b.size * 3) gaps.push(a.y - b.y);
  }
  gaps.sort((a, b) => a - b);
  const line = gaps[Math.floor(gaps.length * 0.2)] || 0;
  const wide = gaps.filter((g) => g > line * 1.15).length;
  return { numbered: numbered || bare, bare, gap: !numbered && !bare && wide >= 4 && wide > gaps.length * 0.1 && wide < gaps.length * 0.6 ? line * 1.15 : 0 };
}

/**
 * 行首的编号 n 是下一条，还是折行的后半截（「29:667–」换行「85. doi: …」）：看后面先来的是哪个号。
 * @param {number} last 上一条的编号
 * @param {string} before 上一条到这里为止的字
 * @param {number[]} ahead 后面每一行开头的编号，没有就是 0
 */
export function isNextRef(n, last, before, ahead) {
  if (!last) return true;
  if (n === last + 1) return !/[\d.][–‐-]$|,$/.test(before) || ahead.find((m) => m === n || m === n + 1) !== n;
  const first = ahead.find((m) => m === last + 1 || m === n + 1);
  return first ? first !== last + 1 : n === 1 || (n > last && n <= last + 3);
}

/** 换了栏、换了页，量不出空了多少：上一条说完了，这一行又像是作者开头 */
export const startsLikeRef = (before, text) => /(?:[.)\d]|10\.\d{4,}\S*)$/.test(before) && AUTHOR.test(text);
