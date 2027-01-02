import logger from '../../utils/logger.js';
import { DRAWING_CLASS } from './paper-drawings.js';
import { withKnownCommands } from './tex-commands.js';

const MATHML_CLEANUP_SELECTOR = 'semantics,mrow,mi,mo,mn,msub,msup,mfrac,msqrt,mtext,annotation-xml,annotation,apply,csymbol,ci,cn';
const MATHML_ARTIFACT_SELECTOR = 'math,semantics,mrow,mi,mo,mn,msub,msup,mfrac,msqrt,mtext,annotation-xml,annotation';
const FONT_SIZE_RE = /\\(?:footnotesize|scriptsize|tiny|small|normalsize|large|Large|LARGE|huge|Huge|bigskip|medskip|smallskip)(?:\s+|(?=\\)|(?=[^a-zA-Z]))/g;
const FONT_CMD_RE = /\\(?:bm|boldsymbol|mathbf|mathbb|mathcal|mathrm|mathit|mathsf|mathtt|mathfrak|boxed|operatorname\*?)\s*\{([^{}]*)\}/;
const FONT_CMD_GLOBAL_RE = /\\(?:bm|boldsymbol|mathbf|mathbb|mathcal|mathrm|mathit|mathsf|mathtt|mathfrak|boxed|operatorname\*?)\s*\{([^{}]*)\}/g;

// 标准 LaTeX 就有的函数名，KaTeX 和 MathJax 都认，页面上也显示成同名文字
const KNOWN_NAMES = new Set((
  'arccos arcsin arctan arctg arcctg arg argmax argmin bmod ch cos cosec cosh cot cotg coth csc ctg cth deg det diag dim exp '
  + 'gcd hom inf injlim ker lg lim liminf limsup ln log max min mod plim pmod pod Pr projlim rank sec sgn sh sign sin sinh sup '
  + 'tan tanh tg th tr Tr varinjlim varliminf varlimsup varprojlim'
).split(' '));

/**
 * 作者自己定义的命令（\codim、\val、\ssc）在 Obsidian 里不存在，整条公式会报错。
 * 页面的 MathML 里有它显示出来的字，照着换成 \operatorname{…}：先认同名的（\val → val），
 * 再认只差前缀的（\ssc → sc）；后一种要求这个字在源码里别处没写过，免得认错。
 */
export function nameCustomCommands(latex, mathEl) {
  const commands = new Set(Array.from(latex.matchAll(/\\\\|\\([a-zA-Z]{2,})/g), (m) => m[1]).filter((name) => name && !KNOWN_NAMES.has(name)));
  if (!commands.size) return latex;
  const shown = new Map();
  mathEl.querySelectorAll('mi').forEach((mi) => {
    const text = mi.textContent.trim();
    if (!/^[a-zA-Z]{2,}$/.test(text) || KNOWN_NAMES.has(text)) return;
    const under = /^munder(over)?$/i.test(mi.parentElement?.tagName || '') && mi.parentElement.firstElementChild === mi;
    shown.set(text, under || shown.get(text) || false);
  });
  if (!shown.size) return latex;
  const names = new Map();
  shown.forEach((under, text) => {
    if (commands.has(text)) { names.set(text, [text, under]); return; }
    if (new RegExp(`(?<![\\\\a-zA-Z])${text}(?![a-zA-Z])`).test(latex)) return;
    const close = Array.from(commands).filter((name) => name.endsWith(text) && name.length - text.length === 1);
    if (close.length === 1) names.set(close[0], [text, under]);
  });
  if (!names.size) return latex;
  return latex.replace(/([_^]\s*)?(\\\\|\\([a-zA-Z]{2,}))/g, (match, script, _, name) => {
    if (!names.has(name)) return match;
    const [text, under] = names.get(name);
    const out = `\\operatorname${under ? '*' : ''}{${text}}`;
    return script ? `${script}{${out}}` : out;
  });
}

/** 句子里的公式：网页标着行内，同一段里还有别的字。对齐的多行推导太高太宽，仍然单独成行 */
function isInSentence(mathEl, latex) {
  if (mathEl.getAttribute('display') !== 'inline' || /\\begin\{(?:aligned|split|gathered|multline)\*?\}/.test(latex)) return false;
  const block = mathEl.closest('.ltx_p, p, li, td, th, figcaption, .ltx_caption');
  if (!block) return false;
  return hasWords(block);
}

/** 公式以外有没有字。每条公式都要问一次，所以碰到第一个字就停，不复制整段 */
function hasWords(node) {
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.nodeType === 3 || child.nodeType === 4) {
      if (/[\p{L}\p{N}]/u.test(child.data.replace(/MATH(?:INLINE|BLOCK)START\d+MATH(?:INLINE|BLOCK)END/g, ''))) return true;
    } else if (child.nodeType === 1 && child.localName !== 'math' && hasWords(child)) return true;
  }
  return false;
}

export function isBlockFormula(mathEl, latex) {
  // 图上的标注：和别的标注排在一行里
  if (mathEl.closest(`.${DRAWING_CLASS}`)) return false;

  // 1. 显式 display="block" 属性
  const displayAttr = mathEl.getAttribute('display');
  if (displayAttr === 'block') return true;

  // 2. 在方程式容器中（ar5iv 特有的 class）
  const equationContainer = mathEl.closest(
    '.ltx_equation, .ltx_equationgroup, .ltx_eqn_table, .ltx_eqn_row',
  );
  // 带框的段落里，公式容器常常没有收尾，后面整段话都落在它里面：句子里的字母不是独立公式
  const line = mathEl.closest('.ltx_p');
  const strayed = displayAttr === 'inline' && line && equationContainer?.contains(line) && isInSentence(mathEl, latex);
  if (equationContainer && !strayed) return true;

  if (isInSentence(mathEl, latex)) return false;

  // 3. LaTeX 内容包含 \displaystyle 命令（说明原本是块级公式）
  if (latex.includes('\\displaystyle')) return true;

  // 4. LaTeX 内容是多行公式（包含 \\ 换行或 aligned/array 环境）
  if (
    latex.includes('\\\\') ||
    latex.includes('\\begin{aligned}') ||
    latex.includes('\\begin{array}') ||
    latex.includes('\\begin{cases}')
  ) {
    return true;
  }

  // 5. 在独立段落中（父元素是 p 或 div，且只有这一个 math 子元素，无其他有效内容）
  const parent = mathEl.parentElement;
  if (parent && (parent.tagName === 'P' || parent.tagName === 'DIV')) {
    // 检查 childNodes（包括文本节点），确认除了 math 元素外只有空白文本
    const hasOnlyMathContent = Array.from(parent.childNodes).every((node) => {
      if (node === mathEl) return true;
      if (node.nodeType === 3) {
        // 只允许空白文本节点
        return !node.textContent.trim();
      }
      // 其他元素节点不允许
      return false;
    });
    if (hasOnlyMathContent) {
      return true;
    }
  }

  return false;
}

/** 大小随 \displaystyle 变的东西：有它们就得留着 */
const SIZED = /\\(?:[dt]?frac|sum|prod|coprod|i+nt|oint|(?:var)?lim|max|min|sup|inf(?!ty)|arg|big|[dt]?binom|genfrac|cfrac|substack|operatorname|under|over|stackrel|mathop|limits|(?:text|script|scriptscript)style|begin|atop|choose|left|sqrt|det|gcd|Pr|Big)/;

/** 有的论文每条公式开头都带 \displaystyle，字母和下标用不着它。独立成行的公式本来就是这个大小，括号外面的都多余 */
export function withoutIdleStyle(latex, isBlock) {
  if (!latex.includes('\\displaystyle')) return latex;
  if (!isBlock) return SIZED.test(latex) ? latex : latex.replace(/\\displaystyle(?![a-zA-Z])\s*/g, '');
  if (/\\begin\b|\\(?:text|script|scriptscript)style(?![a-zA-Z])/.test(latex)) return latex;
  let depth = 0;
  return latex.replace(/\\displaystyle(?![a-zA-Z])\s*|\\[^a-zA-Z]|[{}]/g, (part) => {
    if (part === '{') depth += 1;
    else if (part === '}') depth -= 1;
    else if (part.startsWith('\\displaystyle') && depth === 0) return '';
    return part;
  });
}

/** mhchem 为了对齐下标，在每个数字前垫一个看不见的 X：CH{\vphantom{\text{X}}}_{\smash[t]{\text{3}}} 就是 CH_{3} */
export function withoutPadding(latex) {
  if (!latex.includes('\\vphantom{\\text{X}}')) return latex;
  const out = latex.replace(/\{\\vphantom\{\\text\{X\}\}\}(?=[_^])/g, '')
    .replace(/([_^])\{\\smash\[t\]\{((?:[^{}]|\{[^{}]*\})*)\}\}/g, '$1{$2}')
    .replace(/([_^])\{\\text\{(\d+)\}\}/g, '$1{$2}');
  // 垫片拿掉后两个上标（或下标）挨在一起就画不出来，那就不动
  return /([_^])\{(?:[^{}]|\{[^{}]*\})*\}(?:[_^]\{(?:[^{}]|\{[^{}]*\})*\})?\1/.test(out) ? latex : out;
}

/**
 * 预处理：提取并替换所有数学公式元素
 */
export function preprocessMathElements(doc) {
  const mathMap = new Map();
  let mathCounter = 0;

  const createPlaceholder = (id, isBlock) => {
    return isBlock
      ? `MATHBLOCKSTART${id}MATHBLOCKEND`
      : `MATHINLINESTART${id}MATHINLINEEND`;
  };

  doc.querySelectorAll('math').forEach((mathEl) => {
    const alttext = mathEl.getAttribute('alttext');

    if (alttext) {
      let latex = withKnownCommands(nameCustomCommands(alttext.trim(), mathEl), mathEl);
      const isBlock = isBlockFormula(mathEl, latex);

      if (latex.startsWith('\\displaystyle') && (isBlock || mathEl.closest(`.${DRAWING_CLASS}`))) {
        latex = latex.replace(/^\\displaystyle\s*/, '');
      }

      latex = withoutPadding(withoutIdleStyle(latex, isBlock));
      const placeholder = createPlaceholder(mathCounter, isBlock);
      mathMap.set(placeholder, { latex, isBlock });
      mathCounter++;
      mathEl.replaceWith(doc.createTextNode(placeholder));
    } else {
      const annotation = mathEl.querySelector(
        'annotation[encoding="application/x-tex"]',
      );
      if (annotation && annotation.textContent) {
        let latex = withKnownCommands(nameCustomCommands(annotation.textContent.trim(), mathEl), mathEl);
        const isBlock = isBlockFormula(mathEl, latex);

        if (latex.startsWith('\\displaystyle') && (isBlock || mathEl.closest(`.${DRAWING_CLASS}`))) {
          latex = latex.replace(/^\\displaystyle\s*/, '');
        }

        latex = withoutPadding(withoutIdleStyle(latex, isBlock));
        const placeholder = createPlaceholder(mathCounter, isBlock);
        mathMap.set(placeholder, { latex, isBlock });
        mathCounter++;
        mathEl.replaceWith(doc.createTextNode(placeholder));
      } else {
        // 兜底处理：尝试提取 MathML 的文本内容
        const textContent = mathEl.textContent.trim();
        if (textContent) {
          // 将纯文本作为行内公式处理（可能是变量名或简单表达式）
          const placeholder = createPlaceholder(mathCounter, false);
          mathMap.set(placeholder, { latex: textContent, isBlock: false });
          mathCounter++;
          mathEl.replaceWith(doc.createTextNode(placeholder));
          logger.warn('Math element without LaTeX source, using text content:', textContent.substring(0, 50));
        } else {
          mathEl.remove();
        }
      }
    }
  });

  // 清理残留的 MathML 标签（单次组合选择器扫描替代 16 次全树遍历）
  doc.querySelectorAll(MATHML_CLEANUP_SELECTOR).forEach((el) => {
    if (el.parentNode) el.remove();
  });

  logger.debug(`Extracted ${mathCounter} math formulas`);
  return { doc, mathMap };
}
/**
 * 移除所有 MathML 相关元素（文档顺序单次扫描，跳过已脱离节点的子树）
 */
export function removeMathMLArtifacts(doc) {
  doc.querySelectorAll(MATHML_ARTIFACT_SELECTOR).forEach((el) => {
    if (!el.parentNode) return;
    if (el.textContent && !el.querySelector('annotation')) {
      const text = el.textContent.trim();
      text ? el.replaceWith(doc.createTextNode(text)) : el.remove();
    } else {
      el.remove();
    }
  });
}

/**
 * 去掉一个命令，只留 inner 返回的内容。前面是 \cdot 这类命令、后面是字母时留一个空格，
 * 否则 \cdot\textcolor{red}{x} 会粘成 \cdotx。
 */
function dropCommand(latex, re, inner = () => '') {
  return latex.replace(re, (match, ...rest) => {
    const [offset, whole] = rest.slice(-2);
    const kept = inner(...rest);
    const next = kept || whole.slice(offset + match.length);
    return /\\[a-zA-Z]+$/.test(whole.slice(0, offset)) && /^[a-zA-Z]/.test(next) ? ` ${kept}` : kept;
  });
}

/**
 * plain TeX 的 \matrix{a\cr b} / \pmatrix{…} / \cases{…} 换成 LaTeX 环境，KaTeX 不认前者。
 * 含 $…$ 的不动：\cases 的第二列在 plain TeX 里是文字，换了会错。
 */
function convertPlainTexArrays(latex) {
  const start = /\\(matrix|pmatrix|cases)\s*\{/.exec(latex);
  if (!start) return latex;
  const from = start.index + start[0].length;
  const end = groupEnd(latex, from);
  if (end < 0) return latex;
  const body = convertPlainTexArrays(latex.slice(from, end));
  const rest = convertPlainTexArrays(latex.slice(end + 1));
  const head = latex.slice(0, start.index);
  if (!/\\cr(?![a-zA-Z])/.test(body) || body.includes('$')) return `${head}${start[0]}${body}}${rest}`;
  const rows = body
    .replace(/\s*\\hfill\s*(?=\\cr(?![a-zA-Z]))/g, '') // 只管对齐，KaTeX 不认
    .replace(/\s*\\cr(?![a-zA-Z])\s*$/, '')
    .replace(/\s*\\cr(?![a-zA-Z])\s*/g, '\\\\ ');
  return `${head}\\begin{${start[1]}}${rows}\\end{${start[1]}}${rest}`;
}

/** 编号里是公式（\tag{$\dagger$}）：里面的 $ 会提前结束公式，改成写在后面的括号 */
function plainTags(latex) {
  return latex.replace(/\\tag\*?\{((?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\$(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*)\}/g, (_, number) => {
    const parts = number.split(/\$([^$]*)\$/).map((part, i) => (i % 2 || !part.trim() ? part.trim() : `\\text{${part}}`));
    return `\\qquad(${parts.join('')})`;
  });
}

/**
 * 清理 LaTeX 公式中不支持的命令（颜色、字体大小等）
 */
export function cleanLatexFormula(latex) {
  let result = latex.replace(/(?<!\\)%\s*\n\s*/g, ' '); // 行末的 % 只是为了换行

  // 1. 移除颜色定义命令 \definecolor[named]{...}{...}{...} 或 \definecolor{...}{...}{...}
  result = result.replace(
    /\\definecolor\s*(?:\[[^\]]*\])?\s*\{[^}]*\}\s*\{[^}]*\}(?:\s*\{[^}]*\})?/g,
    '',
  );

  // 2. 移除 \color[rgb]{...} 或 \color{...} 命令（保留后续内容）
  result = dropCommand(result, /\\color\s*(?:\[[^\]]*\])?\s*\{[^}]*\}/g);

  // 3. 移除 \textcolor{...}{content} - 保留 content（处理嵌套大括号）
  result = dropCommand(
    result,
    /\\textcolor\s*\{[^}]*\}\s*\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}/g,
    (content) => content,
  );

  // 4. 移除 pgf 相关颜色命令
  result = result.replace(/\\pgfstrokecolor/g, '');
  result = result.replace(/\\pgfsetcolor\s*\{[^}]*\}/g, '');
  result = result.replace(/\\pgfsetfillcolor\s*\{[^}]*\}/g, '');

  // 5. 移除字体大小命令（模块级预编译单正则，避免逐公式编译 14 个 RegExp）
  result = dropCommand(result, FONT_SIZE_RE);

  // 6. 移除其他不常见的格式命令
  // \mbox 是文字：换成 \text，词间空格和正体才留得住。\mbox{\bf E} → \textbf{E}
  result = result.replace(/\\mbox\s*\{\s*\\(rm|bf|it|sf|tt|em|sl|sc)(?![a-zA-Z])\s*((?:[^{}\\]|\\[^a-zA-Z])*)\}/g, (_, font, text) => `\\text${{ em: 'it', sl: 'it', sc: '' }[font] ?? font}{${text}}`);
  result = unwrapMathBoxes(result);
  result = result.replace(/\\mbox(?![a-zA-Z])/g, '\\text');
  result = result.replace(/\\text\s*\{([^}]*)\}/g, '\\text{$1}'); // 保留 \text

  // 6a. 通用性修补：Springer/ar5iv 常见的 bm 宏在 MathJax（Obsidian、GitHub）里默认不存在，
  // 整条公式会因此报错；\boldsymbol 在 TeX、KaTeX、MathJax 里都可用。
  result = result.replace(/\\bm(?![a-zA-Z])/g, '\\boldsymbol');
  // dsfont / bbm 宏包的双线体（指示函数 \mathds{1}），KaTeX 和 MathJax 都不认
  result = result.replace(/\\math(?:ds|bbm)(?![a-zA-Z])/g, '\\mathbb');

  // units 宏包的斜分数，KaTeX 和 MathJax 都不认
  result = result.replace(/\\nicefrac(?![a-zA-Z])\s*(?:\[[^\]]*\])?/g, '\\tfrac');

  // 6b. KaTeX 不支持的文本命令 / 交叉引用
  result = result.replace(/\\textsc\b/g, '\\text');
  result = result.replace(/\\textnormal(?![a-zA-Z])/g, '\\text');
  result = result.replace(/~?\\(?:eqref|ref|autoref|cref|Cref|label)\s*\{[^}]*\}/g, '');
  // \text{…} 里的数学命令（\text{\diag}、\text{\bm{x}}、\text{3\times 3}）在 text 模式下非法，
  // KaTeX 会整条报错。用平衡大括号扫描处理（正则处理不了嵌套的 {}），
  // 只剥命令外壳保留内容；含 $…$ 的文本组留给 6c 的 splitDollarsInTextGroups。
  result = mapTextGroups(result, cleanTextGroupContent);
  // argmax/argmin 习惯用 \DeclareMathOperator*（下标在正下方）；前面是奇数个 \ 才是命令，\\diag 是换行 + 字母
  result = result.replace(/(?<=(?:^|[^\\])(?:\\\\)*)\\(argmax|argmin)(?![a-zA-Z])/g, '\\operatorname*{$1}');
  result = result.replace(/(?<=(?:^|[^\\])(?:\\\\)*)\\(diag|Tr|tr|rank|sign|sgn)(?![a-zA-Z])/g, '\\operatorname{$1}');

  // LaTeXML 输出的 \\begin{array}[]{c} 空可选参数 KaTeX 不认
  result = result.replace(/\\begin\{(array|tabular)\}\s*\[\s*\]/g, '\\begin{$1}');

  // LaTeXML 自己的章节号命令，和 KaTeX、MathJax 不认的 \qed
  result = result.replace(/\\lx@sectionsign(?![a-zA-Z@])\s*/g, '\\S ');
  result = result.replace(/\\qed(?![a-zA-Z])/g, '\\square');
  result = result.replace(/\\(?:lx@inpgf@)?ignorespaces(?![a-zA-Z@])\s*/g, '');
  result = convertPlainTexArrays(result);

  // 6c. \text{3$\times$3} 这类文本组里的行内 $...$ 会破坏 Markdown 公式定界符，拆成 }…\text{
  result = splitDollarsInTextGroups(result);
  result = plainTags(result).replace(/(?<!\\)((?:\\\\)*)\$/g, '$1'); // \mathrm{$\times$} 里的 $ 会提前结束公式
  result = result.replace(/\\text(?:rm|bf|it|tt|sf)?\s*\{\s*\}/g, '');

  // 7. 清理多余空格。空大括号 {} 要留着：\nabla{}f 靠它隔开，T^{a}{}_{b} 靠它标明指标先后
  result = result.replace(/\s{2,}/g, ' ').trim();
  // 结尾的控制空格「\ 」去掉空格后只剩一个反斜杠，会让整条公式报错；\\ 是换行，不动
  result = result.replace(/(?<!\\)((?:\\\\)*)\\(?:\s+\\)*$/, '$1').trimEnd();

  return result;
}

/**
 * 恢复数学公式占位符
 */
export function restoreMathPlaceholders(markdown, mathMap) {
  if (!mathMap || mathMap.size === 0) return markdown;
  // 单次扫描：一条正则匹配全部占位符再查表，替代逐个 new RegExp 全文替换（O(N·L) → O(L)）
  const rendered = new Map();
  // 紧挨着的行内公式之间补一个空格：$a$$b$$c$ 里的 $$b$$ 会被当成独立公式，前后两条跟着坏掉
  return markdown.replace(/(MATHINLINESTART\d+MATHINLINEEND)(?=MATHINLINESTART)/g, '$1 ').replace(
    /MATHINLINESTART\d+MATHINLINEEND(?:\d+(?:,\d{3}(?!\d))*(?:\.\d+)?)?|MATHBLOCKSTART\d+MATHBLOCKEND/g,
    (found) => {
      // 结束的 $ 后面紧跟数字时，Obsidian 不认它是公式（32$\times$32）：把数字并进公式，成为 32$\times32$
      const [, ph, digits] = /^(.*END)([\d.,]*)$/.exec(found);
      if (digits && mathMap.has(ph)) return `$${cleanLatexFormula(mathMap.get(ph).latex).trim()}${digits.replace(/,/g, '{,}')}$`;
      if (rendered.has(ph)) return rendered.get(ph);
      const value = mathMap.get(ph);
      if (!value) return found;
      const latex = cleanLatexFormula(value.latex).trim();
      // 函数替换保留字面 $，字符串替换会把 $$ 当成一个 $
      const out = value.isBlock ? `$$${latex}$$` : `$${latex.replace(/\s*\n\s*/g, ' ')}$`; // 行内公式换了行，很多地方就不认了
      rendered.set(ph, out);
      return out;
    },
  );
}

/** from 是组内第一个字符的位置；返回配对的 } 的位置，没有配对时返回 -1 */
function groupEnd(latex, from) {
  let depth = 1;
  for (let i = from; i < latex.length; i += 1) {
    if (latex[i] === '\\') { i += 1; continue; }
    if (latex[i] === '{') depth += 1;
    else if (latex[i] === '}') depth -= 1;
    if (depth === 0) return i;
  }
  return -1;
}

const TEXT_GROUP_RE = /\\(?:text|textrm|textbf|textit|texttt|textsf|mbox)\s*\{/g;

const TEXT_SYMBOLS = {
  times: '×',
  cdot: '·',
  pm: '±',
  leq: '≤',
  geq: '≥',
  neq: '≠',
  approx: '≈',
  to: '→',
  rightarrow: '→',
  prime: '′',
  infty: '∞',
};

/** \mbox 里装的是公式（\mbox{\mathbf{x}}、\mbox{\cal A}）时只留大括号，当文字处理会把命令名排成字；含 $…$ 的由 splitDollarsInTextGroups 拆 */
function unwrapMathBoxes(latex) {
  return latex.replace(/\\mbox\s*(?=\{)/g, (match, offset) => {
    const from = offset + match.length + 1;
    const end = groupEnd(latex, from);
    const body = end < 0 ? '' : latex.slice(from, end);
    const isMath = Array.from(body.matchAll(/\\([a-zA-Z]+)/g)).some(([, name]) => !TEXT_FONT_CMDS.has(name) && !TEXT_SPACES.has(name) && !TEXT_SYMBOLS[name]);
    if (!isMath || body.includes('$')) return match;
    return /[a-zA-Z]/.test(latex[offset - 1] || '') ? ' ' : '';
  });
}

/**
 * 用平衡大括号扫描遍历 \text{…} / \mbox{…} 组，对组内容调用 fn。
 * 正则处理不了嵌套的 {}（\text{\bm{x}}），这里按深度配对。
 */
function mapTextGroups(latex, fn) {
  let out = '';
  let last = 0;
  TEXT_GROUP_RE.lastIndex = 0;
  let match;
  while ((match = TEXT_GROUP_RE.exec(latex))) {
    const start = match.index + match[0].length;
    let depth = 1;
    let i = start;
    for (; i < latex.length && depth > 0; i += 1) {
      if (latex[i] === '\\') { i += 1; continue; }
      if (latex[i] === '{') depth += 1;
      else if (latex[i] === '}') depth -= 1;
    }
    if (depth !== 0) break;
    const body = latex.slice(start, i - 1);
    const cmd = match[0].slice(0, match[0].length - 1).trim();
    out += latex.slice(last, match.index) + cmd + '{' + fn(body) + '}';
    last = i;
    TEXT_GROUP_RE.lastIndex = i;
  }
  return out + latex.slice(last);
}

/**
 * 文本组里不能出现数学命令（KaTeX: "Can't use function ... in text mode"）。
 * 剥掉命令外壳保留内容：\bm{x} → x，\diag → diag，\times → ×。
 * 含 $…$ 的组原样返回，交给 6c 的 splitDollarsInTextGroups 拆分。
 */
function cleanTextGroupContent(inner) {
  if (inner.includes('$')) return inner;
  let out = inner;
  // 字体/数学字体命令可以嵌套，循环剥到不再变化为止（\bm{\bm{x}}）
  for (let guard = 0; guard < 8 && FONT_CMD_RE.test(out); guard += 1) {
    out = out.replace(FONT_CMD_GLOBAL_RE, '$1');
  }
  return out.replace(/\\([a-zA-Z]+)(?![a-zA-Z])\s*/g, (m, name) => {
    if (TEXT_SYMBOLS[name]) return TEXT_SYMBOLS[name];
    // \textbf{…} / \mbox{…} 这类文本命令在 text 模式下合法，保留命令本身
    if (TEXT_FONT_CMDS.has(name)) return `\\${name}`;
    if (TEXT_SPACES.has(name)) return `\\${name} `;
    // 其余数学命令（\diag、\argmax…）在 text 模式下非法，只留名字
    return name;
  });
}

const TEXT_SPACES = new Set(['quad', 'qquad', 'enspace', 'thinspace']);

const TEXT_FONT_CMDS = new Set([
  'text', 'textrm', 'textbf', 'textit', 'texttt', 'textsf', 'textsc', 'textnormal', 'mbox',
]);

function splitDollarsInTextGroups(latex) {
  if (!latex.includes('$')) return latex;
  let out = '';
  let last = 0;
  TEXT_GROUP_RE.lastIndex = 0;
  let match;
  while ((match = TEXT_GROUP_RE.exec(latex))) {
    const cmd = match[0].replace(/\s*\{$/, '');
    const start = match.index + match[0].length;
    let depth = 1;
    let i = start;
    for (; i < latex.length && depth > 0; i += 1) {
      if (latex[i] === '\\') { i += 1; continue; }
      if (latex[i] === '{') depth += 1;
      else if (latex[i] === '}') depth -= 1;
    }
    if (depth !== 0) break;
    const body = latex.slice(start, i - 1);
    const fixed = body.replace(/\$([^$]*)\$/g, (_, m) => `}${m}${cmd}{`);
    out += latex.slice(last, start) + fixed + '}';
    last = i;
    TEXT_GROUP_RE.lastIndex = i;
  }
  return out + latex.slice(last);
}
