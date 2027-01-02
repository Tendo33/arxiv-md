/**
 * 参考文献、正文引用、脚注和作者邮箱的预处理。
 * 在数学公式占位之后、Turndown 之前调用；产生的占位符在 finalizeReferences 中还原。
 */

// 占位符：Turndown 会转义方括号，所以最后再换成 [^n] / [^note-n]
const CITE_REF = (n) => `ARXIVMDCITE${n}END`;
const BIB_DEF = (n) => `ARXIVMDBIBDEF${n}END`;
const FOOTNOTE_REF = (n) => `ARXIVMDFNREF${n}END`;

function collapse(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

/** 作者写的外部链接；\href{main.pdf} 这类写坏的（https://main.pdf）和指回本文的不算 */
function outsideUrl(a) {
  const href = (a.getAttribute('href') || '').trim();
  const host = /^https?:\/\/([a-z\d-]+(?:\.[a-z\d-]+)*\.([a-z]{2,}))(?=[/:?#]|$)/i.exec(href);
  if (!host || /^(?:pdf|tex|eps|png|jpe?g|html?|txt|bib)$/i.test(host[2])) return '';
  if (/^https?:\/\/(?:[\w-]+\.)*(?:arxiv\.org\/html|ar5iv\.org|ar5iv\.labs\.arxiv\.org)\/[^#]*#/i.test(href)) return '';
  return href.replace(/[()<>\s]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** 标题、代码和算法里只留文字 */
const PLAIN_ONLY = '.ltx_title, h1, h2, h3, h4, h5, h6, .ltx_listing, .ltx_verbatim, pre, code, figure.ltx_float_algorithm';

const ARXIV_ID = /^(?:\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})(?:v\d+)?$/;
const YEAR = /(?<!\d)(?:19|20)\d\d(?!\d)/;

const DOI_URL = /^https?:\/\/(?:dx\.)?doi\.org\//i;
/** 同一篇 arXiv 论文有好几种地址：arXiv:2409.17866、arxiv.org/abs/…、doi.org/10.48550/arXiv.… */
const sameAddress = (href) => href.toLowerCase().replace(/^https?:\/\/(?:doi\.org\/10\.48550\/arxiv\.|arxiv\.org\/(?:abs|pdf)\/)/, 'arxiv:').replace(/v\d+$|\/$/, '');

/** 「External Links: 2409.17866, Document」→「arXiv:2409.17866 https://doi.org/10.1016/…」：看得见去哪儿，也点得开 */
function showAddresses(item) {
  const doc = item.ownerDocument;
  item.querySelectorAll('.ltx_bib_links').forEach((links) => {
    const before = links.previousSibling;
    if (before?.nodeType !== 3 || !/External Links:\s*$/.test(before.nodeValue)) return;
    const rest = item.cloneNode(true);
    rest.querySelectorAll('.ltx_bib_links').forEach((el) => el.remove());
    const elsewhere = rest.textContent;
    const seen = new Set();
    const shown = Array.from(links.children).filter((el) => {
      const text = collapse(el.textContent);
      let link = el.matches('a[href]') ? el : el.querySelector('a[href]');
      if (!link && ARXIV_ID.test(text)) {
        link = doc.createElement('a');
        link.setAttribute('href', `https://arxiv.org/abs/${text}`);
        link.textContent = elsewhere.includes(text) ? link.getAttribute('href') : `arXiv:${text}`;
        el.replaceChildren(link);
      } else if (link && /^(?:Document|Link)$/.test(text)) {
        const href = link.getAttribute('href').replace(DOI_URL, 'https://doi.org/');
        link.setAttribute('href', href);
        link.textContent = href;
      }
      const key = link ? sameAddress(link.getAttribute('href')) : text;
      return !seen.has(key) && !(link && elsewhere.includes(link.getAttribute('href'))) && seen.add(key);
    });
    before.nodeValue = before.nodeValue.replace(/External Links:\s*$/, '');
    links.replaceChildren(...shown.flatMap((el, i) => (i ? [doc.createTextNode(' '), el] : [el])));
  });
}

/** 作者年份式的列表，年份常常只写在标签「Deser (1970)」里，标签一删就没了：补在作者后面 */
function keepYear(item, label) {
  const year = /(?<!\d)(?:19|20)\d\d(?!\d)[a-z]?/.exec(label)?.[0];
  if (!year) return;
  const copy = item.cloneNode(true);
  copy.querySelectorAll('.ltx_tag, .ltx_bib_links, .ltx_bib_title, .ltx_bib_pages, .ltx_bib_volume, .ltx_bib_number, a[href]').forEach((el) => el.remove());
  if (YEAR.test(copy.textContent.replace(/arXiv:\S+|https?:\S+/gi, ''))) return;
  const note = item.ownerDocument.createTextNode(` (${year})`);
  const author = item.querySelector('.ltx_bib_author');
  const blocks = Array.from(item.querySelectorAll('.ltx_bibblock')).filter((el) => !el.querySelector('.ltx_bib_links'));
  if (author) author.after(note);
  else (blocks[blocks.length - 1] || item).append(note);
}

/** 作者年份式引用里 LaTeXML 多写的逗号：「Manski,, 2004」「Yang et al., (2024)」 */
function tidyCites(doc) {
  const tidy = (node) => node.childNodes.forEach((child) => {
    if (child.nodeType !== 3) { tidy(child); return; }
    const text = child.nodeValue.replace(/,,(?=\s*\d{4})/g, ',').replace(/,(?=\s*\(\d{4}[a-z]?[),;])/g, '');
    if (text !== child.nodeValue) child.nodeValue = text;
  });
  doc.querySelectorAll('cite.ltx_cite').forEach(tidy);
}

/**
 * 正文引用和参考文献改成脚注（[^13]），与期刊导出一致：Obsidian 里能悬停预览、点击跳转。
 * 数字式引用 [35, 2] 整组换成脚注；作者年份式保留文字，在后面加脚注。
 * 文内交叉引用（Section/Figure/Equation）没有目标可跳，只保留文字；外部链接（代码、数据、参考文献的 DOI）照原样留着。
 */
export function preprocessReferences(doc) {
  const items = Array.from(doc.querySelectorAll('.ltx_biblist .ltx_bibitem'));
  const numbers = new Map(items.map((item, i) => [item.getAttribute('id'), i + 1]).filter(([id]) => id));
  // 参考文献列表里显示的编号：「[66]」→ 66；作者年份式没有
  const labels = new Map(items.map((item) => [
    item.getAttribute('id'),
    /^[[(]?(\d+)[\])]?$/.exec(collapse(item.querySelector('.ltx_tag_bibitem, .ltx_tag')?.textContent))?.[1],
  ]));
  let cited = false;

  const cite = (a) => {
    const n = numbers.get((a.getAttribute('href') || '').slice(1));
    // 代码块和算法里不能放脚注，留原文
    if (!n || a.closest('.ltx_listing, .ltx_verbatim, pre, figure.ltx_float_algorithm')) return '';
    cited = true;
    return CITE_REF(n);
  };
  tidyCites(doc);
  // 补充材料有自己的参考文献，前缀不同（#as1_bib.bib3）：按编号表认，不按前缀
  const isCite = (a) => numbers.has((a.getAttribute('href') || '').slice(1));
  doc.querySelectorAll('cite.ltx_cite').forEach((el) => {
    const links = Array.from(el.querySelectorAll('a[href^="#"]')).filter(isCite);
    if (!links.length) return;
    const numeric = links.every((a) => /^\W*\d+\W*$/.test(a.textContent));
    const rest = links.reduce((text, a) => text.replace(a.textContent, ''), el.textContent);
    if (!numeric || /[^\s[\](),;]/.test(rest)) return; // 「[1–5]」的横线要留着，否则像只引了两篇
    const refs = links.map(cite);
    if (refs.every(Boolean)) el.replaceWith(doc.createTextNode(refs.join('')));
  });
  doc.querySelectorAll('a.ltx_ref, a[href^="#"]').forEach((a) => {
    const href = a.getAttribute('href') || '';
    if (!href.startsWith('#') && !a.classList.contains('ltx_ref')) return;
    const url = !a.closest(PLAIN_ONLY) && a.textContent.trim() && outsideUrl(a);
    if (url) {
      const link = doc.createElement('a'); // 不带 class：斜体、等宽这些字体规则会把链接盖掉
      link.setAttribute('href', url);
      link.append(...a.childNodes);
      a.replaceWith(link);
      return;
    }
    const text = a.textContent;
    const ref = isCite(a) ? cite(a) : '';
    // 「[35, Section 2]」这类带说明的数字引用：编号本身就是脚注号
    if (ref && /^\d+$/.test(text.trim())) {
      a.replaceWith(doc.createTextNode(ref));
      return;
    }
    // 「Rabe and Staats [66]」整段都是链接：末尾的编号由脚注代替；「[2021]」这种年份和编号对不上，保留
    const tail = ref ? /\s*(?:\[(\d+)\]|\((\d+)\))\s*$/.exec(text) : null;
    const repeated = tail && (tail[1] || tail[2]) === labels.get(href.slice(1));
    a.replaceWith(doc.createTextNode(`${repeated ? text.slice(0, tail.index) : text}${ref}`));
  });

  doc.querySelectorAll('.ltx_biblist').forEach((list) => {
    const container = doc.createElement('div');
    list.querySelectorAll('.ltx_bibitem').forEach((item) => {
      const tag = item.querySelector('.ltx_tag_bibitem, .ltx_tag');
      item.querySelectorAll('.ltx_bib_cited').forEach((el) => el.remove()); // 「Cited by: §1, §5.2」是 arXiv 加的回跳，在笔记里没处可跳
      if (tag) keepYear(item, collapse(tag.textContent));
      tag?.remove();
      showAddresses(item);
      const p = doc.createElement('p');
      // 正文一处都没引用时脚注会被渲染器丢掉，退回普通编号
      const n = numbers.get(item.getAttribute('id')) || items.indexOf(item) + 1;
      p.appendChild(doc.createTextNode(cited ? `${BIB_DEF(n)} ` : `[${n}] `));
      const blocks = Array.from(item.querySelectorAll('.ltx_bibblock'));
      (blocks.length ? blocks : [item]).forEach((block, index) => {
        if (index > 0) p.appendChild(doc.createTextNode(' '));
        while (block.firstChild) p.appendChild(block.firstChild);
      });
      container.appendChild(p);
    });
    list.replaceWith(container);
  });
}

/**
 * 脚注（含作者 thanks）转成标准 Markdown 脚注 [^n]。
 * 只有 footnotemark 的重复标记复用同一个脚注。
 */
export function preprocessNotes(doc) {
  const definitions = [];
  const byMark = new Map();

  const notes = Array.from(doc.querySelectorAll('.ltx_note'))
    .filter((note) => !note.parentElement?.closest('.ltx_note'));

  const textCache = new Map();
  const noteText = (note) => {
    if (textCache.has(note)) return textCache.get(note);
    const contentEl = note.querySelector('.ltx_note_content');
    let text = '';
    if (contentEl) {
      const clone = contentEl.cloneNode(true);
      clone.querySelectorAll('.ltx_note_mark, .ltx_note_type, .ltx_tag_note').forEach((el) => el.remove());
      // 脚注不经过 Turndown：链接在这里写成 Markdown；文字就是网址的不用写两遍
      clone.querySelectorAll('a[href^="http"]').forEach((a) => {
        const label = collapse(a.textContent);
        const href = a.getAttribute('href');
        if (label && label !== href) a.replaceWith(doc.createTextNode(`[${label.replace(/[[\]]/g, '\\$&')}](${href})`));
      });
      text = collapse(clone.textContent);
    }
    textCache.set(note, text);
    return text;
  };
  const markOf = (note) => {
    const markEl = note.querySelector('.ltx_note_mark');
    return markEl ? collapse(markEl.textContent) : '';
  };
  const isMarkOnly = (note) => note.classList.contains('ltx_role_footnotemark') || !noteText(note);
  const isTextOnly = (note) => note.classList.contains('ltx_role_footnotetext');

  // \footnotemark 可能出现在对应 \footnotetext 之前：先按 mark 收集 footnotetext
  const textByMark = new Map();
  notes.forEach((note) => {
    if (isTextOnly(note) && noteText(note)) {
      const mark = markOf(note);
      if (mark && !textByMark.has(mark)) textByMark.set(mark, note);
    }
  });
  const usedTextNotes = new Set();
  const markOnlyMarks = new Set(notes.filter((n) => !isTextOnly(n) && isMarkOnly(n)).map(markOf).filter(Boolean));

  notes.forEach((note) => {
    const mark = markOf(note);
    let number;
    if (isTextOnly(note)) {
      if (usedTextNotes.has(note)) {
        note.remove();
        return;
      }
      if (mark && markOnlyMarks.has(mark) && !byMark.has(mark)) {
        // 引用点（footnotemark）在后面：先登记定义，引用点到时复用编号
        definitions.push(noteText(note));
        byMark.set(mark, definitions.length);
        note.remove();
        return;
      }
      // R1-02：\footnotetext 在正文里没有引用点（如 LoRA 的版本说明、BERT 表注），
      // 输出成就地的引用块，不生成孤立的 [^n] 定义
      const text = noteText(note);
      const block = doc.createElement('blockquote');
      block.textContent = text;
      note.replaceWith(block);
      return;
    }
    if (isMarkOnly(note)) {
      number = byMark.get(mark);
      if (!number) {
        const textNote = mark && textByMark.get(mark);
        if (textNote && !usedTextNotes.has(textNote)) {
          definitions.push(noteText(textNote));
          number = definitions.length;
          byMark.set(mark, number);
          usedTextNotes.add(textNote);
        } else {
          note.remove();
          return;
        }
      }
    } else {
      definitions.push(noteText(note));
      number = definitions.length;
      if (mark && !byMark.has(mark)) byMark.set(mark, number);
    }
    note.replaceWith(doc.createTextNode(FOOTNOTE_REF(number)));
  });

  // 标题里的 pubnotes（如 "Thanks: ..."）同样转成脚注，避免混进标题
  doc.querySelectorAll('.ltx_pubnotes').forEach((pubnotes) => {
    const refs = [];
    pubnotes.querySelectorAll('.ltx_pubnote').forEach((pubnote) => {
      const clone = pubnote.cloneNode(true);
      clone.querySelectorAll('.ltx_note_name').forEach((el) => el.remove());
      const text = collapse(clone.textContent);
      if (!text) return;
      definitions.push(text);
      refs.push(FOOTNOTE_REF(definitions.length));
    });
    pubnotes.replaceWith(doc.createTextNode(refs.join('')));
  });

  return definitions;
}

/** LaTeXML 常输出 href="mailto:" 的空链接，把邮箱文本补进去 */
export function fixEmptyMailto(doc) {
  doc.querySelectorAll('a[href]').forEach((a) => {
    const href = (a.getAttribute('href') || '').trim();
    if (!/^mailto:\s*$/i.test(href)) return;
    const text = collapse(a.textContent);
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) {
      a.setAttribute('href', `mailto:${text}`);
    } else {
      a.replaceWith(doc.createTextNode(a.textContent));
    }
  });
}

/** 还原脚注引用并在文末追加脚注定义（在公式还原之前调用，定义里可能有公式占位） */
export function appendFootnotes(markdown, definitions = []) {
  let result = markdown.replace(/[ \t]*ARXIVMDFNREF(\d+)END/g, (_, n) => `[^note-${n}]`);
  if (definitions.length) {
    const defs = definitions.map((text, i) => `[^note-${i + 1}]: ${text}`).join('\n');
    result = `${result.replace(/\s+$/, '')}\n\n${defs}\n`;
  }
  return result;
}

/** 还原引用脚注；参考文献条目之间不留空行（在 postProcessMarkdown 之后调用） */
export function finalizeReferences(markdown) {
  return markdown
    // ar5iv 的「Tay et al. [80]」只有编号是链接，外面的方括号不再需要；「[35, Section 2]」里还有文字，保留
    .replace(/\\\[((?:ARXIVMDCITE\d+END[\s,;]*)+)\\\]/g, (_, refs) => refs.replace(/[\s,;]+/g, ''))
    .replace(/[ \t]*((?:ARXIVMDCITE\d+END)+)/g, (_, refs) => refs.replace(/ARXIVMDCITE(\d+)END/g, '[^$1]'))
    .replace(/\n{2,}(?=ARXIVMDBIBDEF(?!1END))/g, '\n')
    .replace(/ARXIVMDBIBDEF(\d+)END/g, '[^$1]:')
    .replace(/et al\.,,/g, 'et al.,'); // 个别 bst 样式让 LaTeXML 多输出一个逗号
}

/**
 * 新版 arXiv HTML 用 <object type="image/svg+xml" data="..."> 嵌入 SVG 图。
 * Turndown 会把没有文字的 object 当空节点丢掉，这里先换成 <img>，交给图片规则处理。
 */
export function convertImageObjects(doc) {
  doc.querySelectorAll('object, embed').forEach((node) => {
    const type = (node.getAttribute('type') || '').toLowerCase();
    const data = node.getAttribute('data') || node.getAttribute('src') || '';
    if (!data) return;
    if (!type.startsWith('image/') && !/\.(svg|png|jpe?g|gif|webp)(\?|#|$)/i.test(data)) return;
    const img = doc.createElement('img');
    img.setAttribute('src', data);
    img.setAttribute('alt', node.getAttribute('aria-label') || node.getAttribute('title') || 'figure');
    ['width', 'height'].forEach((side) => node.hasAttribute(side) && img.setAttribute(side, node.getAttribute(side)));
    node.replaceWith(img);
  });
}

const ICON_SIZE = [8, 24]; // 像素：网页上和一行字差不多高；更小的（1×1）是网页标错了尺寸的真图

/**
 * 表格和图表标题里，名字前面的小图标（模型、机构的 logo）：网页上只有一行字高，到笔记里按原图大小显示（常见 640×640），把表格撑开。
 * 名字就在后面，去掉不少信息。单独占一格的小图、数字或公式前的箭头、文字后面的标记有自己的意思，都留着。
 */
export function dropNameIcons(doc) {
  doc.querySelectorAll('td img, th img, figcaption img').forEach((img) => {
    const sides = ['width', 'height'].map((side) => Number(img.getAttribute(side)));
    if (!sides.every((px) => px >= ICON_SIZE[0] && px <= ICON_SIZE[1])) return;
    const cell = img.closest('td, th, figcaption');
    const mark = doc.createTextNode('\uE000');
    img.before(mark);
    const [before, after] = cell.textContent.split('\uE000');
    mark.remove();
    if (/^\s*(?:(?:Table|Figure)\s+[\w.]+:?\s*)?$/.test(before) && /^\s*\p{L}/u.test(after) && !/^\s*(?:ARXIVMD|MATH(?:BLOCK|INLINE)START)/.test(after)) img.remove();
  });
}
