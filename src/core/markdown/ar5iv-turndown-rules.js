import { KEPT_TAG_PREFIX } from './markdown-postprocess.js';
import { resolvePaperAssetUrl } from './paper-assets.js';

export function addAr5ivTurndownRules(turndownService, options = {}) {
  const assetPageUrl = options.assetPageUrl;
  const mathMap = options.mathMap;

  // 表格：能用 GFM 表达的转 GFM；有纵向合并等情况保留去掉 class 的 HTML。
  // 但 Obsidian / GitHub 不渲染 HTML 块里的 $…$ 和 [^n]，所以含公式或引用的合并表格摊开成 GFM。
  turndownService.addRule('arxivTables', {
    filter: 'table',
    replacement: (content, node) => {
      if (isEmptyTable(node)) return '';
      if (isSimpleTable(node) || (!node.querySelector('table') && HAS_MATH_OR_CITE.test(node.textContent))) {
        return '\n\n' + tableToGfm(node, turndownService, mathMap) + '\n\n';
      }
      const clone = node.cloneNode(true);
      keepCellFormatting(clone);
      [clone, ...clone.querySelectorAll('*')].forEach((el) => {
        el.removeAttribute('class');
        el.removeAttribute('id');
        el.removeAttribute('style');
      });
      // 后面会清掉表格以外的标签，<br> 直接消失会让两行的词粘在一起
      clone.querySelectorAll('br').forEach((br) => br.replaceWith(' '));
      const cleanHtml = clone.outerHTML
        // 只去掉表格标签两边的空白；<b>A</b> <b>B</b> 之间的空格是正文
        .replace(/\s*(<\/?(?:table|thead|tbody|tfoot|tr|td|th)(?=[\s>])[^>]*>)\s*/g, '$1')
        .replace(/\n\s*/g, ' ');
      return '\n\n' + cleanHtml + '\n\n';
    },
  });


  // 文字就是网址的链接写成 <网址>：不重复一遍，网址里的下划线也不会被转义
  turndownService.addRule('arxivBareLinks', {
    filter: (node) => node.nodeName === 'A' && /^https?:\/\/[^\s<>]+$/.test(node.getAttribute('href') || '') && node.textContent.trim() === node.getAttribute('href'),
    replacement: (content, node) => `<${node.getAttribute('href')}>`,
  });

  // 自定义规则：处理图片
  turndownService.addRule('arxivImages', {
    filter: 'img',
    replacement: (content, node) => {
      const alt = node.getAttribute('alt') || 'image';
      let src = node.getAttribute('src') || '';

      src = resolvePaperAssetUrl(src, assetPageUrl);

      return src ? `![${alt}](${src})` : '';
    },
  });

  // 自定义规则：处理 ar5iv 的脚注
  turndownService.addRule('footnotes', {
    filter: (node) => {
      if (node.classList) {
        return (
          node.classList.contains('ltx_note') ||
            node.classList.contains('ltx_note_mark') ||
            node.classList.contains('ltx_note_content')
        );
      }
      return false;
    },
    replacement: (content, node) => {
      // 脚注标记：返回上标数字
      if (node.classList.contains('ltx_note_mark')) {
        const num = content.replace(/[^\d]/g, '');
        return num ? `^${num}` : '';
      }
      // 脚注内容：转换为括号注释格式保留
      if (node.classList.contains('ltx_note_content')) {
        const text = content.replace(/\s+/g, ' ').trim();
        return text ? ` [注^: ${text}]` : '';
      }
      return content;
    },
  });

  // 自定义规则：处理 ar5iv 的图片容器 (figure)
  turndownService.addRule('arxivFigures', {
    filter: (node) => {
      return (
        node.nodeName === 'FIGURE' &&
          node.classList &&
          (node.classList.contains('ltx_figure') ||
            node.classList.contains('ltx_table'))
      );
    },
    replacement: (content) => {
      // 保留 figure 内容，添加换行
      return `\n\n${content}\n\n`;
    },
  });

  // 自定义规则：处理图表标题 (figcaption)
  turndownService.addRule('arxivCaptions', {
    filter: (node) => {
      return (
        node.nodeName === 'FIGCAPTION' ||
          (node.classList && node.classList.contains('ltx_caption'))
      );
    },
    replacement: (content) => {
      // 格式化标题
      // (Figure 1:) The model → **Figure 1:** The model；子图的 (a) 不加粗
      const cleanContent = content.replace(/\s+/g, ' ').trim()
        .replace(/^\(((?:[A-Z][\w.]*\s)+[\w.]+)\s*:?\)\s*/, '**$1:** ')
        .replace(/^\((\([^)]+\))\)/, '$1');
      return cleanContent ? `\n\n${cleanContent}\n\n` : '';
    },
  });

  turndownService.addRule('arxivEmphasis', {
    filter: ['strong', 'b', 'em', 'i'],
    replacement: (content, node) => {
      if (!content.trim()) return '';
      return emphasize(/^(?:STRONG|B)$/.test(node.nodeName) ? '**' : '*', content, node);
    },
  });

  // 45 右上角的小圈是度数
  turndownService.addRule('arxivDegrees', {
    filter: (node) => node.nodeName === 'SUP' && node.textContent.trim() === '∘' && /\d\s*$/.test(node.previousSibling?.textContent || ''),
    replacement: () => '°',
  });

  // 上标和下标：10<sup>-5</sup> 拿掉标签就成了 10-5，意思变了
  turndownService.addRule('arxivScripts', {
    filter: (node) => /^SU[PB]$/.test(node.nodeName) && hasMeaningfulScript(node),
    replacement: (content, node) => {
      const tag = `${KEPT_TAG_PREFIX}${node.nodeName.toLowerCase()}`;
      const text = node.textContent.trim().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/[*_$\\`[\]]/g, '\\$&');
      return `<${tag}>${text}</${tag}>`;
    },
  });

  // 自定义规则：处理 ar5iv 的定理/引理/证明等
  turndownService.addRule('arxivTheorems', {
    filter: (node) => {
      if (node.classList) {
        return (
          node.classList.contains('ltx_theorem') ||
            node.classList.contains('ltx_proof') ||
            node.classList.contains('ltx_definition') ||
            node.classList.contains('ltx_lemma') ||
            node.classList.contains('ltx_corollary')
        );
      }
      return false;
    },
    replacement: (content, node) => {
      // 环境自带标题（Theorem 1、Remark 3.1、Proof of …），不再另加类型
      if (node.querySelector(RUNIN_TITLE)) return `\n\n${content.trim()}\n\n`;
      let type = '';
      if (node.classList.contains('ltx_theorem')) type = '**Theorem**';
      else if (node.classList.contains('ltx_proof')) type = '**Proof**';
      else if (node.classList.contains('ltx_definition'))
        type = '**Definition**';
      else if (node.classList.contains('ltx_lemma')) type = '**Lemma**';
      else if (node.classList.contains('ltx_corollary'))
        type = '**Corollary**';

      const cleanContent = content.trim();
      return type
        ? `\n\n${type}: ${cleanContent}\n\n`
        : `\n\n${cleanContent}\n\n`;
    },
  });

  // 自定义规则：处理公式编号标签
  turndownService.addRule('arxivTags', {
    filter: (node) => {
      return node.classList && node.classList.contains('ltx_tag');
    },
    replacement: (content) => {
      // 公式编号：保留在括号中
      const cleanContent = content.trim();
      return cleanContent ? ` (${cleanContent})` : '';
    },
  });

  // 自定义规则：处理 ar5iv 的章节标题
  turndownService.addRule('arxivSectionTitles', {
    filter: (node) => {
      // ar5iv 使用 h2-h6 来表示章节标题，但有特殊的 class
      if (node.nodeName.match(/^H[1-6]$/)) {
        return (
          node.classList &&
            (node.classList.contains('ltx_title') ||
              node.classList.contains('ltx_title_document') ||
              node.classList.contains('ltx_title_section') ||
              node.classList.contains('ltx_title_subsection') ||
              node.classList.contains('ltx_title_subsubsection') ||
              node.classList.contains('ltx_title_paragraph') ||
              node.classList.contains('ltx_title_subparagraph'))
        );
      }
      return false;
    },
    replacement: (content, node) => {
      // 提取标题文本，清理多余空白
      let text = content.replace(/\s+/g, ' ').trim();

      // 移除章节编号中的括号格式，如 "(1)" -> "1"
      text = text.replace(/^\((\d+(?:\.\d+)*)\)\s*/, '$1 ');

      // 论文名字做成图片的（「yimu wordmark」）：写出名字
      if (node.classList.contains('ltx_title_document')) {
        text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, (_, alt) => alt.replace(/[\s_-]*\b(?:word ?mark|logo|icon|image|refer to caption)\b.*$/i, '')).replace(/^\s*:\s*/, '').trim();
      }

      // 换行命令的间距参数「[.12em]」不是标题
      text = text.replace(/\s*\\\[-?[\d.]+\s*(?:em|ex|pt|cm|mm|in)\\\]\s*/g, ' ');

      // 印在段首的小标题自带句号、冒号，单独成行后去掉：「Abstract.」「Keywords:」
      if (!node.classList.contains('ltx_title_document')) {
        text = text.replace(/(?<!\b(?:al|etc|vs|Inc|Jr|resp|U\.S))\s*[.:]+(\**)((?:\s*\[\^[^\]]+\])*)$/, '$1$2');
      }

      // 根据标题级别生成 Markdown
      // LaTeXML 把摘要、致谢这类不编号的整节标成 h6
      const wholeSection = /\bltx_title_(abstract|acknowledgements|keywords|classification)\b/.test(node.className || '');
      const level = wholeSection ? 2 : parseInt(node.nodeName.charAt(1), 10);
      const prefix = '#'.repeat(Math.min(level, 6));

      return `\n\n${prefix} ${text}\n\n`;
    },
  });

  // 自定义规则：移除错误元素
  turndownService.addRule('removeErrors', {
    filter: (node) => {
      return node.classList && node.classList.contains('ltx_ERROR');
    },
    replacement: () => '',
  });

  // 自定义规则：处理遗留的 ltx_tag 元素（如果预处理未完全清理）
  turndownService.addRule('arxivTags2', {
    filter: (node) => {
      return (
        node.classList &&
          (node.classList.contains('ltx_tag_item') ||
            node.classList.contains('ltx_tag_itemize') ||
            node.classList.contains('ltx_tag_enumerate'))
      );
    },
    replacement: () => '', // 移除这些标签，Turndown 会自动处理列表符号
  });

  // 自定义规则：处理 ar5iv 的段落
  turndownService.addRule('arxivParas', {
    filter: (node) => {
      return (
        node.classList &&
          (node.classList.contains('ltx_para') ||
            node.classList.contains('ltx_p'))
      );
    },
    replacement: (content) => {
      const trimmed = content.trim();
      return trimmed ? `\n\n${trimmed}\n\n` : '';
    },
  });

  // 下划线、删除线：先用 keep-*，清理完残留标签再改回 <u>、<s>
  turndownService.addRule('arxivLineMarks', {
    filter: ['u', 's'],
    replacement: (content, node) => {
      const tag = `${KEPT_TAG_PREFIX}${node.nodeName.toLowerCase()}`;
      return content.trim() ? `<${tag}>${content}</${tag}>` : content;
    },
  });

  // 自定义规则：处理加粗文本 (备用规则，如果预处理未完全转换)
  turndownService.addRule('arxivBold', {
    filter: (node) => {
      return (
        node.classList && !/^H[1-6]$/.test(node.nodeName) && // 粗体、斜体的标题还是标题
          (node.classList.contains('ltx_font_bold') ||
            node.classList.contains('ltx_text_bold'))
      );
    },
    replacement: (content) => {
      const trimmed = content.trim();
      return trimmed ? `**${trimmed}**` : '';
    },
  });

  // 自定义规则：处理斜体文本 (备用规则)
  turndownService.addRule('arxivItalic', {
    filter: (node) => {
      return (
        node.classList && !/^H[1-6]$/.test(node.nodeName) && // 粗体、斜体的标题还是标题
          (node.classList.contains('ltx_font_italic') ||
            node.classList.contains('ltx_emph'))
      );
    },
    replacement: (content) => {
      const trimmed = content.trim();
      return trimmed ? `*${trimmed}*` : '';
    },
  });

  // 自定义规则：处理 Algorithm 代码块
  turndownService.addRule('arxivAlgorithm', {
    filter: (node) => {
      return (
        node.classList && node.classList.contains('ltx_algorithm_converted')
      );
    },
    replacement: (content, node) => {
      const code = node.querySelector('code');
      const text = code ? code.textContent : content;
      return `\n\n\`\`\`\n${text}\n\`\`\`\n\n`;
    },
  });

  // 自定义规则：verbatim / listing 代码块，附语言标记（R1-03）
  turndownService.addRule('arxivPre', {
    filter: (node) => node.nodeName === 'PRE' && !node.closest('.ltx_table_text, .ltx_algorithm_converted'),
    replacement: (content, node) => {
      const text = node.textContent.replace(/^\n+|\s+$/g, '');
      if (!text) return '';
      const fence = /```/.test(text) ? '~~~~' : '```';
      let lang = guessCodeLanguage(text);
      // AA3-01：启发式只对 ltx_verbatim 生效，且源 HTML 已标语言（ltx_lst_language_*）时不猜
      if (!lang && node.classList?.contains('ltx_verbatim')
        && !/\bltx_lst_language_/.test(node.className || '') && guessPythonByHints(text)) lang = 'python';
      return `\n\n${fence}${lang}\n${text}\n${fence}\n\n`;
    },
  });

  // 自定义规则：处理文本格式的复杂表格
  turndownService.addRule('arxivTextTable', {
    filter: (node) => {
      return node.classList && node.classList.contains('ltx_table_text');
    },
    replacement: (content, node) => {
      const code = node.querySelector('code');
      if (code) {
        return `\n\n\`\`\`\n${code.textContent}\n\`\`\`\n\n`;
      }
      return content;
    },
  });

  // 定理、备注、证明的标题：一行粗体，不进大纲。最后注册，先于上面按 class 匹配的粗体 / 斜体规则
  turndownService.addRule('arxivRuninTitle', {
    filter: (node) => /\bltx_title_(?:theorem|proof)\b/.test(node.className || ''),
    replacement: (content, node) => {
      const title = node.textContent.replace(/\s+/g, ' ').trim();
      return title ? `\n\n**${title}**\n\n` : '';
    },
  });
}

const RUNIN_TITLE = '.ltx_title_theorem, .ltx_title_proof';

// ---- 粗体、斜体紧挨文字 ----
// CommonMark 里「标点 + ** + 文字」不能结束粗体（**注意：**先 会露出星号），这时在外侧补一个空格。
// 公式和引用这时还是占位符，还原后是 $…$ 和 [^n]，按标点算。
const PUNCT_START = /^(?:[\p{P}\p{S}]|MATH(?:INLINE|BLOCK)START|ARXIVMD)/u;
const PUNCT_END = /(?:[\p{P}\p{S}]|MATH(?:INLINE|BLOCK)END|ARXIVMD[A-Z]+\d+END)$/u;
const PASS_THROUGH = new Set(['SPAN', 'FONT', 'ABBR', 'CITE']);
const EMPHASIS = new Set(['STRONG', 'B', 'EM', 'I']);

/** node 输出的第一段（side 为 firstChild）或最后一段（lastChild）文字；链接、公式、图片等输出以标点开头和结尾，记作 '*' */
function edgeText(node, side, marker) {
  if (node.nodeType === 3) return node.nodeValue;
  if (node.nodeType !== 1) return '';
  if (node.nodeName === 'BR') return ' ';
  // 相邻的 * 和 ** 会连成一串，要看里面的文字
  const transparent = PASS_THROUGH.has(node.nodeName)
    || (node.nodeName === 'A' && !node.hasAttribute('href'))
    || (marker[0] === '*' && EMPHASIS.has(node.nodeName));
  if (!transparent) return '*';
  const next = side === 'firstChild' ? 'nextSibling' : 'previousSibling';
  for (let c = node[side]; c; c = c[next]) {
    const text = edgeText(c, side, marker);
    if (text) return text;
  }
  return '';
}

/** 紧挨着 node 的那段输出文字；没有（段落边缘、外层还是强调标记）时返回 '' */
function adjacentText(node, sibling, marker) {
  const side = sibling === 'nextSibling' ? 'firstChild' : 'lastChild';
  for (let n = node; n; n = n.parentNode) {
    for (let s = n[sibling]; s; s = s[sibling]) {
      const text = edgeText(s, side, marker);
      if (text) return text;
    }
    if (!PASS_THROUGH.has(n.parentNode?.nodeName)) return '';
  }
  return '';
}

const WORD_START = /^[^\s\p{P}\p{S}]/u;
const WORD_END = /[^\s\p{P}\p{S}]$/u;

function emphasize(marker, content, node) {
  // 内层的 * 和外层连成一串（***词***），判断时跳过
  const inner = marker[0] === '*' ? content.replace(/^\*+|(?<!\\)\*+$/g, '') : content;
  const own = node.textContent; // 自带的首尾空白 turndown 会移到标记外面
  const before = adjacentText(node, 'previousSibling', marker).replace(PUNCT_END, '*');
  const after = adjacentText(node, 'nextSibling', marker).replace(PUNCT_START, '*');
  const open = PUNCT_START.test(inner) && !/^\s/.test(own) && WORD_END.test(before) ? ' ' : '';
  const close = PUNCT_END.test(inner) && !/\s$/.test(own) && WORD_START.test(after) ? ' ' : '';
  return `${open}${marker}${content}${marker}${close}`;
}

// AA3-01（审查 B1 后收紧）：强特征只认 Python 才有的写法；弱特征只用来凑第二条。
const PYTHON_STRONG = [
  /\bre\.(?:compile|match|search|sub|findall|fullmatch)\(/, // 标准库 re 调用
  /\bre\.(?:IGNORECASE|MULTILINE|DOTALL|VERBOSE)\b/, // re 标志
  /\b(?:re\.)?\w+\(\s*(?:rf|fr|rb|br|[rfb])"/i, // 作为函数实参的 r"" / f"" / rf""（TOML 的 key = r"x" 不算）
  /(?:'[^'\n]*'|"[^"\n]*")\.join\(/, // '…'.join(
];
const PYTHON_WEAK = [
  /^\w+ = [[{(]\s*$/m, // 多行列表 / 字典 / 元组赋值的开头
  /,\s+#\s?\S/, // 元素后的 # 行内注释
  /\bself\.\w+/,
];
// 其他语言的排他特征：命中任一条就不标 python
const NOT_PYTHON = [
  /^\s*end\s*$/m, // Ruby / Julia / Lua 的独立 end
  /(?:^|[^\w@])@\w+/m, // Ruby 实例变量 / Julia 宏（Python 装饰器也会排除，宁可不标）
  /<-/, // R / 伪代码赋值
  /\b(?:println|puts|printf|console\.log)\b/,
  /[;{]\s*$/m, // C / JS 行尾
  /\b(?:const|let|var|function)\s+\w/, // JS
  /=>|===/,
  // batch8（batch6 复审 P3）：算法伪代码的 Step/Input/Output/Algorithm 行；伪代码里写 re.compile 也不标 python
  /^\s*(?:Algorithm\s*\d*\s*[:.]|Algorithm\s+\d+\b|Step\s*\d+\s*[:.)]|Step\s*:|Input\s*:|Output\s*:)/m,
];

/**
 * AA3-01：只给 ltx_verbatim（源 HTML 不带语言）用。至少 1 条强特征 + 另 1 条（强或弱），且不含其他语言排他特征。
 */
export function guessPythonByHints(code) {
  const text = String(code || '');
  if (isPromptTemplate(text) || NOT_PYTHON.some((re) => re.test(text))) return false;
  const strong = PYTHON_STRONG.filter((re) => re.test(text)).length;
  const weak = PYTHON_WEAK.filter((re) => re.test(text)).length;
  return strong >= 1 && strong + weak >= 2;
}


/**
 * R1-03：LaTeXML 的 verbatim/listing 不带语言，按内容保守猜测；拿不准就不写。
 */
// AB6-05：LLM 提示词模板（Llama/Code Llama 的 [INST]、[PYTHON]、<<SYS>>，ChatML 的 <|im_start|> 等）
// 里夹着 def/import 也不是 Python 源码，整块不标语言。
// batch8：标记只在「行首（可有缩进）且不在引号里」时才算，避免拼提示词的 Python
// （prompt = f"[INST] {q} [/INST]"、三引号字符串里的 [INST] 行）丢掉 python 标签。
// "### Instruction:/### Response:" 本身也是合法的 Python 注释，所以要两者都在行首出现（Alpaca 模板结构）才算。
const PROMPT_LINE_MARKER = /^[ \t]*(?:\[\/?(?:INST|PYTHON|TESTS|SYS)\]|<<\/?SYS>>|<\|im_(?:start|end)\|>)/m;
const ALPACA_INSTRUCTION = /^[ \t]*#{2,3} Instruction:/m;
const ALPACA_RESPONSE = /^[ \t]*#{2,3} Response:/m;

// 去掉 Python 字符串字面量（三引号可跨行；单/双引号到行尾为止；支持 \ 转义），换成 ""。
// 手写单遍扫描，O(n)，不用正则回溯（病态输入见 tests/batch8-prompt-pseudo.test.js）。
function stripQuoted(text) {
  let out = '';
  let i = 0;
  const n = text.length;
  while (i < n) {
    const ch = text[i];
    if (ch !== '"' && ch !== '\'') {
      out += ch;
      i += 1;
      continue;
    }
    const triple = text.startsWith(ch.repeat(3), i);
    let j = i + (triple ? 3 : 1);
    while (j < n) {
      const c = text[j];
      if (c === '\\') { j += 2; continue; }
      if (!triple && c === '\n') break;
      if (c === ch && (!triple || text.startsWith(ch.repeat(3), j))) { j += triple ? 3 : 1; break; }
      j += 1;
    }
    out += '""';
    i = Math.min(j, n);
  }
  return out;
}

export function isPromptTemplate(code) {
  const text = stripQuoted(String(code || ''));
  return PROMPT_LINE_MARKER.test(text) || (ALPACA_INSTRUCTION.test(text) && ALPACA_RESPONSE.test(text));
}

export function guessCodeLanguage(code) {
  const text = String(code || '');
  if (isPromptTemplate(text)) return '';
  if (/^\s*(?:import [\w.]+(?: as \w+)?|from [\w.]+ import |def \w+\(.*\):|class \w+(?:\(.*\))?:)\s*$/m.test(text)) return 'python';
  if (/^\s*(?:\$ )?(?:pip|conda|git|python3?|bash|sh|cd|export) \S/m.test(text) && !/[;{}]\s*$/m.test(text)) return 'bash';
  if (/^\s*#include\s*[<"]/m.test(text)) return 'cpp';
  if (/^\s*(?:const|let|function) \w+/m.test(text) && /[;{}]\s*$/m.test(text)) return 'javascript';
  if (/^\s*[{[]/.test(text)) {
    try {
      JSON.parse(text);
      return 'json';
    } catch {
      /* not json */
    }
  }
  return '';
}

const PLAIN_RAISED = /^(?:st|nd|rd|th|TM|SM|[®™©]|[*∗⋆†‡§¶∘°′″'’,\s]+)$/;

/** 拿掉标签会读错的上下标。角标、序数词、度数不算；链接、公式、脚注另有写法；标题和作者栏要当普通文字用 */
function hasMeaningfulScript(node) {
  const text = node.textContent.trim();
  if (!text || PLAIN_RAISED.test(text) || /MATH(?:INLINE|BLOCK)START|ARXIVMD/.test(text) || node.querySelector('a, img, sup, sub')) return false;
  return !/ltx_note/.test(node.className) && !node.closest('h1, h2, h3, h4, h5, h6, pre, code, a, .ltx_authors, .ltx_title, .ltx_note_mark, [class*="ltx_tag"]');
}

const CELL_TAGS = { STRONG: 'strong', B: 'strong', EM: 'em', I: 'em', CODE: 'code', SUP: 'sup', SUB: 'sub', U: 'u', S: 's', A: 'a' };

/** 论文用加粗标最好的成绩、下划线标第二：HTML 表格里的加粗、斜体、下划线、代码、上下标和外部链接先改名 keep-*，
 *  躲过 postProcessMarkdown 的标签清理，清理完由它改回来 */
function keepCellFormatting(table) {
  // 从里往外换，外层搬子节点时里层已经换好
  Array.from(table.querySelectorAll('strong, b, em, i, code, sup, sub, u, s, a')).reverse().forEach((el) => {
    const tag = CELL_TAGS[el.nodeName];
    const href = el.getAttribute('href') || '';
    if (!el.textContent.trim() || (tag === 'a' && !/^https?:\/\//.test(href))) return;
    const kept = el.ownerDocument.createElement(`${KEPT_TAG_PREFIX}${tag}`);
    if (tag === 'a') kept.setAttribute('href', href);
    while (el.firstChild) kept.appendChild(el.firstChild);
    el.replaceWith(kept);
  });
}

function isEmptyTable(table) {
  return !table.textContent.replace(/\s+/g, '')
    && !table.querySelector('img, object, embed, math');
}

const HAS_MATH_OR_CITE = /MATH(?:INLINE|BLOCK)START\d+MATH(?:INLINE|BLOCK)END|ARXIVMDCITE\d+END/;

function cellSpan(cell) {
  return {
    rs: parseInt(cell.getAttribute('rowspan') || '1', 10) || 1,
    cs: parseInt(cell.getAttribute('colspan') || '1', 10) || 1,
  };
}

const cellsOf = (row) => Array.from(row.querySelectorAll('td, th'));

/** 只有横向合并、每行一样宽、单元格里没有块级内容：转 GFM 不丢信息 */
function isSimpleTable(table) {
  if (table.querySelector('table')) return false;
  const rows = Array.from(table.querySelectorAll('tr'));
  if (rows.length < 1) return false;
  for (const cell of table.querySelectorAll('td, th')) {
    if (cellSpan(cell).rs > 1) return false;
    if (cell.querySelector('ul, ol, figure, pre, blockquote')) return false;
  }
  const widths = rows.map((r) => cellsOf(r).reduce((sum, cell) => sum + cellSpan(cell).cs, 0));
  return widths[0] > 0 && widths.every((w) => w === widths[0]);
}

/** 按 colspan / rowspan 摆成矩形网格；每格记下来源单元格，owner 为 true 的是它的左上角 */
function tableGrid(table) {
  const grid = [];
  Array.from(table.querySelectorAll('tr')).forEach((tr, y) => {
    grid[y] = grid[y] || [];
    let x = 0;
    cellsOf(tr).forEach((cell) => {
      while (grid[y][x]) x += 1;
      const { rs, cs } = cellSpan(cell);
      for (let dy = 0; dy < rs; dy += 1) {
        grid[y + dy] = grid[y + dy] || [];
        for (let dx = 0; dx < cs; dx += 1) grid[y + dy][x + dx] = { cell, owner: dx === 0 && dy === 0, top: dy === 0 };
      }
      x += cs;
    });
  });
  const rows = grid.slice(0, table.querySelectorAll('tr').length);
  const width = Math.max(0, ...rows.map((r) => r.length));
  return rows.map((r) => Array.from({ length: width }, (_, i) => r[i] || null));
}

const NUMBER_CELL = /^[^\p{L}]*\d[^\p{L}]*(?:[kKMB%sx×]|ms|pp)?[^\p{L}]*$/u;

const MAX_HEADING = 40;
/** 每列抄一遍后一共多长：再长就只写一遍，不然一行小标题能把表撑得没法看 */
const MAX_REPEATED = 200;

const isFullWidth = (row) => row.every((slot) => slot && slot.cell === row[0]?.cell);
const isGroup = (slot, row) => !!slot?.top && cellSpan(slot.cell).cs > 1 && !isFullWidth(row);
const hasRule = (row, side) => row.every((slot) => !slot || (slot.cell.getAttribute('class') || '').split(/\s+/)
  .some((name) => name.startsWith(`ltx_border_${side}`)));

/** 第 y 行像不像上一行分组的小标题：把组拆开了，而且不是一行数据 */
function namesColumns(grid, y, plain) {
  const row = grid[y];
  if (!row || isFullWidth(row)) return false;
  const under = row.filter((slot, x) => slot?.top && isGroup(grid[y - 1][x], grid[y - 1]));
  const cells = [...new Set(under.map((slot) => slot.cell))];
  const groups = new Set(grid[y - 1].filter((slot) => isGroup(slot, grid[y - 1])).map((slot) => slot.cell));
  if (cells.length <= groups.size) return false;
  const filled = cells.map(plain).filter(Boolean);
  if (!filled.length) return false;
  // thead 是 LaTeXML 猜的，可能多收一行数据、少收一行标题；和原文画的线对不上时以线为准：
  // 分组和小标题之间没有通栏横线，小标题下面才有
  const next = grid[y + 1];
  if (!next) return false;
  const numbers = (texts) => texts.filter((text) => NUMBER_CELL.test(text)).length * 2 >= texts.length;
  const inHead = (slots, test) => slots[test]((slot) => !slot || slot.cell.closest('thead'));
  const ruled = (above, below) => hasRule(above, 'b') || hasRule(below, 't') || !!below.ruled;
  const above = ruled(grid[y - 1], row);
  const below = ruled(row, next);
  if (!above && (below || inHead(row, 'every'))) return true;
  if (numbers(filled)) return false;
  if (inHead(row, 'every')) return true;
  if (above && inHead(grid[y - 1], 'every')) return false;
  if (below) return !filled.some((text) => NUMBER_CELL.test(text));
  return isFullWidth(next) || row.some((slot) => isGroup(slot, row))
    || numbers(next.filter((slot, x) => slot?.owner && under.includes(row[x])).map((slot) => plain(slot.cell)));
}

/** 表头的话太长，在原文里折成了几行（「Firm value」下一行「(%)」）：几行之间没有横线，第一条横线画在最后一行下面 */
function foldedHeaderRows(grid, plain) {
  const ruled = (y) => hasRule(grid[y - 1], 'b') || hasRule(grid[y], 't') || !!grid[y].ruled;
  let end = 1;
  while (end < grid.length && !ruled(end)) end += 1;
  if (end < 2 || end > 4 || end >= grid.length) return 1;
  const rows = grid.slice(0, end);
  const isText = (row) => row.every((slot) => !slot || (!NUMBER_CELL.test(plain(slot.cell)) && plain(slot.cell).length <= MAX_HEADING));
  return !rows.some(isFullWidth) && rows.slice(1).some((row) => row.some((slot) => isGroup(slot, row))) && rows.every(isText) ? end : 1;
}

/** GFM 只有一行表头：纵向合并的、下面还分小标题的多行表头要合成一行，否则看不出一组管哪几列 */
function headerRowCount(grid, plain) {
  const isHeader = (row) => row.every((slot) => !slot || slot.cell.nodeName === 'TH');
  let count = 1;
  for (const slot of grid[0]) if (slot) count = Math.max(count, cellSpan(slot.cell).rs);
  if (count >= grid.length) return 1;
  if (count > 1 && !grid.slice(0, count).every(isHeader)
    && !grid.slice(1, count).every((_, i) => namesColumns(grid, i + 1, plain))) return 1;
  while (count + 1 < grid.length && grid[count - 1].some((slot) => isGroup(slot, grid[count - 1]))
    && namesColumns(grid, count, plain)) count += 1;
  return Math.max(count, foldedHeaderRows(grid, plain));
}

/** 没有内容的行只是排版用的空隙：去掉，画在它上面的线算到下一行头上 */
function withoutBlankRows(grid) {
  const blank = (row) => row.every((slot) => !slot || (!slot.cell.textContent.trim() && !slot.cell.querySelector('img, svg, math')));
  const rows = [];
  let ruled = false;
  for (const row of grid) {
    if (blank(row)) { ruled = ruled || hasRule(row, 'b') || hasRule(row, 't'); continue; }
    if (ruled) row.ruled = true;
    ruled = false;
    rows.push(row);
  }
  return rows.length ? rows : grid;
}

/** 开头几行是横跨全宽的标题（「Panel A: …」），列名在它们下面：标题不能占着表头。返回有几行 */
function titleRowCount(grid, plain) {
  let count = 0;
  while (count < 3 && grid[count] && grid[count].length > 1 && isFullWidth(grid[count]) && plain(grid[count][0].cell)) count += 1;
  const [names, next, after] = grid.slice(count);
  if (!count || !next || isFullWidth(names)) return 0;
  const textsOf = (row) => [...new Set(row.filter(Boolean).map((slot) => slot.cell))].map(plain).filter(Boolean);
  const numbers = (texts) => texts.filter((text) => NUMBER_CELL.test(text)).length * 2 >= texts.length;
  const grouped = names.some((slot) => isGroup(slot, names));
  if ((textsOf(names).length < 2 && !grouped) || numbers(textsOf(names))) return 0;
  // 下面那行确实是列名：在 thead 里、还分组、只有它下面画了线，或者再下面是数。「Model details」下面接一条条说明的不是
  const ruled = (above, below) => !!below && (hasRule(above, 'b') || hasRule(below, 't') || !!below.ruled);
  const isNames = names.every((slot) => !slot || slot.cell.closest('thead')) || grouped
    || (ruled(names, next) && !ruled(next, after)) || (!isFullWidth(next) && textsOf(next.slice(1)).length > 0 && numbers(textsOf(next.slice(1))));
  return isNames ? count : 0;
}

/** 表身的一行。一格横跨几列，就是这几列都是它：只写在第一列，后面几列看着像缺数据 */
function bodyRow(row, textOf, plain) {
  const cells = row.map((slot) => (slot?.owner ? textOf(slot.cell) : ''));
  const filled = cells.flatMap((text, x) => (text ? [x] : []));
  const [x] = filled;
  // 整行只有一格有字、从中间一直跨到最右：是下面几行的小标题，和通栏的一样放在行首
  if (filled.length === 1 && x > 0 && isGroup(row[x], row) && cellSpan(row[x].cell).cs > x && !NUMBER_CELL.test(plain(row[x].cell)) && row.slice(x).every((slot) => slot?.cell === row[x].cell)
    && row.slice(0, x).every((slot) => !slot || slot.top)) return cells.map((_, i) => (i ? '' : cells[x]));
  // 跨着第一列的是这一行的名字，写一遍就够
  return cells.map((text, i) => {
    const slot = row[i];
    if (text || !isGroup(slot, row) || slot.cell === row[0]?.cell) return text;
    return plain(slot.cell).length * cellSpan(slot.cell).cs <= MAX_REPEATED && !slot.cell.querySelector('img, svg') ? textOf(slot.cell) : '';
  });
}

function tableToGfm(table, turndownService, mathMap) {
  // R1-03：公式在后面才还原，这里先把它的 | 转义成 \|（GFM 解析表格时会去掉这个反斜杠，渲染结果不变）
  if (mathMap) {
    const ids = table.textContent.match(/MATH(?:INLINE|BLOCK)START\d+MATH(?:INLINE|BLOCK)END/g) || [];
    ids.forEach((id) => {
      const entry = mathMap.get(id);
      if (entry && entry.latex && entry.latex.includes('|') && !entry.pipeEscaped) {
        entry.latex = entry.latex.replace(/\|/g, '\\|');
        entry.pipeEscaped = true;
      }
    });
  }
  const texts = new Map();
  const textOf = (cell) => {
    if (!texts.has(cell)) {
      texts.set(cell, turndownService.turndown(cell).replace(/\s*\n+\s*/g, ' ').replace(/\|/g, '\\|').trim());
    }
    return texts.get(cell);
  };
  const plain = (cell) => cell.textContent
    .replace(/MATH(?:INLINE|BLOCK)START\d+MATH(?:INLINE|BLOCK)END/g, (id) => mathMap?.get(id)?.latex ?? id)
    .replace(/\\[a-zA-Z]+/g, ' ').replace(/\s+/g, ' ').trim();
  let grid = withoutBlankRows(tableGrid(table));
  const titles = grid.slice(0, titleRowCount(grid, plain)).map((row) => textOf(row[0].cell));
  grid = grid.slice(titles.length);
  const headers = headerRowCount(grid, plain);
  // 一组管几列就写几遍；通栏的标题只写一遍
  const header = headers === 1 && isFullWidth(grid[0])
    ? grid[0].map((slot) => (slot?.owner ? textOf(slot.cell) : ''))
    : grid[0].map((_, x) => grid.slice(0, headers)
      .map((row) => (row[x]?.top ? textOf(row[x].cell) : ''))
      .filter(Boolean).join(' / '));
  const line = (cells) => `| ${cells.map((c) => c || ' ').join(' | ')} |`;
  return [
    ...titles.flatMap((title) => [/\*\*/.test(title) ? title : `**${title}**`, '']),
    line(header),
    line(header.map(() => '---')),
    ...grid.slice(headers).map((row) => line(bodyRow(row, textOf, plain))),
  ].join('\n');
}
