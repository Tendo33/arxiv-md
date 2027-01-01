/** 首页上出版社自己的话：收稿日期、版权、引用格式、通讯作者。印在边栏或页脚，读出来会插在正文中间 */

const DATE = String.raw`(?:\d{1,2}(?:st|nd|rd|th)?[ .]\p{L}{3,9}\.?,?[ .]\d{4}|\p{L}{3,9}\.? \d{1,2}(?:st|nd|rd|th)?,? \d{4}|\d{4}-\d\d-\d\d|\d{1,2}[./]\d{1,2}[./]\d{4})`;
const EVENT = String.raw`(?:(?:first |final )?(?:revised )?(?:version )?(?:received|submitted|revised|accepted|published|available)(?: (?:in|on|for))?(?: (?:final|revised|online|publication|form|version))*)`;
const GAP = String.raw`[\s/|;,.·•]*`;
const WHOLE = new RegExp(`^${GAP}(?:${EVENT}:? ?${DATE}${GAP})+(?:${EVENT}:?\\s*)?$`, 'iu');
const ONLY_DATE = new RegExp(`^${DATE}${GAP}$`, 'iu');
const OPEN_END = new RegExp(`${EVENT}:?\\s*$`, 'iu');
const EACH = new RegExp(`(${EVENT}):? ?(${DATE})`, 'giu');

const ORDER = ['received', 'submitted', 'revised', 'accepted', 'available', 'published'];
const stepOf = (name) => (/revised|final/i.test(name) ? 2 : ORDER.findIndex((word) => name.toLowerCase().startsWith(word)));

/** 整行都是收稿、接收、发表日期的行。lines 从正文里拿掉，text 放到最前面；JMIR 的日期和审稿人写在一句里，那句留在原处 */
export function historyOf(segs) {
  const lines = new Set();
  let open = null;
  for (const s of segs) {
    const text = s.text.trim();
    const rest = open && open.page === s.page && ONLY_DATE.test(text);
    open = null;
    if (s.table || !(rest || (WHOLE.test(text) && /^\p{Lu}/u.test(text)))) continue;
    lines.add(s);
    if (!rest && OPEN_END.test(text)) open = s;
  }
  const dates = new Map();
  const edited = lines.size ? -1 : segs.findLastIndex((s) => /^Edited by /.test(s.text));
  const said = edited < 0 ? [...lines] : segs.slice(edited, edited + 4);
  for (const [, event, date] of said.map((s) => s.text.trim()).join(' ').matchAll(EACH)) {
    const name = event[0].toUpperCase() + event.slice(1).toLowerCase();
    if (!dates.has(name)) dates.set(name, date);
  }
  // 只有一个日期的多半是别的东西（网页的发布日期）
  if (dates.size < 2 || ![...dates.keys()].some((n) => /received|submitted/i.test(n))) return { lines: new Set(), text: '' };
  return { lines, text: [...dates].sort(([a], [b]) => stepOf(a) - stepOf(b)).map(([name, date]) => `${name} ${date}`).join(' · ') };
}

const NOTICE = /^(\W*(©|\(c\) ?(19|20)\d\d|copyright\b|to cite\b|citation:|cite this|how to cite|academic editors?\b|(edited|reviewed) by\b|(\p{L}+ )?correspond(ence|ing author)\b|e-?mail\b|prepublication history|additional supplemental|open access\b|this (is an open|article is (an open|licensed|distributed))|licensee\b|for numbered affiliations|these authors (contributed|share)|equal contribution|contributed equally|full list of author)|.{0,80}\b(19|20)\d\d[,;][^a-z]{0,25}https?:\/\/(dx\.)?doi\.org\/\S+$|[^.]{0,120}\b(contributed equally|(joint|co-?)[- ]?(first|senior) authors?)\b)/iu;
const isNotice = (b) => NOTICE.test(b.text.replace(/\*\*|<\/?su[bp]>/g, ''));

/** 首页上夹在摘要、引言里的版权、引用格式、通讯作者：从 blocks 里拿掉并返回。引言里的连紧挨着它们的小字一起拿 */
export function takeNotices(blocks, body) {
  const intro = blocks.findIndex((b) => b.type === 'heading' && b.from?.page === 0 && /^([\dIVX]+[.\s]+)?(introduction|background)$/i.test(b.text));
  const small = (b) => b.type === 'paragraph' && b.first.page === 0 && b.last.page === 0 && b.last.size < body - 0.4;
  const taken = new Set();
  for (let i = 0; i < blocks.length; i++) {
    if (!small(blocks[i])) continue;
    if (intro < 0 || i < intro) { if (isNotice(blocks[i])) taken.add(blocks[i]); continue; }
    let end = i;
    while (end < blocks.length && small(blocks[end])) end += 1;
    const run = blocks.slice(i, end);
    if (run.some(isNotice)) run.forEach((b) => taken.add(b));
    i = end;
  }
  blocks.splice(0, blocks.length, ...blocks.filter((b) => !taken.has(b)));
  return [...taken];
}

/** 放到参考文献前面，自成一节 */
export function putNotices(blocks, notices, isRefs) {
  if (!notices.length) return;
  const refs = blocks.findLastIndex((b) => b.type === 'heading' && isRefs(b.text));
  blocks.splice(refs < 0 ? blocks.length : refs, 0, { type: 'heading', level: 2, text: 'Article information', back: true }, ...notices);
}
