import { copyChildren, replaceInTextNodes } from '../../utils/dom.js';
import { gatherPlaces } from './author-places.js';

// 只承载机构名的作者条目（"Stanford University  CZ Biohub" 之类）：
// 删掉脚注角标后，文字里出现机构词且没有个人姓名的痕迹
const AFFILIATION_ONLY_RE = /^[\d\s]*(?:.*\b(?:University|Universität|Institute|Institution|Laborator(?:y|ies)|Department|Dept\.?|School|College|Academy|Research|Center|Centre|Biohub|Inc\.?|Corp\.?|Ltd\.?|GmbH|LLC)\b)/i;

/** 名字两头的换行会变成「Name ,」，去掉；名字里面、名字和上标之间的空格留着。同一格里几个人用大空格隔开的，写成逗号 */
function tidyNames(person) {
  person.querySelectorAll('a img, a object').forEach((icon) => { // 名字前的 ORCID 图标
    if (/orcid/i.test(`${icon.getAttribute('src') || icon.getAttribute('data')} ${icon.getAttribute('alt')}`)) {
      if (icon.nextSibling?.nodeType === 3) icon.nextSibling.nodeValue = icon.nextSibling.nodeValue.trimStart();
      icon.remove();
    }
  });
  person.normalize();
  const texts = [];
  const walk = (el) => el.childNodes.forEach((node) => { if (node.nodeType === 3) texts.push(node); else if (node.nodeType === 1 && !node.matches('math, .ltx_note')) walk(node); });
  walk(person);
  const trim = (list, pattern) => { for (const text of list) { text.nodeValue = text.nodeValue.replace(pattern, ''); if (text.nodeValue) break; } };
  trim(texts, /^\s+/);
  trim([...texts].reverse(), /\s+$/);
  if (person.querySelector('p, .ltx_p, br, table')) { // 一行一项的：名字、单位、邮箱
    texts.forEach((text) => { if (!text.nodeValue.trim() && !text.parentElement.closest('.ltx_p, p')) text.remove(); });
    return;
  }
  texts.forEach((text) => {
    text.nodeValue = text.nodeValue.replace(/(?<![,;&\s])(?:\s*(?:[\u2002\u2003]|\u00a0{3}))+\s*(?=(?:and\s+)?\p{Lu})/gu, (gap, at) => (at || text !== texts[0] ? ', ' : gap));
  });
}

/** 整份名单在网页里写了两遍：留第一遍，单位可能写在第二遍 */
function dropRepeatedNames(doc) {
  const listed = new Map();
  doc.querySelectorAll('.ltx_authors .ltx_creator').forEach((el) => {
    const name = el.querySelector('.ltx_personname')?.textContent.replace(/\s+/g, ' ').trim();
    if (!name || !/^\p{Lu}[\p{L}'’.-]*(?: [\p{L}'’.-]+){1,4}$/u.test(name)) return;
    const first = listed.get(name);
    if (!first) { listed.set(name, el); return; }
    const notes = el.querySelector('.ltx_author_notes');
    if (notes && !first.querySelector('.ltx_author_notes')) first.append(notes);
    el.remove();
  });
}

/**
 * 预处理：清理作者和元数据格式问题
 */
export function preprocessAuthorsAndMetadata(doc) {
  // 移除 \AND 错误标记
  doc.querySelectorAll('.ltx_ERROR').forEach((el) => {
    if (el.textContent.includes('\\AND')) { el.remove(); return; }
    // LaTeX 内部命令（\seq_if_in:NeF）没被执行，它的参数整段印了出来：「Name-sg=Section,name-sg=section,…」
    if (!/^\\\w+_\w*:\w*$/.test(el.textContent.trim())) return;
    const argument = [];
    for (let next = el.nextSibling; next?.nodeType === 3; next = next.nextSibling) argument.push(next);
    const text = argument.map((part) => part.textContent).join('');
    if (text.split(/[\w-]+=/).length > 8 || !/\p{L}{2,}[,.]?\s+\p{L}{2,}/u.test(text)) argument.forEach((part) => part.remove());
  });

  // 清理脚注标记
  doc.querySelectorAll('.ltx_note_mark, sup.ltx_note_mark').forEach((el) => {
    const text = el.textContent.replace(/footnotemark:\s*/g, '').trim();
    if (text) el.textContent = text;
  });

  // 脚注内容：保留但标记为特殊格式（后续由 Turndown 规则处理）
  // 不再直接删除，改为在 Turndown 中转换为 [注: ...] 格式

  dropRepeatedNames(doc);
  gatherPlaces(doc);

  // 作者行：ar5iv 把 affiliation 和 "Equal contribution / Corresponding author"
  // 也塞进作者流里，直接转出来会变成
  // "Xuan Ouyang   Zefan Cai   Chenlong Zhang Affiliation: UW-Madison   …   \*Equal contribution"。
  // 单位和说明已经由 gatherPlaces 写到下面一行，这里把原来的去掉。
  doc.querySelectorAll('.ltx_authors .ltx_author_notes, .ltx_authors .ltx_role_affiliation').forEach((el) => el.remove());
  doc.querySelectorAll('.ltx_creator').forEach((el) => {
    const person = el.querySelector('.ltx_personname');
    if (!person) return;
    // 没有人物名的 creator 条目只承载单位/邮箱（如 DPO 的 "Stanford University  CZ Biohub"）。
    // 判据要收窄：只有当 personname 以脚注角标开头、且去掉角标后只剩机构名时才删，
    // 否则会把 <span> 包着的真实姓名（<span class="ltx_text">Ada Lovelace</span>）一起删掉。
    const firstMeaningful = Array.from(person.childNodes)
      .find((n) => n.nodeType !== 3 || n.textContent.trim());
    const startsWithNote = firstMeaningful
      && firstMeaningful.nodeType === 1
      && firstMeaningful.classList.contains('ltx_note');
    if (startsWithNote) {
      const text = person.textContent.replace(/\s+/g, ' ').trim();
      if (AFFILIATION_ONLY_RE.test(text)) {
        el.remove();
        return;
      }
    }
    const label = person.textContent.replace(/^[\s*†‡]+|[\s*†‡]+$/g, '');
    if (/^(Equal contribution|Corresponding author|These authors)/i.test(label)) {
      el.remove();
    }
  });
  doc.querySelectorAll('.ltx_personname').forEach(tidyNames);
  doc.querySelectorAll('.ltx_authors .ltx_role_orcid').forEach((el) => { if (!el.textContent.trim()) el.remove(); });
  // 作者容器里 span 之间的换行文本节点会被 Turndown 折成一个空格，
  // 于是 "Name" + ", " 变成 "Name , "。这些节点本身没有语义，直接删。
  doc.querySelectorAll('.ltx_authors, .ltx_authors .ltx_creator, .ltx_authors .ltx_annotated_personname').forEach((part) => {
    Array.from(part.childNodes).forEach((node) => {
      if (node.nodeType === 3 && !node.textContent.trim()) node.remove();
    });
  });
  // 分隔符改成 ", "；紧跟被删掉的 "Equal contribution" 的那个是尾随逗号，直接去掉
  doc.querySelectorAll('.ltx_author_before').forEach((el) => {
    let next = el.nextElementSibling;
    while (next && !next.classList.contains('ltx_creator')) next = next.nextElementSibling;
    if (next) el.textContent = ', ';
    else el.remove();
  });

  // 清理作者分隔符：作者流里的 "Stefan Schoepf & Alexandra Brintrup" 是同一条作者行里的
  // 两个人，换成 ", "；独立出现的 personname（AR-04 场景）仍换成空行。
  doc.querySelectorAll('.ltx_personname').forEach((el) => {
    const inAuthors = el.closest('.ltx_authors') !== null;
    replaceInTextNodes(el, /\s*&\s*/g, inAuthors ? ', ' : '\n\n');
  });
}

/**
 * 预处理：处理 ar5iv 表格
 * 方程式表格 (.ltx_eqn_table) 用于排版多行公式
 * 数据表格 (.ltx_tabular) 是实际数据表格
 *
 * 方程表在 arXiv HTML 里是「每行一个 <tr>，左右两半各在一个 <td> 的 <math> 里」，
 * 直接按占位符摊平会把一条多行公式切成 4 个独立的 $$…$$（见 2611.07226 Eq. 6）。
 * 这里按 tr 分组还原成一条 display 公式：多行包 \begin{aligned}，编号写成 \qquad(6)。
 */
export function preprocessTables(doc, mathMap) {
  // 表格单元格里的块级公式：单元格内不可能放 display 公式，降级成行内，
  // 否则整张表被迫回退成 HTML，而 GitHub / Obsidian 不在 HTML 块里解析 $…$。
  if (mathMap) demoteBlockMathInTableCells(doc, mathMap);
  flattenLineBreakTables(doc);

  doc.querySelectorAll('table').forEach((table) => {
    const isEquationTable =
      table.classList.contains('ltx_eqn_table') ||
      table.classList.contains('ltx_eqn_row') ||
      table.closest('.ltx_equation, .ltx_equationgroup') !== null;
    const hasMathPlaceholder =
      table.textContent.includes('MATHBLOCK') ||
      table.textContent.includes('MATHINLINE');

    if (isEquationTable) {
      if (mathMap) {
        const merged = mergeEquationRows(table, mathMap);
        if (merged) {
          table.replaceWith(doc.createTextNode(`\n\n${merged}\n\n`));
          return;
        }
      }
      const placeholders =
        table.textContent.match(
          /MATHBLOCKSTART\d+MATHBLOCKEND|MATHINLINESTART\d+MATHINLINEEND/g,
        ) || [];
      if (placeholders.length > 0) {
        table.replaceWith(
          doc.createTextNode(`\n\n${placeholders.join('\n\n')}\n\n`),
        );
        return;
      }
      const text = table.textContent.replace(/\s+/g, ' ').trim();
      if (text) {
        table.replaceWith(doc.createTextNode(`\n\n${text}\n\n`));
        return;
      }
      table.remove();
      return;
    }

    const isDataTable =
      table.classList.contains('ltx_tabular') ||
      table.closest('.ltx_table, figure.ltx_table') !== null;

    if (isDataTable || !hasMathPlaceholder) {
      table.removeAttribute('id');
      table.removeAttribute('style');

      const firstRow = table.querySelector('tr');
      const hasHeader =
        table.querySelector('thead') ||
        (firstRow && firstRow.querySelector('th'));

      if (!hasHeader && firstRow) {
        const firstRowCells = firstRow.querySelectorAll('td');
        const isLikelyHeader =
          firstRowCells.length > 0 &&
          Array.from(firstRowCells).some(
            (cell) =>
              cell.textContent.trim().length < 50 &&
              !cell.textContent.includes('.'),
          );

        if (isLikelyHeader) {
          firstRowCells.forEach((td) => {
            const th = doc.createElement('th');
            copyChildren(td, th);
            // 复制 rowspan 和 colspan 属性
            const rowspan = td.getAttribute('rowspan');
            const colspan = td.getAttribute('colspan');
            if (rowspan) th.setAttribute('rowspan', rowspan);
            if (colspan) th.setAttribute('colspan', colspan);
            if (td.getAttribute('class')) th.setAttribute('class', td.getAttribute('class'));
            td.replaceWith(th);
          });
        }
      }

      table.querySelectorAll('td, th').forEach((cell) => {
        // 保留 rowspan 和 colspan 属性用于多行/多列合并
        const rowspan = cell.getAttribute('rowspan');
        const colspan = cell.getAttribute('colspan');

        cell.removeAttribute('id');
        cell.removeAttribute('style');
        // 原文画的横线留着：转表格时靠它认出表头到哪一行为止
        const rules = (cell.getAttribute('class') || '').match(/ltx_border_(?:t+|b+)(?!\S)/g);
        cell.removeAttribute('class');
        if (rules) cell.setAttribute('class', rules.join(' '));

        // 恢复 rowspan 和 colspan 属性
        if (rowspan && rowspan !== '1') {
          cell.setAttribute('rowspan', rowspan);
        }
        if (colspan && colspan !== '1') {
          cell.setAttribute('colspan', colspan);
        }
      });

      table.querySelectorAll('tr').forEach((row) => {
        row.removeAttribute('id');
        row.removeAttribute('style');
        row.removeAttribute('class');
      });
      return;
    }

    // 小表格（可能是布局用）
    const rows = table.querySelectorAll('tr');
    const cells = table.querySelectorAll('td, th');
    if (rows.length <= 3 && cells.length <= 6 && hasMathPlaceholder) {
      table.replaceWith(
        doc.createTextNode(
          `\n\n${table.textContent.replace(/\s+/g, ' ').trim()}\n\n`,
        ),
      );
    }
  });
}

/**
 * \makecell、\shortstack 在单元格里只是换行，LaTeXML 却写成一张单列小表。
 * 留着它，外面整张表只能退回 HTML，里面的公式和引用都不渲染；这里换成 <br>。
 */
function flattenLineBreakTables(doc) {
  Array.from(doc.querySelectorAll('td table, th table')).reverse().forEach((table) => {
    if (table.closest('.ltx_eqn_table, .ltx_equation, .ltx_equationgroup')) return;
    const rows = Array.from(table.querySelectorAll('tr'));
    if (rows.some((row) => row.querySelectorAll('td, th').length > 1)) return;
    const text = doc.createElement('span');
    rows.forEach((row) => {
      // few- / shot 换行前的连字符后面不加空格
      if (text.childNodes.length && !/[a-z]-\s*$/i.test(text.textContent)) text.appendChild(doc.createElement('br'));
      row.querySelectorAll('td, th').forEach((cell) => {
        while (cell.firstChild) text.appendChild(cell.firstChild);
      });
    });
    table.replaceWith(text);
  });
}

const MATH_PLACEHOLDER_RE = /MATHBLOCKSTART(\d+)MATHBLOCKEND|MATHINLINESTART(\d+)MATHINLINEEND/g;

/**
 * 表格单元格里的公式降级为行内。display 公式塞进 <td> 是非法的，而且会让整张表
 * 回退成 HTML（GitHub / Obsidian 都不在 HTML 块里解析 $…$）。
 */
function demoteBlockMathInTableCells(doc, mathMap) {
  doc.querySelectorAll('table').forEach((table) => {
    const isEquationTable =
      table.classList.contains('ltx_eqn_table') ||
      table.classList.contains('ltx_eqn_row') ||
      table.closest('.ltx_equation, .ltx_equationgroup') !== null;
    if (isEquationTable) return;

    table.querySelectorAll('td, th').forEach((cell) => {
      const ids = (cell.textContent.match(MATH_PLACEHOLDER_RE) || []);
      ids.forEach((key) => {
        const entry = mathMap.get(key);
        if (!entry || !entry.isBlock) return;
        entry.isBlock = false;
        // 单元格里的分式用 \dfrac 才不会被压成小号。
        // 一次匹配可选的 d 前缀：\dfrac 原样保留，\frac 升级成 \dfrac
        // （不能用 (?<!d) 排除，它看的是反斜杠前一个字符，会误伤 "2d\frac"）。
        entry.latex = entry.latex.replace(/\\d?frac(?![a-zA-Z])/g, '\\dfrac');
      });
    });
  });
}

/**
 * 把一条方程表（可能多行、左右分列、带编号）还原成一条 display 公式。
 * 返回占位符文本；不能合并时返回 null，交回旧的摊平逻辑。
 */
function mergeEquationRows(table, mathMap) {
  const rows = [];
  table.querySelectorAll('tr').forEach((tr) => {
    const parts = [];
    let number = null;
    let span = 1;
    let blank = false; // 左边那格是空的：接着上一行往下写（对齐在等号处）

    tr.querySelectorAll('td, th').forEach((cell) => {
      if (cell.classList.contains('ltx_eqn_eqno') || cell.querySelector('.ltx_tag_equation, .ltx_tag_equationgroup')) {
        const tag = cell.querySelector('.ltx_tag_equation, .ltx_tag_equationgroup') || cell;
        const m = /\(([^)]+)\)/.exec(tag.textContent);
        if (m) number = m[1].replace(MATH_PLACEHOLDER_RE, (key) => `$${mathMap.get(key)?.latex.trim() ?? ''}$`); // 编号可以是符号：(⋆)
        span = parseInt(cell.getAttribute('rowspan') || '1', 10) || 1;
        return;
      }
      const ids = cell.textContent.match(MATH_PLACEHOLDER_RE) || [];
      if (!ids.length && !parts.length && cell.classList.contains('ltx_td') && !cell.textContent.trim()) blank = true;
      ids.forEach((key) => {
        const entry = mathMap.get(key);
        if (entry && entry.latex.trim()) parts.push(entry.latex.trim());
      });
    });

    if (parts.length) rows.push({ parts, number, span, blank });
  });

  if (!rows.length) return null;

  const formulas = [];
  for (let i = 0; i < rows.length;) {
    const head = rows[i];
    const group = [head];
    const want = Math.max(1, head.span);
    for (let j = 1; j < want && i + j < rows.length; j += 1) {
      if (rows[i + j].number) break;
      group.push(rows[i + j]);
    }
    // 一步步推下来的式子每行一个 <tbody>，续行合进同一条公式；一条公式只能有一个编号，再遇到编号就另起
    let { number } = head;
    for (let next = rows[i + group.length]; !head.blank && next?.blank && !(number && next.number); next = rows[i + group.length]) {
      group.push(next);
      number = number || next.number;
    }
    formulas.push(buildEquationLatex(group, number));
    i += group.length;
  }

  let nextId = mathMap.size; // 编号从 0 连续递增，只加不删
  const placeholders = formulas.map((latex) => {
    const key = `MATHBLOCKSTART${nextId}MATHBLOCKEND`;
    mathMap.set(key, { latex, isBlock: true });
    nextId += 1;
    return key;
  });
  return placeholders.join('\n\n');
}

function buildEquationLatex(group, number) {
  const tag = number ? `\\tag{${number}}` : '';
  if (group.length === 1) {
    return `${group[0].parts.join(' ')}${tag}`;
  }

  const lines = group.map((row) => {
    if (row.blank && !group[0].blank) return `& ${row.parts.join(' ')}`;
    if (row.parts.length === 1) return row.parts[0];
    const [lhs, ...rest] = row.parts;
    const rhs = rest.join('\\quad ');
    return rhs.startsWith('=')
      ? `${lhs} &= ${rhs.replace(/^=\s*/, '')}`
      : `${lhs} & ${rhs}`;
  });
  return `\\begin{aligned}${lines.join(' \\\\ ')}\\end{aligned}${tag}`;
}

/**
 * 预处理：修复列表格式问题
 */
export function preprocessLists(doc) {
  // 移除列表项中的标签元素
  doc
    .querySelectorAll('li .ltx_tag, li .ltx_tag_item, li .ltx_tag_itemize')
    .forEach((tag) => tag.remove());

  // 移除列表项中的孤立 • 符号
  doc.querySelectorAll('li').forEach((li) => {
    const firstChild = li.firstChild;
    if (firstChild && firstChild.nodeType === 3) {
      firstChild.textContent = firstChild.textContent.replace(/^[\s•]+/, '');
    }
    li.querySelectorAll('span').forEach((span) => {
      if (span.textContent.trim() === '•' || span.textContent.trim() === '–') {
        span.remove();
      }
    });
  });

  // 确保列表项内容在同一行
  doc
    .querySelectorAll('li > .ltx_para, li > .ltx_p, li > p')
    .forEach((para) => {
      const parent = para.parentElement;
      if (parent && parent.tagName === 'LI') {
        while (para.firstChild) {
          parent.insertBefore(para.firstChild, para);
        }
        para.remove();
      }
    });
}
