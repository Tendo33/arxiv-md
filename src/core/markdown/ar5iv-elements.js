import { copyChildren } from '../../utils/dom.js';
import logger from '../../utils/logger.js';
import { resolvePaperAssetUrl } from './paper-assets.js';
import { markStyledHeadings } from './plain-tex.js';

/**
 * 代码清单（lstlisting）的文字：一行一个 .ltx_listingline，保留缩进。
 * 去掉行号；␣ 是排版出来的可见空格，’ 和 ‘ 是排版后的 ' 和 `，都还原。
 */
function listingText(listing) {
  return Array.from(listing.querySelectorAll('.ltx_listingline'), (line) => {
    let text = '';
    for (const child of line.childNodes) {
      if (child.nodeType === 1 && child.classList.contains('ltx_tag')) continue;
      // 行号和代码之间的换行、缩进来自网页源码，不是代码
      if (!text && child.nodeType === 3 && /^\s*\n\s*$/.test(child.textContent)) continue;
      text += child.textContent;
    }
    return text.replace(/␣/g, ' ').replace(/’/g, '\'').replace(/‘/g, '`').trimEnd();
  }).join('\n').replace(/^\n+|\s+$/g, '');
}

/** 正文里每行只有一格、又没画线的「表」：作者单位之类，只是换行 */
function isLines(tabular, rows) {
  return rows.every((row) => row.children.length === 1)
    && !tabular.closest('.ltx_table, .ltx_tabular .ltx_td')
    && !tabular.querySelector('[class*="ltx_border_"]');
}

/** 表格外面包着加粗、斜体的 <span>：从表格处切成前后两段，记号才不会把整张表包住 */
function liftOutOfText(table) {
  if (table.parentElement.closest('td, th, .ltx_td')) return; // 格子里的小表留在格子里
  for (let box = table.parentElement; box && /^(?:SPAN|STRONG|B|EM|I)$/.test(box.nodeName); box = table.parentElement) {
    const after = box.cloneNode(false);
    while (table.nextSibling) after.appendChild(table.nextSibling);
    box.after(table, after);
    [box, after].forEach((part) => { if (!part.textContent.trim() && !part.querySelector('img, object, table')) part.remove(); });
  }
}

/**
 * 预处理：清理 ar5iv 特有元素
 */
export function preprocessAr5ivElements(doc, options = {}) {
  markStyledHeadings(doc);
  // 标题里的换行要留成空格，否则 Markdown 标题和 YAML 会被拆开
  doc.querySelectorAll('h1, h2, h3, h4, h5, h6, .ltx_title').forEach((heading) => {
    heading.querySelectorAll('br, .ltx_break').forEach((br) => {
      br.replaceWith(doc.createTextNode(' '));
    });
  });

  // 处理章节标题中的编号标签
  doc
    .querySelectorAll(
      '.ltx_title_section, .ltx_title_appendix, .ltx_title_subsection, .ltx_title_subsubsection, .ltx_title_paragraph',
    )
    .forEach((title) => {
      const tagEl = title.querySelector('.ltx_tag');
      if (tagEl) {
        const tagText = tagEl.textContent.trim();
        tagEl.remove();
        if (tagText && title.firstChild) {
          title.insertBefore(
            doc.createTextNode(tagText + ' '),
            title.firstChild,
          );
        }
      }
    });

  // 换行两侧是两段文字，直接删掉会粘在一起（DeepSeek-AIresearch@deepseek.com）
  doc.querySelectorAll('br.ltx_break').forEach((br) => br.replaceWith(doc.createTextNode(' ')));

  // 移除不需要转换的元素
  [
    '.ltx_pagination',
    '.ltx_break',
    '.ltx_rule',
    '.ltx_dates',
    '.ar5iv-feedback',
  ].forEach((selector) =>
    doc.querySelectorAll(selector).forEach((el) => el.remove()),
  );

  // 图片相对路径按来源页解析。ar5iv 是根路径，官方 HTML 是带版本号的相对路径。
  const assetPageUrl = options.assetPageUrl;
  doc.querySelectorAll('img').forEach((img) => {
    const src = img.getAttribute('src');
    const resolved = resolvePaperAssetUrl(src, assetPageUrl);
    if (resolved) img.setAttribute('src', resolved);
  });

  // 处理参考文献列表
  doc.querySelectorAll('.ltx_bibitem').forEach((bibitem) => {
    const tag = bibitem.querySelector('.ltx_tag');
    const tagText = tag ? tag.textContent.trim() : '';
    const bibblocEl = bibitem.querySelector('.ltx_bibblock');
    if (tagText && bibblocEl) {
      // AR-04：标签文字走 textContent（以前插进 HTML 字符串，含 < 的标签会被当成标记）
      const tagSpan = doc.createElement('span');
      tagSpan.className = 'ltx_bib_tag';
      tagSpan.textContent = tagText;
      const rest = copyChildren(bibblocEl, doc.createDocumentFragment());
      bibitem.replaceChildren(tagSpan, ' ', rest);
    }
  });

  // 处理代码块（但排除算法块内的 listing，它们需要特殊处理）
  doc
    .querySelectorAll('.ltx_listing, .ltx_verbatim, pre.ltx_code')
    .forEach((code) => {
      // 跳过算法块内的 listing，稍后会单独处理
      if (code.closest('figure.ltx_float_algorithm')) {
        return;
      }
      if (code.matches('.ltx_listing') && code.querySelector('.ltx_listingline')) {
        // 表格里放不下多行代码块，仍用行内代码
        const inTable = code.closest('.ltx_tabular, table');
        const block = doc.createElement(inTable ? 'code' : 'pre');
        if (!inTable) block.className = code.className;
        block.textContent = listingText(code);
        code.replaceWith(block);
        return;
      }
      if (!code.querySelector('code')) {
        // Build the node instead of interpolating textContent into innerHTML:
        // that re-parsed the text as HTML, so `#include <stdio.h>` lost `<stdio.h>`.
        const inner = doc.createElement('code');
        inner.textContent = code.textContent;
        code.replaceChildren(inner);
      }
    });

  // 处理引用块
  doc.querySelectorAll('.ltx_quote').forEach((quote) => {
    if (quote.tagName !== 'BLOCKQUOTE') {
      const blockquote = doc.createElement('blockquote');
      copyChildren(quote, blockquote);
      quote.replaceWith(blockquote);
    }
  });

  // 【关键】处理 span.ltx_tabular 伪表格
  // 统一转换为标准 HTML table，保留 colspan/rowspan 属性
  // 从里往外换：格子里还套着表的，里面的先换好。脚注里的不换，脚注放不下表格
  Array.from(doc.querySelectorAll('span.ltx_tabular, div.ltx_tabular')).reverse()
    .forEach((tabular) => {
      try {
        if (tabular.closest('.ltx_note')) return;
        // 行可能直接放在表里，也可能外面还有一层 ltx_thead、ltx_tbody
        const rows = Array.from(tabular.children).flatMap((el) => (
          /\bltx_t(?:head|body|foot)\b/.test(el.className) ? Array.from(el.children) : [el]
        )).filter((el) => el.classList.contains('ltx_tr'));
        if (rows.length === 0) return;
        if (isLines(tabular, rows)) {
          if (rows.some((row) => row.textContent.trim().length < 2)) return; // t 下面一个逗号，叠成一个字母「ț」
          const lines = doc.createElement('span');
          rows.forEach((row, i) => {
            if (i) lines.appendChild(doc.createElement('br'));
            Array.from(row.children).forEach((cell) => copyChildren(cell, lines));
          });
          tabular.replaceWith(lines);
          return;
        }

        const table = doc.createElement('table');
        table.className = 'ltx_tabular';
        const tbody = doc.createElement('tbody');
        const thead = doc.createElement('thead');

        rows.forEach((row, rowIdx) => {
          const tr = doc.createElement('tr');
          const cells = row.querySelectorAll(
            ':scope > .ltx_td, :scope > .ltx_th',
          );

          cells.forEach((cell) => {
            // 判断是否是表头单元格
            const isHeader =
              cell.classList.contains('ltx_th') || rowIdx === 0;
            const cellEl = doc.createElement(isHeader ? 'th' : 'td');
            cellEl.className = cell.className; // 横线要留着：靠它认出表头到哪一行

            // 提取 colspan 属性 (优先从 HTML 属性，其次从 class ltx_colspan_N)
            const colspanAttr = cell.getAttribute('colspan');
            const colspanMatch = cell.className.match(/ltx_colspan_(\d+)/);
            if (colspanAttr && colspanAttr !== '1') {
              cellEl.setAttribute('colspan', colspanAttr);
            } else if (colspanMatch) {
              cellEl.setAttribute('colspan', colspanMatch[1]);
            }

            // 提取 rowspan 属性 (优先从 HTML 属性，其次从 class ltx_rowspan_N)
            const rowspanAttr = cell.getAttribute('rowspan');
            const rowspanMatch = cell.className.match(/ltx_rowspan_(\d+)/);
            if (rowspanAttr && rowspanAttr !== '1') {
              cellEl.setAttribute('rowspan', rowspanAttr);
            } else if (rowspanMatch) {
              cellEl.setAttribute('rowspan', rowspanMatch[1]);
            }

            // 复制内容
            copyChildren(cell, cellEl);
            tr.appendChild(cellEl);
          });

          if (tr.children.length > 0) {
            (row.parentElement.classList.contains('ltx_thead') ? thead : tbody).appendChild(tr);
          }
        });

        if (thead.children.length + tbody.children.length > 0) {
          if (thead.children.length) table.appendChild(thead);
          table.appendChild(tbody);
          tabular.replaceWith(table);
          liftOutOfText(table);
          logger.debug(`ltx_tabular 转为 HTML table (${rows.length} 行)`);
        }
      } catch (e) {
        logger.error('转换伪表格失败:', e);
      }
    });

  // 【关键】处理 Algorithm 伪代码块
  doc.querySelectorAll('figure.ltx_float_algorithm').forEach((alg) => {
    try {
      const caption = alg.querySelector('figcaption');
      const captionText = caption ? caption.textContent.trim() : 'Algorithm';

      // 收集所有算法内容（按 DOM 顺序）
      const steps = [];

      // 1. 首先提取 Input 段落（通常在第一个 ltx_flex_cell 中）
      const inputParagraphs = alg.querySelectorAll('.ltx_flex_cell > p.ltx_p, .ltx_flex_cell > .ltx_p');
      inputParagraphs.forEach((p, idx) => {
        // 只取第一个作为 Input
        if (idx === 0) {
          const text = p.textContent.trim();
          if (text) steps.push(text);
        }
      });

      // 2. 提取算法步骤：按出现顺序取每一行和每一段代码，两者可以混排，代码也可以有几段
      const isCode = (el) => el.classList.contains('ltx_lstlisting') && el.querySelector('.ltx_listingline');
      const blocks = Array.from(alg.querySelectorAll('.ltx_lstlisting, .ltx_listingline'))
        .filter((el) => isCode(el) || el.classList.contains('ltx_listingline'));
      const inner = new Set(blocks.flatMap((el) => Array.from(el.querySelectorAll('.ltx_lstlisting, .ltx_listingline'))));

      blocks.filter((el) => !inner.has(el)).forEach((line) => {
        // 用 lstlisting 排的是真代码，缩进有意义，整段原样取
        if (isCode(line)) {
          steps.push(listingText(line));
          return;
        }
        // 提取行号（在 .ltx_tag 或 .ltx_tag_listingline 中）
        const tagEl = line.querySelector('.ltx_tag_listingline, .ltx_tag');
        const lineNum = tagEl ? tagEl.textContent.trim() : '';

        // 提取行内容（排除行号标签）
        let lineContent = '';
        line.childNodes.forEach((child) => {
          if (child.nodeType === 3) {
            lineContent += child.textContent;
          } else if (child.nodeType === 1) {
            // 跳过行号标签
            if (child.classList &&
              (child.classList.contains('ltx_tag') ||
                child.classList.contains('ltx_tag_listingline'))) {
              return;
            }
            lineContent += child.textContent;
          }
        });

        lineContent = lineContent.trim();
        if (lineContent || lineNum) {
          steps.push(lineNum ? `${lineNum} ${lineContent}` : lineContent);
        }
      });

      // 3. 提取 Output 段落（通常在最后一个 ltx_flex_cell 中）
      if (inputParagraphs.length > 1) {
        const lastP = inputParagraphs[inputParagraphs.length - 1];
        const text = lastP.textContent.trim();
        if (text) steps.push(text);
      }

      if (steps.length > 0) {
        const pre = doc.createElement('pre');
        const code = doc.createElement('code');
        code.textContent = `${captionText}\n${'─'.repeat(40)}\n${steps.join('\n')}`;
        pre.appendChild(code);
        pre.className = 'ltx_algorithm_converted';
        alg.replaceWith(pre);
        logger.debug(`转换 Algorithm 为代码块 (${steps.length} 行): ${captionText}`);
      } else {
        // 兜底处理：直接提取所有文本内容
        const fallbackText = alg.textContent.replace(/\s+/g, ' ').trim();
        if (fallbackText) {
          const pre = doc.createElement('pre');
          const code = doc.createElement('code');
          code.textContent = `${captionText}\n${'─'.repeat(40)}\n${fallbackText}`;
          pre.appendChild(code);
          pre.className = 'ltx_algorithm_converted';
          alg.replaceWith(pre);
          logger.warn('Algorithm 使用兜底文本提取:', captionText);
        } else {
          logger.warn('Algorithm 未找到内容:', captionText);
        }
      }
    } catch (e) {
      logger.error('转换 Algorithm 失败:', e);
    }
  });

  // 下划线多半标第二好的成绩（图注里写着 underlined = second best）；删除线丢了意思会反过来。
  // Markdown 没有下划线，用 <u>；包在里面而不是换掉外层，同一个 span 可能还有加粗
  const lineMarks = [
    ['u', '.ltx_underline, .ltx_framed_underline, .ltx_ulem_uline, .ltx_ulem_uuline, .ltx_ulem_uwave, .ltx_ulem_dashuline, .ltx_ulem_dotuline'],
    ['s', '.ltx_ulem_sout, .ltx_ulem_xout'],
  ];
  lineMarks.forEach(([tag, selector]) => doc.querySelectorAll(selector).forEach((el) => {
    if (!el.textContent.trim() || el.closest('u, s, h1, h2, h3, h4, h5, h6, figcaption, pre, code')) return;
    if (el.querySelector('table, p, div, ul, ol, pre, figure')) return;
    // 只划一个词里的几个字母（拼缩写：<u>G</u>rassmannian）会把词拆开，搜不到，不留
    if (tag === 'u' && (/[\p{L}]$/u.test(el.previousSibling?.textContent || '') && /^\p{L}/u.test(el.textContent)
      || /^\p{L}/u.test(el.nextSibling?.textContent || '') && /\p{L}$/u.test(el.textContent))) return;
    const mark = doc.createElement(tag);
    while (el.firstChild) mark.appendChild(el.firstChild);
    el.appendChild(mark);
  }));

  // 【关键】处理加粗文本 (ltx_font_bold)
  doc.querySelectorAll('.ltx_font_bold, .ltx_text_bold').forEach((bold) => {
    // 不处理已经在 strong/b 标签中的
    if (bold.closest('strong') || bold.closest('b')) return;
    // 不处理标题中的
    if (bold.closest('h1, h2, h3, h4, h5, h6, figcaption')) return;

    const strong = doc.createElement('strong');
    copyChildren(bold, strong);
    bold.replaceWith(strong);
  });

  // 处理斜体文本 (ltx_font_italic, ltx_emph)
  doc.querySelectorAll('.ltx_font_italic, .ltx_emph').forEach((italic) => {
    if (italic.closest('em') || italic.closest('i')) return;
    if (italic.closest('h1, h2, h3, h4, h5, h6')) return;

    const em = doc.createElement('em');
    copyChildren(italic, em);
    italic.replaceWith(em);
  });

  logger.debug('ar5iv 元素清理完成');
}
