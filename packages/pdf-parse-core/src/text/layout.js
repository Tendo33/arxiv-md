// PDF 文字层 → Markdown（「快速解析」，不经过任何第三方服务）。纯函数，输入是 pdf.js 取出的文字片段：
//   pages: [{ width, height, items: [{ str, x, y, w, size, bold, font }] }]   （y 从页面底部往上量，同 PDF 坐标）
// 步骤：同一行的片段拼成行段（中间空得很开就拆成两段）→ 判断单栏 / 双栏，按阅读顺序排 → 去掉每页重复的页眉页脚和页码
//   → 按字号、字体和编号认出标题 → 按行距和首行缩进分段、接上断词 → 图注、列表、参考文献单独处理
//   → 被图、脚注、换页隔开的半段话接回去。
// 表格按列还原（tables.js）；单独成行的公式按位置拼成「(a + b)/c」这样的文字（math-lines.js），写明在 PDF 第几页。要版面完整请用 PaddleOCR 解析。

import { withAccents } from './accents.js';
import { MATH_FONT, findFormulas } from './formulas.js';
import { MAYBE_HYPHEN } from './cells.js';
import { withoutHiddenCopies } from './hidden-copy.js';
import { historyOf, putNotices, takeNotices } from './front.js';
import { closeLinks, joinUrl, urlGoesOn } from './links.js';
import { withFractions } from './math-lines.js';
import { bareUrls, linksOfRefs, mendUrls, plainTail, withLinks } from './ref-links.js';
import { isNextRef, refEntry, refNumber, refStyle, startsLikeRef } from './references.js';
import { wordsInFigures } from './figures.js';
import { withoutTicks, wordsOnce } from './ticks.js';
import { longRules } from './rules.js';
import { scripted } from './scripts.js';
import { readable, shownOnly } from './symbols.js';
import { findTables, splitNotes, tableMarkdown } from './tables.js';
import { linkWords } from './word-links.js';

const HEADING_MAX_CHARS = 120;
const WRAPPED_MAX_CHARS = 200; // 折成几行的标题
const REF_HEADING = /^(references?|bibliography|literature cited|works cited|参考文献)$/i;
const CAPTION = /^(fig(?:ure)?\.?|table|extended data fig(?:ure)?\.?|supplementary fig(?:ure)?\.?)\s*((?:S|[A-Z]\.?)?\d+(?:\.\d+)*[A-Za-z]?|[IVX]+(?![A-Za-z]))\s*[.:|]?/i;
const ONLY_NAME = /^(?:fig(?:ure)?\.?|scheme)\s*(?:S|[A-Z]\.?)?\d+[A-Za-z]?[.:]?$/i;
/** 「Table 10 | …」「Figure 2: …」：一看就是图注，不管上一段说完没有 */
const LABELED = /^(?:fig(?:ure)?\.?|table)\s*(?:S|[A-Z]\.?)?\d+(?:\.\d+)*\s*[:|]\s*\S/i;
/** 「Table 2 shows …」刚好在行首：是一句话，不是表注 */
const SENTENCE = /^\S+ \S+ (shows?|lists?|presents?|reports?|summari[sz]es|gives?|provides?|compares?|illustrates?|depicts?|displays?|contains?|demonstrates?|describes?|includes?|outlines?|indicates?|highlights?|details|and|is|are|in|we)\b/i;
const NUMBERED_HEADING = /^((?:\d+\.)*\d+)\.?\s+((?:[A-Z]|[a-z]{1,2}[A-Z])(?:[^.!?]|\.(?=\d)){1,100})$/; // 「3.3 fMRI-NF …」「2.1 mRNA …」也算
const DEEP_NUMBER = /^\d+\.\d+\.\d+(\.\d+)*\.?\s/;
/** 和正文同一行的小标题：「2.2.1 Toxicokinetics. The …」 */
const RUN_IN = /^\d+(\.\d+)+\.?\s+\p{Lu}/u;
const BARRED_NUMBER = /^((?:\d+\.)*\d+)\s*\|\s*(?=\p{L})/u;
const LETTERED_HEADING = /^((?:[A-Z]|S\d+)(?:\.\d+)*)\.?\s+([A-Z](?:[^.!?]|\.(?=\d)){3,100})\.?$/; // 附录：A.1 …
const KNOWN_HEADING = /^(abstract|introduction|background|results?|discussion|conclusions?|methods?|materials and methods|methods and materials|experimental( section| procedures)?|acknowledge?ments?|funding|author contributions|competing interests|conflicts? of interest|data availability|code availability|supplementary (information|material)|references?|bibliography)$/i;

/** 摘要里的小标题，后面接着写正文。带冒号的不看是什么词；不带的（BMJ）要是这些词 */
const ABSTRACT_LEAD = /^(abstract|introduction|background|context|importance|rationale|(aims?|objectives?|purposes?|goals?)( and [a-z]+)?|(background|study) and [a-z]+|(study )?design(,? (and )?[a-z]+)*|settings?( and [a-z]+)?|participants?( and [a-z]+)?|patients( and [a-z]+)?|interventions?|(primary and secondary |main |primary )?outcomes?( and measures| measures?)?|(materials? and )?methods?( and [a-z]+)?|results?|findings|discussion|conclusions?( and [a-z]+)?|interpretation|ethics and dissemination|(clinical )?trial registration( number)?|(prospero |study )?registration( number)?|protocol version|keywords?)$/i;
const isAbstractLead = (s) => Boolean(s.lead) && !CAPTION.test(s.lead) && (/\p{L}:$/u.test(s.lead) || (s.page <= 1 && ABSTRACT_LEAD.test(s.lead)));

/** 正文之后的小节：和一级标题同级，字号小也不归到结论、讨论下面 */
const BACK_HEADING = /^(declarations?|author (affiliations?|details)|orcid ids?|peer review|ethical (statement|approval and consent to participate)|(human )?ethics( approval)? and (informed )?consent to participate( declarations?)?|consent to publish|additional information|supporting information|supplementary (information|materials?)|abbreviations|publisher[’']s note|author disclaimer|(data|code)( and (data|code|materials?))? availability( statement)?|availability of data and materials?|authors?[’']? contributions?|ethics( approval)?( statement)?|ethical approval|consent( for publication| to participate)?|(institutional review board|informed consent|transparency) statement|(declaration of )?(competing|conflicting) interests?|disclosures?|funding( information| statement)?|clinical trial number|(electronic )?supplementary material|declaration of (generative )?AI( and AI-assisted technologies)?.*)$/i;
/** 只有和内容同一行时才认的（BMJ、MDPI 文末的声明）：单独成行的别处已经认了 */
const RUN_IN_BACK = /^(correction notice|collaborators|(map )?disclaimer|contributors|provenance and peer review|patient consent for publication|patient and public involvement( statement)?|supplemental material|supplementary materials?|open access|author note|acknowledge?ments?|conflicts? of interests?)$/i;
/** 文献、致谢和上面这些，字号常常小，永远是一级 */
const isBack = (text) => BACK_HEADING.test(text) || REF_HEADING.test(text) || /^(acknowledge?ments?|conflicts? of interests?)$/i.test(text);

/** 作者名单：名字后面带单位编号，用逗号、& 或间隔号隔开 */
const NAMES = /\p{Ll}\d+(,\s?\d+)*[*∗†‡]*\s*(,|&|·|$)/u;
const isNames = (text) => NAMES.test(text) && /[,&·]/.test(text) && !/^\d/.test(text) && !/\p{Ll}{3,} \p{Ll}{3,}/u.test(text);

/** 和正文一样大的作者名单：「Qing Hu1,2 | Bingkuan Zhu4 | …」，里面没有连着的三个小写单词 */
const isAuthors = (text) => /\p{Lu}[\p{L}.’'‐-]*\p{Ll}\d+(,\s?\d+)*[*∗†‡]*\s*([|,·&]|$|\p{Lu})/u.test(text) && !/^\d/.test(text) && !/(^|\s)\p{Ll}{2,} \p{Ll}{2,} \p{Ll}{2,}/u.test(text);

const AFTER_REFS = /^(appendix|appendices|annex|supplement(ary|al)?|supporting information|附录|补充材料)(?![a-z])/i;

const round = (n) => Math.round(n * 2) / 2;

/** 像一句标题：以大写字母、数字或汉字开头，大半是字母，没有等号。公式行的字号常比正文大，不看这个就会当成标题 */
export function looksLikeHeading(text) {
  const t = text.replace(/^(\d+\.)*\d+\.?\s+(?=\p{L}{2})/u, '').replace(/\s/g, '');
  const letters = (t.match(/\p{L}/gu) || []).length;
  return /^([\p{Lu}\d§\u4e00-\u9fff]|\p{Ll}{1,2}\p{Lu}{2})/u.test(t) && (letters > 3 || /^(\p{Lu}+|[\u4e00-\u9fff]+|\p{Lu}\p{Ll}+)$/u.test(t)) && letters >= t.length * 0.6 && !/[=<>∫∑√∂±≤≥≈∈→^{}|]/.test(t) && /[A-Za-z\u00c0-\u024f\u0370-\u04ff]{3}|[\u4e00-\u9fff]{2}/.test(text);
}

const inked = (s) => s.replace(/\s/g, '').length;

/** 字数最多的那个值：字号（行里夹着一个大号的求和、积分号时不算大字）、字体、基线（行里有上标时不算高） */
function mostly(parts, of) {
  const by = new Map();
  for (const p of parts) by.set(of(p), (by.get(of(p)) || 0) + inked(p.str));
  return [...by].sort((a, b) => b[1] - a[1] || (b[0] > a[0] ? 1 : -1))[0];
}

/** 首页左边一条窄边栏（引用格式、收稿日期）、右边是正文的版面（PLOS、Frontiers）：正文的左边线。没有就是 0。
 * 边栏右边又分两栏的（BMJ Open 首页），还有右栏的左边线 */
function sideEdge(items, width, first) {
  const starts = new Map();
  for (const it of items) if (it.str.trim()) { const x = Math.round(it.x); starts.set(x, (starts.get(x) || 0) + 1); }
  const near = (x) => (starts.get(x - 1) || 0) + (starts.get(x) || 0) + (starts.get(x + 1) || 0);
  const [edge] = [...starts.keys()].filter((x) => x > width * 0.2 && x < width * 0.42 && near(x) >= 12).sort((a, b) => near(b) - near(a) || a - b);
  if (!edge) return { edge: 0, split: 0 };
  const text = items.filter((it) => it.str.trim());
  const beside = text.filter((it) => it.x + (it.w || 0) < edge - 3).length;
  const across = text.filter((it) => it.x < edge - 5 && it.x + (it.w || 0) > edge + 5).length;
  const wide = text.filter((it) => Math.abs(it.x - edge) < 2 && it.w > width * 0.4).length;
  if (beside < 8 || across >= beside * 0.5) return { edge: 0, split: 0 };
  if (wide >= 8) return { edge, split: 0 };
  if (!first) return { edge: 0, split: 0 };
  // 右栏最左的那条线：要点的箭头、下面的正文各缩进一点。标题和作者字大，横跨两栏，不算
  const usual = mostly(text, (it) => round(it.size))[0];
  const body = text.filter((it) => it.size <= usual * 1.15);
  const split = [...starts.keys()].filter((x) => x > width * 0.5 && x < width * 0.72 && near(x) >= 3).sort((a, b) => a - b).find((x) => {
    const lines = body.filter((it) => it.x > x - 2 && it.x < x + 24).length;
    return lines >= 8 && body.filter((it) => it.x < x - 5 && it.x + (it.w || 0) > x + 5).length < lines * 0.25;
  }) || 0;
  return { edge: split && edge, split };
}

/** 一行开头的粗体小标题（「Contributions We propose…」）：后面接着正文。整行粗体的不算 */
function boldLead(parts) {
  const lead = (own) => {
    let n = 0;
    while (n < parts.length && (own(parts[n]) || !parts[n].str.trim())) n += 1;
    const text = parts.slice(0, n).map((p) => p.str).join('').replace(/\s+/g, ' ').trim().replace(/::$/, ':');
    return n < parts.length && text.length <= 80 && looksLikeHeading(text.replace(/:$/, '')) ? text : '';
  };
  const bold = lead((p) => p.bold);
  if (bold) return bold;
  // 字体名看不出粗细（AdvTT2c8ce45a）：「Methods:」和后面的字不是同一种字体
  const font = parts.find((p) => p.str.trim())?.font;
  const other = font ? lead((p) => p.font === font) : '';
  return /:$/.test(other) && ABSTRACT_LEAD.test(other.slice(0, -1)) ? other : '';
}

const MARK = /^\s*(?:[a-z]|\d{1,2}|[*∗†‡§¶]{1,3})(?:\s*,\s*(?:[a-z]|\d{1,2}))*\s*$/;

/** 紧贴着一个大一点的字、又比它高的小标记：不自己定行，跟着那个字走。[标记, 那个字] */
function anchored(items) {
  const big = items.filter((it) => it.str.trim());
  return new Map(big.filter((it) => MARK.test(it.str)).map((it) => [it, big.find((o) => {
    const up = (it.y - o.y) / o.size;
    return o.size > it.size * 1.1 && up > 0.2 && up < 0.6 && !MARK.test(o.str) && (Math.abs(o.x - it.x - (it.w || 0)) < o.size * 0.15 || Math.abs(it.x - o.x - (o.w || 0)) < o.size * 0.15);
  })]).filter(([, o]) => o));
}

/** 表格注释的字母、作者单位的编号抬得太高，或者和字之间隔着一段空白，会自成一行：接回右下方紧挨着的那一行 */
function withMarks(lines) {
  const alone = lines.filter((l) => l.items.some((it) => it.str.trim()) && l.items.every((it) => !it.str.trim() || MARK.test(it.str)));
  for (const line of alone) {
    for (const it of line.items.filter((o) => o.str.trim())) {
      const end = it.x + (it.w || 0);
      const own = lines.find((l) => !alone.includes(l) && l.y < it.y - l.size * 0.2 && l.y > it.y - l.size * 0.6
        && l.items.some((o) => o.str.trim() && o.size > it.size && o.x > end - 1 && o.x - end < o.size * 1.5)
        && !l.items.some((o) => o.str.trim() && o.x < it.x && o.x + (o.w || 0) > it.x - o.size * 1.5));
      if (own) { own.items.push(it); line.items = line.items.filter((o) => o !== it); }
    }
  }
  return lines.filter((l) => l.items.length);
}

/** 同一页的片段 → 一行一行（不分栏） */
function linesOf(items) {
  // 上标、下标、行内的小分数：先排好正常大小的字，再把小字放回离它最近的那一行，不然会自成一行，把一段话切开
  const usual = items.length ? mostly(items, (it) => round(it.size))[0] : 0;
  const small = (it) => it.size < usual * 0.8;
  const marks = anchored(items);
  const sorted = items.filter((it) => !small(it) && !marks.has(it)).sort((a, b) => !a.str.trim() - !b.str.trim() || (b.y - a.y) || (a.x - b.x)); // 空白排在后面：它跟着字走，不定行
  const lines = [];
  for (const it of sorted) {
    const line = lines.find((l) => Math.abs(l.y - it.y) <= Math.max(l.size, it.size) * 0.45);
    if (line) { line.items.push(it); line.size = Math.max(line.size, it.size); } else lines.push({ y: it.y, size: it.size, items: [it] });
  }
  for (const [it, by] of marks) if (!small(it)) lines.find((l) => l.items.includes(by))?.items.push(it);
  const alone = [];
  for (const it of items.filter(small).sort((a, b) => a.x - b.x)) {
    const near = lines.filter((l) => l.size > it.size && Math.abs(l.y - it.y) <= l.size * 0.6 && l.items.some((o) => it.x - (o.x + (o.w || 0)) < l.size * 0.8 && o.x - (it.x + (it.w || 0)) < l.size * 0.8))
      .sort((a, b) => Math.abs(a.y - it.y) - Math.abs(b.y - it.y))[0];
    if (near) near.items.push(it); else alone.push(it);
  }
  for (const it of alone.sort((a, b) => (b.y - a.y) || (a.x - b.x))) {
    const line = lines.find((l) => l.small && Math.abs(l.y - it.y) <= Math.max(l.size, it.size) * 0.45);
    if (line) { line.items.push(it); line.size = Math.max(line.size, it.size); } else lines.push({ y: it.y, size: it.size, items: [it], small: true });
  }
  return withMarks(lines);
}

const HYPHEN_END = /[\p{L}\p{N})][-‐–]$/u;
const SHARED_HEAD = /^(and|or|to|versus|vs|nor|und|oder|et|ou|y|e|as|but|than|through)(?![\p{L}-])/iu; // pre- and post-、low- to middle-income

/**
 * 「Model- based」：排版软件在连字符后面另起一个片段，片段开头带一个空格，或者中间夹一个很窄的空片段。
 * 去掉这种空格；「pre- and post-」「smoking- or」里的是真空格，留着
 */
function closeHyphens(page) {
  const items = [];
  const all = page.items || [];
  for (let i = 0; i < all.length; i += 1) {
    const it = all[i];
    const prev = items.at(-1);
    const gapTo = (o) => (Math.abs(o.y - prev.y) < prev.size * 0.1 ? Math.abs(o.x - prev.x - (prev.w || 0)) / prev.size : Infinity);
    if (it?.str && HYPHEN_END.test(prev?.str || '')) {
      if (!it.str.trim() && all[i + 1]?.str?.trim() && gapTo(all[i + 1]) < 0.15) continue;
      if (/^\s+[\p{L}\p{N}]/u.test(it.str) && gapTo(it) < 0.05 && !SHARED_HEAD.test(it.str.trim())) { items.push({ ...it, str: it.str.trimStart() }); continue; }
    }
    items.push(it);
  }
  return { ...page, items };
}

/**
 * 同一页的片段 → 行段：y 相近的放一行；行内两个片段之间空隙超过 2.5 个字宽就拆开。
 * 双栏之间的空隙常常不到 2.5 个字宽（会议论文约 2 个字宽）：空隙跨过页面中线、又超过 1 个字宽时也拆开
 */
export function segmentsOfPage(page) {
  const mid = (page.width || 0) / 2;
  const items = withFractions((page.items || []).filter((it) => it && typeof it.str === 'string' && it.str.length && it.size > 0), page.rules);
  const lines = linesOf(items);
  const { edge, split } = sideEdge(items, page.width || 0, page.number === 1);
  const segs = [];
  for (const line of lines) {
    const its = line.items.sort((a, b) => a.x - b.x);
    let cur = null;
    for (const it of its) {
      const gap = cur ? it.x - cur.x1 : 0;
      const em = cur ? Math.max(cur.size, it.size) : 0;
      // 左栏的正文旁边是右栏的大标题：按小的那个字号算，不然标题会插进左栏的句子里
      const acrossMiddle = cur && mid && cur.x1 <= mid + em && it.x >= mid - em && gap > Math.min(cur.size, it.size);
      const goesOn = /^\s*,/.test(it.str); // 逗号开头的接着左边：作者名单跨过中线
      if (!cur || gap > em * 2.5 || (!goesOn && (acrossMiddle || (edge && it.x > edge - 2 && cur.x1 < edge && gap > em * 0.8 && !/^\d{1,3}\.$/.test(cur.parts.map((p) => p.str).join('').trim())) || (split && it.x > split - 2 && cur.x1 < split && gap > em * 0.8)))) {
        if (cur) segs.push(cur);
        cur = { x0: it.x, x1: it.x + (it.w || 0), y: line.y, size: it.size, parts: [it], chars: 0, boldChars: 0 };
      } else {
        cur.x1 = Math.max(cur.x1, it.x + (it.w || 0));
        cur.size = Math.max(cur.size, it.size);
        cur.parts.push(it);
      }
    }
    if (cur) segs.push(cur);
  }
  for (const s of segs) {
    let text = '';
    let prevEnd = null;
    for (const p of s.parts) {
      // 片段之间有空隙、两边又都没有空格时补一个空格
      if (prevEnd !== null && p.x - prevEnd > p.size * 0.15 && !/\s$/.test(text) && !/^\s/.test(p.str)) text += ' ';
      text += p.str;
      prevEnd = p.x + (p.w || 0);
      const n = p.str.replace(/\s/g, '').length;
      s.chars += n;
      if (p.bold) s.boldChars += n;
    }
    s.text = shownOnly(text).replace(/\s+/g, ' ').trim();
    [s.size] = mostly(s.parts, (p) => round(p.size));
    [s.y] = mostly(s.parts, (p) => p.y);
    s.bold = s.chars > 0 && s.boldChars / s.chars > 0.6;
    const [font, n] = mostly(s.parts, (p) => p.font || '');
    s.font = n >= s.chars * 0.9 ? font : '';
    s.boldStart = !s.bold && Boolean(s.parts.find((p) => p.str.trim())?.bold);
    s.lead = boldLead(s.parts);
    // 判断用 text，写出来用 shown（带上标、下标）
    s.shown = scripted(s.parts.map((p) => (p.shown ? { ...p, str: p.shown } : p)), s);
    s.glyphs = s.parts.flatMap((p) => p.from || p);
    s.math = s.glyphs.reduce((m, p) => m + (MATH_FONT.test(p.font || '') ? inked(p.str) : 0), 0) / Math.max(1, s.chars);
    delete s.parts;
  }
  const kept = segs.filter((s) => s.text);
  kept.edge = edge;
  kept.split = split;
  return kept;
}

const FEW_LINES = 2;

/**
 * 阅读顺序：双栏页面按「横跨两栏的行」切成若干带，每带先左栏后右栏；单栏页面从上到下。
 * 双栏的判断：左右两半各有不少行段，横跨中线的行段很少。
 */
export function orderSegments(segs, width, columns = null) {
  if (segs.edge) { // 边栏放在这一带正文的后面
    const main = (s) => s.x0 >= segs.edge - 3;
    const down = (a, b) => (b.y - a.y) || (a.x0 - b.x0);
    const across = segs.filter((s) => !main(s) && s.x1 > segs.edge + 5).sort(down);
    const ordered = [];
    let top = Infinity;
    // 边栏右边还分两栏：先左后右，横跨两栏的行把它们隔开
    const inColumns = (list) => {
      if (!segs.split) return list;
      const out = [];
      let band = [];
      const flush = () => {
        const text = [...band.filter((s) => s.x0 < segs.split - 3), ...band.filter((s) => s.x0 >= segs.split - 3)];
        // 右栏顶上的方框（「Strengths and limitations of this study」，缩进一点）：挪到引言前面，不插在一句话中间
        const from = text.findIndex((s) => s.x0 >= segs.split - 3);
        const end = text.findIndex((s, i) => i > from && s.x0 < segs.split + 4);
        if (from > 0 && text[from].x0 > segs.split + 4 && text[from].bold) {
          const box = text.splice(from, (end < 0 ? text.length : end) - from);
          for (const s of box) Object.assign(s, { box: true, text: s.text.replace(/^⇒/, '•'), shown: s.shown.replace(/^⇒/, '•') });
          const intro = text.findIndex((s) => /^introduction$/i.test(s.text));
          text.splice(intro < 0 ? text.length : intro, 0, ...box);
        }
        out.push(...text);
        band = [];
      };
      for (const s of list) if (s.x0 < segs.split - 3 && s.x1 > segs.split + 5) { flush(); out.push(s); } else band.push(s);
      flush();
      return out;
    };
    for (const y of [...across.map((s) => s.y), -Infinity]) {
      const band = segs.filter((s) => s.y < top && s.y > y && !across.includes(s)).sort(down);
      ordered.push(...inColumns(band.filter(main)), ...band.filter((s) => !main(s)), ...across.filter((s) => s.y === y && !ordered.includes(s)));
      top = y;
    }
    return { segs: ordered, twoCol: false, edge: segs.edge, split: segs.split };
  }
  const mid = width / 2;
  const spans = (s) => s.x0 < mid - width * 0.03 && s.x1 > mid + width * 0.03;
  const left = segs.filter((s) => s.x1 <= mid + width * 0.03);
  const right = segs.filter((s) => s.x0 >= mid - width * 0.03);
  const spanning = segs.filter(spans);
  const twoCol = left.length >= 5 && right.length >= 5 && spanning.length < (left.length + right.length) * 0.25;
  const byY = (a, b) => (b.y - a.y) || (a.x0 - b.x0);
  const onLeft = (s) => s.x0 < mid - width * 0.03 || s.x1 <= mid + width * 0.03;
  // 通栏的摘要、宽表下面又分两栏的页：整页看不像双栏，一带一带地看，左右各有几行排满一栏的正文才算
  const line = (s) => s.x1 - s.x0 > width * 0.33;
  const inTwo = (band) => {
    const ys = band.filter((s) => line(s) && !onLeft(s)).map((s) => s.y);
    const [top, end] = [Math.max(...ys), Math.min(...ys)];
    return ys.length >= FEW_LINES && band.filter((s) => line(s) && onLeft(s) && s.y <= top + s.size && s.y >= end - s.size).length >= FEW_LINES ? top : 0;
  };
  // 只有几行的页（最后一页常这样）：左右各有两行以上，都从这一篇两栏各自的左边线开始
  const starts = (list, x) => list.filter((s) => Math.abs(s.x0 - x) < 2).length >= 2;
  const fewInTwo = (list) => (columns && starts(list.filter(onLeft), columns[0]) && starts(list.filter((s) => !onLeft(s)), columns[1]) ? Infinity : 0);
  const out = [];
  let band = [];
  const flush = () => {
    const top = twoCol ? 0 : inTwo(band) || fewInTwo(band);
    if (twoCol || top) {
      if (top) for (const s of band) s.two = s.y <= top + s.size * 3;
      out.push(...band.filter(onLeft).sort(byY), ...band.filter((s) => !onLeft(s)).sort(byY));
    } else out.push(...band);
    band = [];
  };
  for (const s of segs.slice().sort(byY)) {
    if (spans(s)) { flush(); out.push(s); } else band.push(s);
  }
  flush();
  return { segs: out, twoCol };
}

/**
 * 参考文献排在双栏页面的下半截（Frontiers）：上半截先左后右读完，再读下半截。
 * 看得出来的标志：右栏在「References」以下的字和第一条文献一样小，以上没有这么小的字
 */
function inReadingOrder(segs, width, columns) {
  const ordered = orderSegments(segs, width, columns);
  const head = ordered.twoCol && segs.find((s) => REF_HEADING.test(s.text) && s.x1 < width / 2);
  const first = head && ordered.segs[ordered.segs.indexOf(head) + 1];
  if (!first || first.size >= head.size) return ordered;
  const right = segs.filter((s) => s.x0 >= width * 0.47);
  const above = right.filter((s) => s.y > head.y + head.size);
  const below = right.filter((s) => !above.includes(s));
  const same = (s) => Math.abs(s.size - first.size) < 0.5;
  // 标题下面左右各只剩一两行：右边开头是「2.」也算
  const goesOn = refNumber(first.text) && below.some((s) => same(s) && refNumber(s.text) > refNumber(first.text));
  if (above.filter((s) => !same(s)).length < above.length * 0.8 || !above.length || (!goesOn && below.filter(same).length < Math.max(3, below.length * 0.7))) return ordered;
  const part = (list) => orderSegments(list, width).segs;
  return { segs: [...part(segs.filter((s) => s.y > head.y + head.size)), ...part(segs.filter((s) => s.y <= head.y + head.size))], twoCol: true };
}

/** 多数页分两栏的论文：两栏的左边线各在哪 */
function columnStarts(pages) {
  const two = pages.filter((p) => p.twoCol);
  if (two.length < 2 || two.length < pages.length * 0.5) return null;
  const most = (list) => { const n = new Map(); for (const s of list) n.set(Math.round(s.x0), (n.get(Math.round(s.x0)) || 0) + s.chars); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0]; };
  const half = two[0].width * 0.47;
  const segs = two.flatMap((p) => p.segs);
  return [most(segs.filter((s) => s.x0 < half)), most(segs.filter((s) => s.x0 >= half))];
}

/** 页眉页脚：页面最上 / 最下 8% 里、在至少 40% 的页面上重复出现（数字不计）的行段，以及单独的页码 */
export function repeatedMarginLines(pages) {
  if (pages.length < 3) return new Set();
  const count = new Map();
  for (const p of pages) {
    const seen = new Set();
    for (const s of p.segs) {
      if (s.y < p.height * 0.92 && s.y > p.height * 0.08) continue;
      const key = s.text.replace(/\d+/g, '#').toLowerCase();
      if (!seen.has(key)) { seen.add(key); count.set(key, (count.get(key) || 0) + 1); }
    }
  }
  return new Set([...count].filter(([, n]) => n >= Math.max(2, pages.length * 0.4)).map(([k]) => k));
}

/** 正文字号：按字数加权的众数。参考文献印得小，条数多时字数会超过正文，所以只看「References」之前 */
export function bodySize(segs) {
  const refs = segs.findLastIndex((s) => REF_HEADING.test(s.text || ''));
  const before = segs.slice(0, Math.max(0, refs));
  const chars = (list) => list.reduce((n, s) => n + s.chars, 0);
  const w = new Map();
  for (const s of chars(before) > chars(segs) * 0.2 ? before : segs) w.set(round(s.size), (w.get(round(s.size)) || 0) + s.chars);
  let best = 10;
  let max = -1;
  for (const [size, n] of w) if (n > max) { max = n; best = size; }
  return best;
}

function headingLevel(s, body, sizes) {
  if (s.box) return 3;
  const num = s.text.match(NUMBERED_HEADING);
  if (num) return Math.min(4, 1 + num[1].split('.').length);
  const appendix = s.text.match(LETTERED_HEADING);
  if (appendix && s.bold) return Math.min(4, 1 + appendix[1].split('.').length);
  // 不编号的常见节名（Abstract、References…）和一级编号节同级
  const name = s.text.replace(/[:.]$/, '');
  if (KNOWN_HEADING.test(name) || BACK_HEADING.test(name)) return 2;
  const deep = s.text.match(/^\d+(\.\d+)+(?=\.?\s)/);
  if (deep) return Math.min(4, 1 + deep[0].split('.').length);
  const idx = sizes.findIndex((x) => x <= round(s.size));
  return Math.min(4, 2 + Math.max(0, idx));
}

/** 同一栏里紧挨着的上一行 / 下一行（双栏页面上按阅读顺序的前一段可能在另一栏） */
const sameColumn = (a, b, width) => a && b && a.page === b.page && Math.abs(a.x0 - b.x0) < width * 0.2;

/** 折成几行的斜体、粗体不一定是标题：引语、作者单位 */
const isSentence = ({ text: t, bold }) => (!bold && (/^\d+\.\s/.test(t) || /[.?!…]\s*\([^)]*\)$/.test(t))) || /\p{Ll}{3}[.?!]\s+\p{Lu}/u.test(t.replace(/^[\d.]+\s*/, '')) || /(Department|School|University|Hospital|Institute|College)\b.*,.*,/i.test(t);

const family = (name) => name.split('-')[0];
const ENDED = /[.?!:;)\]”"’]$/;

/** 和正文差不多大、只换了字体的小标题：自成一行，上一段已经说完，下一行是正文 */
function isStyledHeading(s, { body, font, styles, full }, prev, next, after, width) {
  const end = s.end ?? s.y; // 折行的标题：最后一行的高度
  const t = s.text;
  if (!font || !s.font || (s.page === 0 && isNames(t)) || s.font === font || s.size < body * 0.85 || t.length > (s.end ? WRAPPED_MAX_CHARS : 100) || /[.,;:]$/.test(t)) return false;
  if (!s.bold && styles.get(styleOf(s)) < 2) return false;
  const close = (a, b) => sameColumn(a, b, width) && a.y > b.y && a.y - b.y < s.size * 1.6 && styleOf(a) === styleOf(b);
  if ((close(prev, s) && !prev.heading) || (close({ ...s, y: end }, next) && close(next, after))) return false; // 整段都是粗体（有的期刊的摘要）
  if (next?.boldStart && full && !ENDED.test(t) && end - next.y < s.size * 1.6) return false; // 粗体的引语换了行，后面接着正文
  if (!sameColumn(s, next, width) || end - next.y > s.size * 3 || end <= next.y) return false;
  if (sameColumn(prev, s, width) && prev.y - s.y < s.size * 1.6 && prev.font === font && !ENDED.test(prev.text)) return false;
  const text = next.font === font || (!next.font && !next.bold) || (!next.bold && family(next.font) === family(font)); // 列表有时用细一号的同一种字体
  return (text && Math.abs(next.size - body) < 0.75 && /^[\p{Lu}\d“"(•►]/u.test(next.text))
    || (s.bold && !next.bold && next.font && !text && next.size <= s.size && after?.font === font && !ENDED.test(next.text) && next.text.length < 80 && looksLikeHeading(next.text)) // 下面紧跟着一个不加粗的小一级标题（BMJ）
    || (next.bold && next.size <= s.size && next.font !== font && looksLikeHeading(next.text));
}

function isHeading(s, body, prev, next, width, leading) {
  const t = s.text;
  const end = s.end ?? s.y;
  if (t.length > (s.end ? WRAPPED_MAX_CHARS : HEADING_MAX_CHARS) || /[,;]$/.test(t)) return false;
  if (CAPTION.test(t) || !looksLikeHeading(t) || (s.page === 0 && isNames(t))) return false;
  if (s.box) return s.bold;
  const bigger = s.size >= body * 1.12;
  const standalone = (!sameColumn(prev, s, width) || prev.y - s.y > s.size * 1.6) && (!sameColumn(next, s, width) || end - next.y > s.size * 1.3);
  if (bigger) return true;
  if (s.bold && LETTERED_HEADING.test(t) && t.length <= 90 && ((prev && prev.page === s.page && prev.y - s.y > s.size * 1.4) || !sameColumn(prev, s, width))) return true;
  if (REF_HEADING.test(t) && next && /^(\[1\]|1\.)\s/.test(next.text)) return true; // 和正文一样大、紧挨着第一条
  if (KNOWN_HEADING.test(t.replace(/^[\d.\s]+/, '').replace(/[:.]$/, ''))) return s.bold || standalone || s.size >= body * 1.05;
  // 正文后面的小节常和它下面的字一样小，只是加粗
  if (BACK_HEADING.test(t.replace(/^[\d.\s]+/, '').replace(/[:.]$/, '')) && s.bold && (standalone || !sameColumn(prev, s, width) || prev.y - s.y > s.size * 1.3)) return true;
  // 编号标题（「3.2. Identity Mapping」）：粗体、单独成行，或者字号略大于正文（会议论文的小节标题只大一号、字体名看不出粗体）
  if (NUMBERED_HEADING.test(t) && (s.bold || standalone || s.size >= body * 1.05) && t.length <= (s.end ? WRAPPED_MAX_CHARS : 90)) return true;
  // 「2.3.1. Data Collection」（MDPI）：字体和正文一样，只有编号和下面多出的一点空
  return DEEP_NUMBER.test(t) && NUMBERED_HEADING.test(t) && t.length <= 90 && sameColumn(s, next, width) && s.y - next.y > leading * 1.15 && s.y - next.y < leading * 2;
}

const WORD = /[A-Za-z\u00c0-\u024f]+(?:-[A-Za-z\u00c0-\u024f]+)*/g;
// 两半都是单词，合起来也是一个单词的（under-standing、how-ever）：不当成复合词
// 前半是这些词，后半又是一个词：本来就有连字符（high-density、real-time）。「long-itudinal」「real-istic」不算
const HEADS = /^(self|high|low|long|short|well|full|real|half|double|dual|single|mixed|cross|one|two|three|four|five|six|seven|eight|nine|first|second|third|fourth|open|closed|early|late|large|small|middle|life|time)$/;
const SUFFIX = /^(itud|isti|iz|is(e|ing|ation)|light|ness|coming|hand|evity|way|land|fall|point|line|some|hood|span|side|ary|arily|ate|sion|style|teen|(est|ers?|ly|en|ity|ism|let|ish|ful|th|ties|ty)$)/;
// 后半是这些词：前半不管是什么词，都带连字符（exercise-induced、peer-reviewed）
const TAILS = /^(based|related|induced|dependent|independent|specific|associated|reviewed|mediated|controlled|driven|led|cente?red|oriented|treated|derived|guided|adjusted|matched|reported|rated|rich|poor|positive|negative|making|sectional|throughput|effective|effectiveness|efficacy|informed|weighted|blind|blinded|scale|like|friendly|sharing|protected|free|analy(sis|ses|tic)|shaped|minded|activated|regulated|threatening|appropriate|owned|conscious|presenting|moderated|moderating|coded|supported|generated|confirmed|constrained|promoting|educated|standardi[sz]ed|sensitive|speaking|solving|dwelling|setting|seeking|onset|buffered|inducible|limiting|minded|hoc|century|squared?)$/;
const GLUED = /^(under|over|some|any|every|with|there|where|here|through|out|how|what|when|never|none|else|other|more|like|mean|further|up|down|back|fore|after|inter|super|trans|counter)$/;

const NOT_A_WORD = /^(cor|non|sub|pre|dis|mis|sur|con|pro|per|hyper|hypo|inter|trans|multi|photo|micro|macro|counter|auto|immuno|radio|neuro)$/; // cor-related 是断词
// 前半是文中出现过的词，后半是完整的分词（site-attached、health-promoting）。main-taining、high-lighting 这几个前半刚好也是词，不算
const PARTICIPLE = /^(?!light)[a-z]{5,}(ed|ing)$/;
// 这些不成词，只会是断词断出来的后半
const SCRAP = /^(ments?|mental|tions?|tional|sions?|ings?|it(y|ies)|ed|ly|als?|ous|[ai]bl[ey]|[ae]nces?|[ae]nts?|at(ed?|es|ing|ions?|ive)|call?y?|tive(ly)?|ties|ness|itudinal)$/;
// 固定写法，接成一个词反而是错的
const SET_PHRASE = /^(anti-inflammatory|gold-standard|cutting-edge|(first|second|third)-line|(one|two)-way|(left|right)-hand(ed)?|ill-posed|(add|log|sign)-on|(follow|flare|start|scale|check)-ups?|role-play(ing|s)?|drop-outs?|post-traumatic|chi-squared?|maximum-likelihood|quantile-quantile|(longer|shorter)-term)$/;
const OFTEN_CUT = /^(main|form|part|port|exam|even|post|read|sign|test|rest|cont|comp|high|contra|circum)$/;
const PREFIXES = 'non|anti|semi|multi|pre|post|sub|inter|intra|over|under|co|meta|pseudo|quasi|socio|trans';
const PREFIX = new RegExp(`^(${PREFIXES})$`);
const FUSED = new RegExp(`^(${PREFIXES})([^-]{4,})$`);

/** 全文里没有被换行切开的单词各出现几次，以及哪些前缀后面常带连字符（pre-trained、non-linear） */
function vocabularyOf(segs) {
  const words = new Map();
  const prefixes = new Map();
  for (const s of segs) {
    const text = s.text.replace(/\S+-$/, '').replace(/^\S+/, '');
    for (const [w] of text.matchAll(WORD)) {
      const word = w.toLowerCase();
      if (words.has(word)) { words.set(word, words.get(word) + 1); continue; }
      words.set(word, 1);
      const parts = word.split('-');
      if (parts.length > 1) { prefixes.set(parts[0], (prefixes.get(parts[0]) || 0) + 1); for (const p of parts) if (!words.has(p)) words.set(p, 1); }
    }
  }
  const fused = new Map();
  for (const w of words.keys()) { const [, p, rest] = w.match(FUSED) || []; if (p && words.has(rest)) fused.set(p, (fused.get(p) || 0) + 1); }
  // 有的论文从不在行尾断词，行尾的连字符都是词自己的：接起来没有一处是文中的词，后半也都不是「ment」「tion」，就当它是这样。
  // 有的用两种：断词用「-」，词自己的用「‐」，所以分开数
  const ends = new Map();
  for (const [i, s] of segs.entries()) {
    const [, a, mark] = s.text.match(/([A-Za-z\u00c0-\u024f]+)([-‐])$/) || [];
    const b = mark && segs[i + 1]?.text.match(/^[a-z\u00df-\u00ff]+/)?.[0];
    if (!b) continue;
    const seen = ends.get(mark) || { all: 0, cut: 0 };
    const [whole, apart] = [`${a}${b}`, `${a}-${b}`].map((w) => words.get(w.toLowerCase()) || 0);
    ends.set(mark, { all: seen.all + 1, cut: seen.cut + (whole > apart || SCRAP.test(b) ? 1 : 0) });
  }
  const own = new Set([...ends].filter(([mark, { all, cut }]) => !cut && (all >= 4 || (ends.get(mark === '-' ? '‐' : '-')?.cut || 0) >= 4)).map(([mark]) => mark));
  return { words, prefixes, fused, own };
}

/** 行尾的连字符是排版断开的，还是单词本来就有的（state-of-the-art）：看同一篇里别处怎么写，没有先例再看两半是不是单词 */
function keepsHyphen(text, next, { words, prefixes, fused, own }) {
  const a = (text.slice(0, -1).match(/[A-Za-z\u00c0-\u024f-]+$/) || [''])[0].toLowerCase();
  const b = (next.match(/^[A-Za-z\u00c0-\u024f]+(?:-[A-Za-z\u00c0-\u024f]+)*/) || [''])[0].toLowerCase();
  if (/\p{Lu}{2,}[-‐]$/u.test(text)) return true; // HIV-positive：缩写后面不是断词
  const count = (w) => words.get(w) || 0;
  const last = a.split('-').pop();
  const first = b.split('-')[0];
  const apart = count(`${a}-${b}`) + (a === last && b === first ? 0 : count(`${last}-${first}`));
  const together = count(a + b) + (a === last && b === first ? 0 : count(last + first));
  if (apart !== together) return apart > together;
  if (own.has(text.at(-1)) || SET_PHRASE.test(`${last}-${first}`)) return true;
  if (/^(to|of|the|in|by|for|and|or|up|on|at)-./.test(b) || /-(to|of|the|in|by|for|and|or|up|on|at)$/.test(a)) return true; // intention-to-treat、point-of-care
  if (TAILS.test(first) && last.length >= 3 && (!GLUED.test(last) || first === 'minded') && !NOT_A_WORD.test(last) && !(/^(led|rated|rich)$/.test(first) && (/l$/.test(last) || !count(last)))) return true;
  if (PREFIX.test(last) && (count(first) || /^(non|quasi)$/.test(last))) { // non-synonymous 还是 nonsynonymous：看这一篇别的词怎么写
    const spaced = prefixes.get(last) || 0;
    if (spaced !== (fused.get(last) || 0)) return spaced > (fused.get(last) || 0);
    if (/^(non|quasi)$/.test(last)) return true;
  }
  if (HEADS.test(last) && first.length >= 4 && !SUFFIX.test(first)) return true;
  if (PARTICIPLE.test(first) && last.length >= 4 && count(last) && !GLUED.test(last) && !NOT_A_WORD.test(last) && !PREFIX.test(last) && !OFTEN_CUT.test(last)) return true;
  if (!count(first) || first.length < 2) return last === 'meta' && TAILS.test(first);
  if (a !== last) return Boolean(count(last));
  if ((prefixes.get(last) || 0) >= 2 || last === 'self') return true;
  return last.length >= 4 && first.length >= 4 && count(last) > 0 && !GLUED.test(last);
}

/** 把上一行和这一行接起来：排版断开的单词去掉连字符，本来就有的留着 */
function joinLine(text, next, vocabulary) {
  if (urlGoesOn(text, next)) return joinUrl(text, next, keepsHyphen(text, next, vocabulary));
  if (HYPHEN_END.test(text) && SHARED_HEAD.test(next)) return `${text} ${next}`;
  if (/[A-Za-z\u00c0-\u024f][-‐]$/.test(text) && /^[a-z\u00df-\u00ff]/.test(next)) return (keepsHyphen(text, next, vocabulary) ? text : text.slice(0, -1)) + next;
  if (HYPHEN_END.test(text) && /^[\p{L}\p{N}]/u.test(next)) return text + next; // Kolmogorov-Arnold、HDL-C、α-synuclein、dose–response、500–1000
  if (/[A-Za-z0-9]\/$/.test(text) && /^[A-Za-z0-9]/.test(next)) return text + next; // 网址、min/week
  return `${text} ${next}`;
}

const styleOf = (s) => `${round(s.size)}|${s.font}`;
const BULLET = /^[•▪◦‣●∙]\s*/;
const ITEM = /^(\(?[ivx]{1,4}\)|\(?\d{1,2}[.)]|\([a-z]\))\s/;

/** 每一栏正文的左边线、右边线，和正文的行距：认首行缩进、段落间距用 */
function columnsOf(segs, pages, body) {
  const side = (s) => { const { split, edge } = pages[s.page]; if (split) return s.x0 >= split - 3 ? 'right' : s.x0 >= edge - 3 ? 'left' : 'side'; const mid = pages[s.page].width / 2; return !(pages[s.page].twoCol || s.two) ? 'one' : s.x0 >= mid * 0.94 ? 'right' : s.x1 <= mid * 1.06 ? 'left' : 'one'; };
  const cols = new Map();
  const gaps = new Map();
  let last = null;
  for (const s of segs) {
    s.col = `${s.page}|${side(s)}`;
    if (Math.abs(s.size - body) > 0.6) { last = null; continue; }
    if (!cols.has(s.col)) cols.set(s.col, { lefts: new Map(), right: 0 });
    const c = cols.get(s.col);
    const x = Math.round(s.x0);
    c.lefts.set(x, (c.lefts.get(x) || 0) + 1);
    c.right = Math.max(c.right, s.x1);
    if (last && last.col === s.col && last.y > s.y) { const gap = round(last.y - s.y); gaps.set(gap, (gaps.get(gap) || 0) + 1); }
    last = s;
  }
  for (const c of cols.values()) [c.left] = [...c.lefts].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
  const leading = [...gaps].filter(([g]) => g >= body * 0.9 && g <= body * 2).sort((a, b) => b[1] - a[1])[0]?.[0] || body * 1.2;
  return { cols, leading };
}

const LOWER_START = /^\(?\p{Ll}|^\(\p{L}/u; // 下半句：小写开头，或者一个括号

/**
 * 半段话接回去：一段停在栏底、页底没说完，中间隔着图注、图里的小字、脚注，后面才是下半段。
 * 隔着和正文一样大的东西（单独成行的公式）时不接，接了公式就跑到后面去了
 */
function rejoin(blocks, body, leading, join) {
  const isBody = (b) => b.type === 'paragraph' && Math.abs(b.last.size - body) <= 0.6;
  for (let i = 0; i < blocks.length; i++) {
    const a = blocks[i];
    if (!(isBody(a) || a.type === 'item') || /[.?!:]["”’)\]]?$/.test(a.text) || inked(a.text) < 20) continue;
    let j = i + 1;
    let caption = false;
    while (j < blocks.length && j - i <= 40 && (blocks[j].type === 'caption' || (blocks[j].type === 'paragraph' && !isBody(blocks[j])))) { caption ||= blocks[j].type === 'caption'; j += 1; }
    const split = /[a-z]-$/.test(a.text); // 单词断在半截：中间不管隔着什么短句（图里的字），都还没说完
    if (split) while (j < blocks.length && j - i <= 40 && blocks[j].type !== 'heading' && !(isBody(blocks[j]) && /^\p{Ll}/u.test(blocks[j].text) && blocks[j].text.length > 40)) j += 1;
    // 图里的字和正文一样大时，上面会停在图里。中间确实有图注、表注，又没有标题和长段正文，就越过去找以小写开头的下半句
    if (!split && blocks[i + 1]?.type !== 'formula' && !(blocks[j] && isBody(blocks[j]) && blocks[j].text.length >= 40 && LOWER_START.test(blocks[j].text))) {
      let k = i + 1;
      let seen = false;
      const inFigure = (x) => x.type !== 'heading' && x.type !== 'ref' && !(isBody(x) && (x.text.length >= 200 || (x.text.length >= 40 && /^\p{Ll}/u.test(x.text))));
      while (k < blocks.length && k - i <= 20 && inFigure(blocks[k])) { seen ||= blocks[k].type === 'caption'; k += 1; }
      if (seen && blocks[k - 1].type !== 'formula' && blocks[k] && isBody(blocks[k]) && /^\p{Ll}/u.test(blocks[k].text)) { j = k; caption = true; }
    }
    const between = blocks.slice(i + 1, j).reduce((n, x) => n + inked(x.text), 0);
    const b = blocks[j];
    if (!b || !isBody(b) || b.indented || b.first.page - a.last.page > (caption ? 5 : 2)) continue;
    const moved = a.last.col !== b.first.col || b.first.y > a.last.y;
    const stray = !moved && between <= 12 && /^\p{Ll}/u.test(b.text) && a.last.y - b.first.y < leading * 1.5; // 夹着一个零碎的数字
    if (!moved && !caption && !stray) continue;
    if (!/^\p{Ll}/u.test(b.text) && !(caption && LOWER_START.test(b.text) && b.text.length >= 40) && (!moved || b.text.length < 40 || a.short)) continue;
    a.text = join(a.text, b.text);
    a.last = b.last;
    a.short = b.short;
    blocks.splice(j, 1);
    i -= 1;
  }
}

/** 「FIGURE 1」在一栏里、图注横跨两栏，或者反过来：阅读顺序把它们隔开了，按位置找回来 */
function nameCaptions(blocks, join) {
  for (const [i, b] of blocks.entries()) {
    if (b.type !== 'caption' || b.table || !ONLY_NAME.test(b.text)) continue;
    const under = (o) => o.type === 'paragraph' && o.first.page === b.first.page && Math.abs(o.first.x0 - b.first.x0) < o.first.size * 2 && b.last.y - o.first.y > 0 && b.last.y - o.first.y < o.first.size * 2;
    const at = blocks.findIndex((o, j) => Math.abs(j - i) <= 12 && under(o));
    if (at < 0) continue;
    b.text = join(b.text, blocks[at].text);
    b.last = blocks[at].last;
    blocks[at].gone = true;
  }
  const left = blocks.filter((b) => !b.gone);
  blocks.splice(0, blocks.length, ...left);
}

/** 每篇都有的大节：它们长什么样，一级标题就长什么样 */
const MAIN_SECTION = /^(introduction|background|(materials? and )?methods?|methods and (materials?|analysis)|results?( and discussion)?|discussion|conclusions?|references)$/i;

/**
 * 没有编号的论文按样子定级：同一篇里同级的标题字体、字号、大小写都一样。
 * 和大节一个样的是一级；其余的字号大的在上，一样大的先出现的在上。大节的样子定不下来就不动
 */
function levelByStyle(blocks) {
  const all = blocks.filter((b) => b.type === 'heading' && b.from && !b.from.box);
  if (all.filter((b) => /^\d+(\.\d+)*\.?\s/.test(b.from.text)).length >= 3) return;
  const look = (b) => { const t = b.from.text; return `${styleOf(b.from)}|${b.from.bold}|${/\p{Lu}{4}/u.test(t) && t === t.toUpperCase()}`; };
  const groups = new Map();
  for (const b of all) groups.set(look(b), [...(groups.get(look(b)) || []), b]);
  const names = (list) => new Set(list.map((b) => b.text.toLowerCase()).filter((t) => MAIN_SECTION.test(t))).size;
  // 小节也会叫 Background、Conclusions（JMIR）：里面取字号最大的。摘要里的那一组（PLOS）整个在正文前面，不算
  const at = (list) => all.indexOf(list[0]);
  const fits = [...groups].filter(([, list]) => names(list) >= 3 || (names(list) === 2 && list.some((b) => /^introduction$/i.test(b.text))));
  const [main] = fits.filter(([, a]) => !fits.some(([, b]) => all.indexOf(a.at(-1)) < at(b)))
    .sort((a, b) => b[1][0].from.size - a[1][0].from.size || names(b[1]) - names(a[1]));
  if (!main) return;
  const size = main[1][0].from.size;
  const below = [...groups].filter(([k, list]) => k !== main[0] && list.length > 1 && list[0].from.size <= size + 0.5).map(([k]) => k);
  below.sort((a, b) => round(groups.get(b)[0].from.size) - round(groups.get(a)[0].from.size) || at(groups.get(a)) - at(groups.get(b)));
  const start = all.findIndex((b) => look(b) === main[0] && !/^abstract$/i.test(b.text));
  const abstract = all.findIndex((b) => /^abstract$/i.test(b.text));
  for (const [i, b] of all.entries()) {
    if (b.back || look(b) === main[0] || isBack(b.text)) b.level = 2;
    else if (abstract >= 0 && i > abstract && i < start) b.level = 3;
    else if (i > start && below.includes(look(b)) && !AFTER_REFS.test(b.text)) b.level = Math.min(4, 3 + below.indexOf(look(b)));
  }
}

/** 页脚的几截挨得近，连成了一行 */
function inMarginText(margin, text) {
  let rest = text.replace(/\d+/g, '#').toLowerCase();
  for (const m of margin) if (m.length > 5) rest = rest.replace(m, '');
  return !/[^\s#|·]/.test(rest);
}

function tablesOf(rawPages, pages) {
  const segs = pages.flatMap((p) => p.segs);
  const body = bodySize(segs);
  const text = segs.filter((s) => Math.abs(s.size - body) <= 0.6 && s.font);
  const font = text.length ? mostly(text.map((s) => ({ str: s.text, font: s.font })), (p) => p.font)[0] : '';
  const margin = repeatedMarginLines(pages);
  const isKnown = (t) => margin.has(t.replace(/\d+/g, '#').toLowerCase()) || /^\d{1,4}$/.test(t) || inMarginText(margin, t);
  const isMargin = (p, l) => (l.y >= p.height * 0.92 || l.y <= p.height * 0.08) && p.segs.filter((o) => Math.abs(o.y - l.y) < 3).every((o) => isKnown(o.text)); // 整行一起看：表格比页脚窄
  return findTables(pages.map((p, i) => ({ ...p, rules: longRules(rawPages[i].rules), items: (rawPages[i].items || []).filter((it) => it?.str && it.size > 0) })), { linesOf, body, font, isMargin });
}

/**
 * @param {{width:number, height:number, number?:number, items:object[]}[]} given number：在 PDF 里是第几页（横排的部分单独成页，和原页同号）
 * 第一页上的论文标题不输出（导出时用文章页的题录写标题）
 * @returns {{ markdown:string, title:string, byline:string[], pages:number, chars:number, twoColumn:boolean, headings:number, refs:number }}
 *   title、byline：第一页上没有输出的标题和作者、单位，没有题录可用时由调用方写回去
 */
export function layoutPdfText(given) {
  const rawPages = withoutHiddenCopies(readable(given)).map((p) => ({ ...p, items: withAccents(p.items || []) })).map(closeLinks).map(closeHyphens);
  let columns = null;
  const read = (p, i) => {
    const ordered = inReadingOrder(segmentsOfPage(p), p.width, columns);
    return { width: p.width, height: p.height, number: p.number || i + 1, twoCol: ordered.twoCol, edge: ordered.edge, split: ordered.split, segs: ordered.segs.map((s) => ({ ...s, page: i })) };
  };
  const pages = rawPages.map(read);
  columns = columnStarts(pages);
  if (columns) pages.forEach((p, i) => { if (!p.twoCol) pages[i] = read(rawPages[i], i); });
  // 表格先挑出来，剩下的再按正文读；表格跟在自己的表注后面
  const tables = tablesOf(rawPages, pages);
  for (const i of new Set(tables.map((t) => t.page))) {
    const mine = tables.filter((t) => t.page === i);
    pages[i] = { ...read({ ...rawPages[i], items: rawPages[i].items.filter((it) => !mine.some((t) => t.items.has(it))) }, i), twoCol: pages[i].twoCol };
    for (const t of mine.filter((x) => x.caption)) {
      const s = pages[i].segs.find((o) => Math.abs(o.y - t.caption.y) < 2 && o.x0 === t.caption.x0);
      if (s) s.table = t.rows;
    }
  }
  const pageMark = (s) => `PDF p. ${pages[s.page].number}`;
  const margin = repeatedMarginLines(pages);
  const all = [];
  // 每页最上或最下那一行都是一个数字：页码，不管印在多高的地方
  const ends = pages.map((p) => { const ys = p.segs.map((s) => s.y); const at = (y) => p.segs.filter((s) => Math.abs(s.y - y) < 1); return [at(Math.min(...ys)), at(Math.max(...ys))].map((l) => (l.length === 1 && /^\d{1,4}$/.test(l[0].text) ? l[0] : null)); });
  const numbered = [0, 1].map((n) => ends.filter((e) => e[n]).length >= Math.max(3, pages.length * 0.5));
  const isNumber = (s) => [0, 1].some((n) => numbered[n] && ends[s.page][n] === s);
  const known = (text) => inMarginText(margin, text);
  for (const p of pages) {
    for (const s of p.segs) {
      const inMargin = s.y >= p.height * 0.92 || s.y <= p.height * 0.08;
      if (inMargin && (margin.has(s.text.replace(/\d+/g, '#').toLowerCase()) || /^\d{1,4}$/.test(s.text) || known(s.text))) continue;
      if (isNumber(s)) continue;
      if (s.y <= p.height * 0.12 && s.text === String(s.page + 1)) continue; // 页码印得高一点
      all.push(s);
    }
  }
  const history = historyOf(all);
  if (history.lines.size) all.splice(0, all.length, ...all.filter((s) => !history.lines.has(s)));
  const body = bodySize(all);
  const text0 = all.filter((s) => Math.abs(s.size - body) <= 0.6 && s.font);
  const font = text0.length ? mostly(text0.map((s) => ({ str: s.text, font: s.font })), (p) => p.font)[0] : '';
  const figures = wordsInFigures(all, { pages, body, font, ...columnsOf(all, pages, body), isCaption: (s) => CAPTION.test(s.text) && !SENTENCE.test(s.text) && !/^\S+\s+\S+\s*[),;]/.test(s.text) });
  const drawn = new Set([...figures.values()].flat());
  if (drawn.size) all.splice(0, all.length, ...all.filter((s) => !drawn.has(s)));
  // 论文标题：第一页上半部分最大的字号（明显大于正文）。题录里已经有标题，这几行不输出，也不参与标题分级。
  // 标题和摘要之间的作者、单位也不输出（题录里有作者）：第一页上、第一个「Abstract / Introduction」之前、非正文字号的行
  const height0 = pages[0] ? pages[0].height : 0;
  const top = all.filter((s) => s.page === 0 && s.y > height0 * 0.5);
  const topMax = top.length ? Math.max(...top.map((s) => s.size)) : 0;
  const titleSize = topMax > body * 1.3 ? topMax : 0;
  const firstKnown = all.findIndex((s) => s.page === 0 && KNOWN_HEADING.test(s.text.replace(/^[\d.\s]+/, '').replace(/[:.]$/, '')));
  // 有的期刊摘要前面没有「Abstract」：到第一行正文为止
  const bylineEnd = firstKnown >= 0 ? firstKnown : all.findIndex((s) => s.page === 0 && Math.abs(s.size - body) < 0.5 && s.chars > 40);
  const isTitle = (s) => s.page === 0 && titleSize > 0 && s.size >= titleSize - 0.5 && s.y > height0 * 0.5;
  const isTitleLine = (s, i) => isTitle(s) || (s.page === 0 && (i < bylineEnd && s.y > height0 * 0.5 && (Math.abs(round(s.size) - body) >= 0.5 || isAuthors(s.text)) && s.size < titleSize - 0.5));
  const headingSizes = [...new Set(all.filter((s, i) => s.size >= body * 1.12 && !isTitleLine(s, i)).map((s) => round(s.size)))].sort((a, b) => b - a);

  const { cols, leading } = columnsOf(all, pages, body);
  const vocabulary = vocabularyOf(all);
  const join = (a, b) => joinLine(a, b, vocabulary);
  // 单元格里换行处的连字符，看全文怎么写再定去留
  for (const t of tables) for (const r of t.rows) r.forEach((c, k) => { if (c?.includes(MAYBE_HYPHEN)) r[k] = c.split(MAYBE_HYPHEN).reduce(join); });
  // 「2.1 | Study Sites」（Wiley）：编号和标题之间的竖线只是装饰
  for (const s of all) if (s.bold || (s.font && s.font !== font)) s.text = s.text.replace(BARRED_NUMBER, '$1 ');
  const styles = new Map();
  for (const s of all) styles.set(styleOf(s), (styles.get(styleOf(s)) || 0) + 1);
  const texts = new Map();
  for (const s of all) texts.set(s.text, (texts.get(s.text) || 0) + 1);
  const styled = []; // 只靠字体认出来的小标题：先出现的样式高一级
  const edge = (s) => cols.get(s.col) || { left: s.x0, right: s.x1 };

  const formulas = findFormulas(all, { cols, body, leading, pages: rawPages, skip: (s, i) => isTitleLine(s, i) || Boolean(s.table) || CAPTION.test(s.text) });

  const blocks = [];
  let para = null;
  let inRefs = false;
  // 没编号的参考文献：看第一条是首行顶格（后面几行缩进）还是首行缩进，后面每条照这个认；换栏换页时也按那一栏自己的左边线
  let refs0 = null;
  const refLines = (s) => all.filter((o) => o.col === s.col && Math.abs(o.size - s.size) < 0.5 && o.x0 > s.x0 - s.size * 5 && o.x0 < s.x0 + s.size * 5);
  const newRef = (s) => {
    if (refs0.gap) {
      const last = para?.last || blocks.findLast((b) => b.type === 'ref')?.last;
      if (last?.col === s.col && last.y > s.y && last.y - s.y < s.size * 4) return last.y - s.y > refs0.gap;
      return startsLikeRef(para?.text || last?.text || '', s.text);
    }
    const lines = refLines(s);
    const base = Math.min(...lines.map((o) => o.x0));
    const inset = (o) => o.x0 - base > s.size * 0.5;
    return lines.some(inset) && inset(s) !== refs0.out && !/^(and|of|in|for|the|or|to|with)\s/.test(s.text);
  };
  // 有编号的：编号要接得上，「12 patients」「2020.」不是下一条
  const numberOf = (s) => {
    const n = refNumber(s.text, refs0?.bare);
    if (!n || !refs0?.numbered) return n;
    if (refs0.bare && (n <= refs0.last || n > refs0.last + 3)) return 0;
    return isNextRef(n, refs0.last, para?.text || '', all.slice(all.indexOf(s) + 1).map((o) => refNumber(o.text, refs0.bare))) ? n : 0;
  };
  const flush = () => { if (para) { blocks.push(para); para = null; } };
  /** 标题折成两三行：第一行排满了才换行，后面几行同字体、紧挨着。合起来当一行看 */
  const wrapped = (i) => {
    const lines = [all[i]];
    while (lines.length < 5) {
      const a = lines.at(-1);
      const b = all[i + lines.length];
      if (!b || !a.font || a.font === font || b.col !== a.col || styleOf(a) !== styleOf(b) || a.y <= b.y || a.y - b.y > a.size * 1.6 || NUMBERED_HEADING.test(b.text) || !isFull(a)) break;
      lines.push(b);
    }
    return lines.length === 1 || lines.length > (lines[0].size >= body * 1.12 ? 4 : 3) ? null : { ...lines[0], text: lines.map((l) => l.text).reduce(join), end: lines.at(-1).y, lines };
  };
  /** 正文说完了没有：首页边栏里也有「Competing interests」（PLOS） */
  const ending = (i) => {
    if (i > all.length * 0.5) return true;
    const names = blocks.filter((b) => b.type === 'heading').map((b) => b.text.replace(/^[\d.\s]+/, ''));
    return names.slice(names.findLastIndex((t) => /^(abstract|introduction)$/i.test(t)) + 1).some((t) => /^(discussion|conclusions?)/i.test(t)) && names.some((t) => /^introduction$/i.test(t));
  };
  const isFull = (s) => edge(s).right - s.x1 < (edge(s).right - edge(s).left) * 0.3;
  for (let i = 0; i < all.length; i++) {
    let s = all[i];
    const prev = all[i - 1];
    if (isTitleLine(s, i)) continue;
    const formula = !inRefs && formulas.get(s);
    if (formula) {
      flush();
      if (!blocks.some((b) => b.formula === formula)) blocks.push({ type: 'formula', formula, text: formula.text, first: formula.first, last: formula.last });
      continue;
    }
    // 和正文排在同一行的小标题（PLOS 的「2.2.1 …」、MDPI 的「Author Contributions: …」、BMJ 的「Data availability statement …」）：单独写成标题，后面照常是一段
    const name = !inRefs && !s.table && s.lead?.replace(/[:.]$/, '');
    if (name && !CAPTION.test(name) && (RUN_IN.test(name) ? Math.abs(s.size - body) <= 0.6 : ending(i) && (BACK_HEADING.test(name) || RUN_IN_BACK.test(name)))) {
      flush();
      s.heading = true;
      blocks.push({ type: 'heading', level: RUN_IN.test(name) ? headingLevel({ ...s, text: name }, body, headingSizes) : 2, text: name, back: !RUN_IN.test(name), from: { ...s, text: name, bold: true, x1: -Infinity } });
      const rest = (s.shown.startsWith(s.lead) ? s.shown : s.text).slice(s.lead.length).trim();
      s = { ...s, text: s.text.slice(s.lead.length).trim(), shown: rest, lead: '' };
      para = { type: 'paragraph', text: rest, first: s, last: s, short: s.x1 < edge(s).right - s.size * 2 };
      continue;
    }
    const next = all[i + 1];
    // 图里反复出现的标签字号也大；真标题不会同名出现三次
    const again = texts.get(s.text) >= 4;
    const label = texts.get(s.text) >= 3 && (/^reference$/i.test(s.text) || !KNOWN_HEADING.test(s.text.replace(/[:.]$/, '')))
      && !(s.bold && next?.col === s.col && next.font === font && next.chars > 30); // 几个研究各有一个「Participants」，下面就是正文
    /** line 是一行或折成几行的标题，below、after 是它下面的两行 */
    const asHeading = (line, below, after) => {
      const plain = isHeading(line, body, prev, below, pages[s.page].width, leading);
      return !label && (plain || (!inRefs && !CAPTION.test(s.text) && looksLikeHeading(line.text) && isStyledHeading(line, { body, font, styles, full: isFull(s) }, prev, below, after, pages[s.page].width))) && { ...line, plain };
    };
    const lines = !inRefs && !s.table && !CAPTION.test(s.text) ? wrapped(i) : null;
    const n = lines?.lines.length;
    const heading = (lines && !isSentence(lines) && asHeading(lines, all[i + n], all[i + n + 1]))
      || asHeading(s.bold && RUN_IN.test(s.text) ? { ...s, text: s.text.replace(/\.$/, '') } : s, next, all[i + 2]);
    const lastBlock = blocks[blocks.length - 1];
    // 小标题的第二行：和第一行同字体、同字号，紧挨着
    if (!para && lastBlock?.type === 'heading' && lastBlock.from && s.font && s.font !== font && styleOf(lastBlock.from) === styleOf(s) && lastBlock.from.col === s.col && lastBlock.from.y - s.y < s.size * 1.6 && lastBlock.from.y > s.y
      && !NUMBERED_HEADING.test(s.text) && lastBlock.text.length + s.text.length < HEADING_MAX_CHARS && edge(s).right - lastBlock.from.x1 < (edge(s).right - edge(s).left) * 0.3) {
      lastBlock.text = join(lastBlock.text, s.text);
      lastBlock.from = s;
      continue;
    }
    if (heading && (!inRefs || s.bold || s.size >= body * 1.12 || AFTER_REFS.test(s.text))) { // 参考文献后面还可能有附录
      // 跨行的大字号标题：和上一行同字号、紧挨着 → 接在一起
      const last = blocks[blocks.length - 1];
      if (!para && last && last.type === 'heading' && prev && Math.abs(prev.size - s.size) < 0.5 && prev.font === s.font && prev.page === s.page && prev.y - s.y < s.size * 1.6 && s.size >= body * 1.12) {
        last.text = join(last.text, s.text);
        last.from = s;
        continue;
      }
      flush();
      const text = heading.text.replace(/[:.]$/, '');
      s.heading = true;
      if (!heading.plain && !styled.includes(styleOf(s))) styled.push(styleOf(s));
      let level = heading.plain || BACK_HEADING.test(text) || RUN_IN.test(text) ? headingLevel(heading, body, headingSizes) : Math.min(4, 3 + styled.indexOf(styleOf(s)));
      // 每个实验下面都有一个「Results」：是那一节里的小标题
      const above = again && blocks.findLast((b) => b.type === 'heading' && !b.again);
      if (above) level = Math.min(4, above.level + 1);
      blocks.push({ type: 'heading', level, text, from: heading.lines?.at(-1) || s, again });
      if (heading.lines) { for (const l of heading.lines) l.heading = true; i += heading.lines.length - 1; }
      inRefs = REF_HEADING.test(text.replace(/^[\d.\s]+/, ''));
      continue;
    }
    if (inRefs) {
      // 附录里的表格、图排在参考文献后面（也可能插在中间），前面没有「Appendix」：不是文献
      if (s.table || (CAPTION.test(s.text) && !SENTENCE.test(s.text) && LABELED.test(s.text) && (!prev || prev.page !== s.page || prev.y - s.y > s.size * 1.6))) {
        flush();
        para = { type: 'caption', text: s.shown, first: s, last: s, table: s.table };
        continue;
      }
      if (para?.type === 'caption') {
        if (para.last.page === s.page && para.last.y > s.y && para.last.y - s.y < s.size * 1.6 && Math.abs(para.last.size - s.size) < 0.5) { para.text = join(para.text, s.shown); para.last = s; continue; }
        flush();
        if (!numberOf(s) && !(refs0 && !refs0.numbered && newRef(s))) {
          const before = blocks.findLast((b) => b.type === 'ref');
          // 插在中间的表格后面，那条文献接着写；排在最后的，是表格下面的注
          if (before && before.last.page === s.page) { blocks.splice(blocks.indexOf(before), 1); para = before; } else { para = { type: 'paragraph', text: s.shown, first: s, last: s }; continue; }
        }
      }
      if (para?.type === 'paragraph') {
        if (!numberOf(s) && para.last.page === s.page && para.last.y > s.y && para.last.y - s.y < s.size * 1.6) { para.text = join(para.text, s.shown); para.last = s; continue; }
        flush();
      }
      // 参考文献：「1.」「[1]」开头或者悬挂缩进的第一行开始新条目
      if (!para && !refs0) refs0 = { ...refStyle(all.slice(i)), last: 0, out: !next || next.col !== s.col || s.x0 <= next.x0 };
      const number = numberOf(s);
      // 网址折行，下一行是「022000549.」：是网址的后半，不是下一条的编号
      const inUrl = para && number !== refs0.last + 1 && urlGoesOn(para.text, s.text);
      const startsRef = (number && !inUrl) || (para && !refs0.numbered && newRef(s));
      if (!para || startsRef) {
        flush();
        para = { type: 'ref', text: s.shown, last: s, lines: [s], number: startsRef && refs0.numbered ? number : 0 };
        refs0.last = para.number || refs0.last;
      } else { para.text = join(para.text, s.shown); para.last = s; para.lines.push(s); }
      continue;
    }
    const gap = para && para.last.page === s.page ? para.last.y - s.y : 0;
    const { left, right } = edge(s);
    const isBody = Math.abs(s.size - body) <= 0.6 || Boolean(s.box);
    const moved = para && para.last.col !== s.col;
    const bullet = BULLET.test(s.text);
    // 首行缩进：比左边线缩进一到四个字，下一行又回到左边线
    const indented = isBody && s.x0 - left > s.size * 0.6 && s.x0 - left < s.size * 4 && !(next && next.col === s.col && next.x0 > s.x0 - s.size * 0.5 && s.y - next.y < leading * 1.2);
    const ended = para && ENDED.test(para.last.text);
    // 正文里的「Table 1」刚好换到行首：和上一行同字体、同字号、正常行距，上一行又没说完
    const running = para && !figures.has(s) && para.type !== 'caption' && !LABELED.test(s.text) && !ended && styleOf(para.last) === styleOf(s) && (moved || gap < leading * 1.25);
    const caption = Boolean(s.table) || (CAPTION.test(s.text) && !SENTENCE.test(s.text)) && !running && !/^\S+\s+\S+\s*[),;]/.test(s.text) && (!para || prev.y - s.y > s.size * 1.3 || prev.page !== s.page || moved);
    const short = para && para.last.x1 < edge(para.last).right - s.size * 2;
    const halfWord = para && /\p{Ll}-$/u.test(para.text) && /^\p{Ll}/u.test(s.text); // 单词断在行尾，这一行一定是接着的
    const starts = para && para.type !== 'caption' && isBody && !caption && !halfWord && (bullet
      || (ITEM.test(s.text) && ended && (short || moved || Math.abs(s.x0 - para.last.x0) > s.size * 0.3))
      || (para.type === 'item' && !moved && (para.hang === undefined ? s.x0 < para.first.x0 - s.size * 0.3 : s.x0 < para.hang - s.size * 0.6))
      || (indented && (moved || para.last.x0 - left < s.size * 0.5 || para.last.x1 < right - s.size * 2) && (ended || short || moved) && !/^\p{Ll}/u.test(s.text))
      || (moved && ended && short && /^[\p{Lu}“"]/u.test(s.text))
      || (!moved && ended && gap > leading * 1.2 * Math.max(1, s.size / body)));
    // 「FIGURE 1」单独一行、字号更小，下面才是图注（Frontiers）
    const named = para?.type === 'caption' && !para.table && !caption && ONLY_NAME.test(para.text) && para.last.page === s.page && gap > 0 && gap < s.size * 2 && Math.abs(s.x0 - para.first.x0) < s.size * 2;
    const newPara = !named && (!para || caption || starts || (para.type === 'caption' && s.y > para.last.y + s.size) // 图注在栏底，下一行在另一栏顶上：是正文
      || (para.type === 'caption' && para.last.page !== s.page) || (para.last.page === s.page && gap > Math.max(para.last.size, s.size) * 1.75)
      || Math.abs(round(para.last.size) - round(s.size)) >= 1.5
      || (para.type === 'paragraph' && ended && (isAbstractLead(s) || (s.lead && pages[s.page].split)))); // BMJ 的摘要每段都以粗体小标题开头
    if (newPara) {
      flush();
      const type = caption ? 'caption' : isBody && (bullet || ITEM.test(s.text)) ? 'item' : 'paragraph';
      const text = type === 'paragraph' && s.lead ? `**${s.lead}** ${(s.shown.startsWith(s.lead) ? s.shown : s.text).slice(s.lead.length).trim()}` : s.shown;
      para = { type, text, first: s, last: s, indented: indented || bullet, table: s.table };
    } else {
      if (para.type === 'item' && para.hang === undefined && !moved) para.hang = s.x0;
      para.text = join(para.text, s.shown);
      para.last = s;
    }
    para.short = s.x1 < right - s.size * 2;
  }
  flush();
  nameCaptions(blocks, join);
  const notices = takeNotices(blocks, body);
  rejoin(blocks, body, leading, join);
  levelByStyle(blocks);
  putNotices(blocks, notices, (text) => REF_HEADING.test(text.replace(/^[\d.\s]+/, '')));

  const bare = bareUrls(rawPages);
  if (bare.length) for (const b of blocks) if (b.type !== 'heading' && b.type !== 'formula') b.text = mendUrls(b.text, bare);
  // MDPI 的免责声明紧跟在最后一条文献后面，字号也一样
  const final = blocks.findLast((b) => b.type === 'ref');
  const notice = final?.text.search(/ Disclaimer\/Publisher[’']s Note:/) ?? -1;
  if (notice > 0) {
    blocks.splice(blocks.indexOf(final) + 1, 0, { type: 'paragraph', text: final.text.slice(notice + 1), last: final.last });
    final.text = final.text.slice(0, notice);
  }
  const links = linksOfRefs(blocks.filter((b) => b.type === 'ref' && b.lines), rawPages);
  const text = blocks.filter((b) => b.first && ['paragraph', 'item', 'caption'].includes(b.type));
  linkWords([
    ...text.map((b) => ({ page: b.first.page, last: b.last.page, get: () => b.text, set: (words) => { b.text = words; } })),
    ...text.filter((b) => b.table).flatMap((b) => b.table.flatMap((row) => row.map((_, i) => ({ page: b.first.page, last: b.last.page, get: () => row[i] || '', set: (words) => { row[i] = words; } })))),
  ], rawPages);
  const inFigure = new Map();
  for (const [c, lines] of figures) {
    const block = blocks.find((b) => b.first === c) || blocks.findLast((b) => b.first?.page <= c.page) || blocks.at(-1);
    inFigure.set(block, [...(inFigure.get(block) || []), ...lines]);
  }
  const md = history.text ? [history.text] : [];
  let refs = 0;
  for (const b of blocks) {
    if (b.type === 'heading') md.push(`${'#'.repeat(b.level)} ${b.text}`);
    else if (b.type === 'caption') {
      const m = b.text.match(CAPTION);
      const name = m ? m[0].trim().replace(/\s*[.:|]$/, '') : '';
      md.push(name ? `> **${name}** (${pageMark(b.first)}) ${b.text.slice(m[0].length).trim()}`.trimEnd() : `> ${b.text} (${pageMark(b.first)})`);
      if (b.table) { const { rows, notes } = splitNotes(b.table); md.push(tableMarkdown(rows), ...notes); }
    } else if (b.type === 'formula') md.push(`[Formula, ${pageMark(b.first)}] ${b.text}`);
    else if (b.type === 'ref') {
      refs += 1;
      md.push(refEntry(plainTail(withLinks(b.text, links.get(b) || [])), b.number));
    } else if (b.type === 'item' && BULLET.test(b.text)) md.push(`- ${b.text.replace(BULLET, '')}`);
    else md.push(b.text.replace(/^(#{1,6}\s)/, '\\$1')); // 论文里原样印着的「## …」不是标题
    const inside = inFigure.has(b) ? wordsOnce(withoutTicks(inFigure.get(b)).map((s) => s.shown)) : [];
    if (inside.length) md.push(`(In the figure: ${inside.join(' · ')})`);
  }
  // 连续的列表项、参考文献条目之间不空行（Markdown 列表）
  const markdown = md.join('\n\n').replace(/\n\n(?=- )/g, (m, off, str) => (str.slice(0, off).split('\n').pop().startsWith('- ') ? '\n' : m));
  return {
    markdown,
    title: all.filter(isTitle).map((s) => s.text).join(' '),
    byline: all.filter((s, i) => isTitleLine(s, i) && !isTitle(s)).map((s) => s.text),
    pages: new Set(pages.map((p) => p.number)).size,
    chars: all.reduce((n, s) => n + s.chars, 0) + tables.reduce((n, t) => n + inked(t.rows.flat().join('')), 0),
    twoColumn: pages.filter((p) => p.twoCol).length > pages.length / 2,
    headings: blocks.filter((b) => b.type === 'heading').length,
    refs,
  };
}
