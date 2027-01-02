/**
 * MathML → LaTeX，shared by journal-md (pages without TeX) and arxiv-md (formulas whose TeX uses the author's own commands).
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 * 只依赖 DOM 的 localName / childNodes，HTML 里的 <math> 和 JATS 里的 <mml:math> 都能用。
 */

const GREEK = {
  'α': '\\alpha', 'β': '\\beta', 'γ': '\\gamma', 'δ': '\\delta', 'ε': '\\varepsilon', 'ϵ': '\\epsilon',
  'ζ': '\\zeta', 'η': '\\eta', 'θ': '\\theta', 'ϑ': '\\vartheta', 'ι': '\\iota', 'κ': '\\kappa',
  'λ': '\\lambda', 'μ': '\\mu', 'ν': '\\nu', 'ξ': '\\xi', 'π': '\\pi', 'ϖ': '\\varpi', 'ρ': '\\rho',
  'ϱ': '\\varrho', 'σ': '\\sigma', 'ς': '\\varsigma', 'τ': '\\tau', 'υ': '\\upsilon', 'φ': '\\varphi',
  'ϕ': '\\phi', 'χ': '\\chi', 'ψ': '\\psi', 'ω': '\\omega',
  'Γ': '\\Gamma', 'Δ': '\\Delta', 'Θ': '\\Theta', 'Λ': '\\Lambda', 'Ξ': '\\Xi', 'Π': '\\Pi',
  'Σ': '\\Sigma', 'Υ': '\\Upsilon', 'Φ': '\\Phi', 'Ψ': '\\Psi', 'Ω': '\\Omega',
  'ℓ': '\\ell', 'ℏ': '\\hbar', '∂': '\\partial', '∞': '\\infty', '∇': '\\nabla', '∅': '\\emptyset',
  'ℝ': '\\mathbb{R}', 'ℕ': '\\mathbb{N}', 'ℤ': '\\mathbb{Z}', 'ℚ': '\\mathbb{Q}', 'ℂ': '\\mathbb{C}',
};

const OPERATORS = {
  '∑': '\\sum', '∏': '\\prod', '∐': '\\coprod', '∫': '\\int', '∬': '\\iint', '∭': '\\iiint', '∮': '\\oint',
  '≤': '\\le', '≥': '\\ge', '≦': '\\leqq', '≧': '\\geqq', '≠': '\\neq', '±': '\\pm', '∓': '\\mp',
  '×': '\\times', '÷': '\\div', '·': '\\cdot', '⋅': '\\cdot', '∙': '\\bullet', '∗': '\\ast',
  '→': '\\to', '←': '\\leftarrow', '↔': '\\leftrightarrow', '⇒': '\\Rightarrow', '⇐': '\\Leftarrow',
  '⇔': '\\Leftrightarrow', '↦': '\\mapsto', '↑': '\\uparrow', '↓': '\\downarrow',
  '∈': '\\in', '∉': '\\notin', '∋': '\\ni', '⊂': '\\subset', '⊃': '\\supset', '⊆': '\\subseteq',
  '⊇': '\\supseteq', '∩': '\\cap', '∪': '\\cup', '∧': '\\wedge', '∨': '\\vee', '¬': '\\neg',
  '∀': '\\forall', '∃': '\\exists', '≈': '\\approx', '∼': '\\sim', '≃': '\\simeq', '≅': '\\cong',
  '≡': '\\equiv', '∝': '\\propto', '∘': '\\circ', '⊗': '\\otimes', '⊕': '\\oplus', '⊥': '\\perp',
  '∥': '\\parallel', '∣': '\\mid', '‖': '\\|', '⟨': '\\langle', '⟩': '\\rangle', '〈': '\\langle', '〉': '\\rangle',
  '⌊': '\\lfloor', '⌋': '\\rfloor', '⌈': '\\lceil', '⌉': '\\rceil', '…': '\\ldots', '⋯': '\\cdots',
  '⋮': '\\vdots', '⋱': '\\ddots', '′': '\'', '″': '\'\'', '°': '^{\\circ}', '−': '-', '–': '-',
  '≪': '\\ll', '≫': '\\gg', '≺': '\\prec', '≻': '\\succ', '√': '\\surd', '∖': '\\setminus',
  '\\': '\\backslash', '{': '\\{', '}': '\\}', '%': '\\%', '#': '\\#', '&': '\\&', '$': '\\$', '_': '\\_',
  '⁡': '', '⁢': '', '⁣': '', '⁤': '',
};

const FUNCTIONS = new Set(['sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'sinh', 'cosh', 'tanh', 'coth',
  'arcsin', 'arccos', 'arctan', 'log', 'ln', 'lg', 'exp', 'max', 'min', 'sup', 'inf', 'lim', 'det',
  'dim', 'ker', 'deg', 'gcd', 'arg', 'Pr', 'hom']);

const BIG_OPS = new Set(['\\sum', '\\prod', '\\coprod', '\\int', '\\iint', '\\iiint', '\\oint', '\\lim',
  '\\max', '\\min', '\\sup', '\\inf', '\\bigcup', '\\bigcap']);

const ACCENTS_OVER = {
  '^': '\\hat', 'ˆ': '\\hat', '̂': '\\hat', '~': '\\tilde', '˜': '\\tilde', '̃': '\\tilde',
  '¯': '\\bar', '‾': '\\bar', '―': '\\bar', '̄': '\\bar', '_': '\\bar', '−': '\\bar',
  '˙': '\\dot', '̇': '\\dot', '¨': '\\ddot', '̈': '\\ddot', '→': '\\vec', '⃗': '\\vec',
  '⏞': '\\overbrace', '︷': '\\overbrace',
};
const ACCENTS_UNDER = { '_': '\\underline', '̲': '\\underline', '⏟': '\\underbrace', '︸': '\\underbrace' };

const VARIANTS = {
  bold: '\\mathbf', 'double-struck': '\\mathbb', script: '\\mathcal', fraktur: '\\mathfrak',
  'sans-serif': '\\mathsf', monospace: '\\mathtt', 'bold-italic': '\\boldsymbol', normal: '\\mathrm',
};

const name = (el) => (el.localName || el.nodeName || '').toLowerCase().replace(/^mml:/, '');
const elementChildren = (el) => Array.from(el.childNodes || []).filter((n) => n.nodeType === 1);

function mapChars(s, table) {
  let out = '';
  for (const ch of s) {
    if (Object.prototype.hasOwnProperty.call(table, ch)) out = joinTex([out, table[ch]]);
    else out += ch;
  }
  return out;
}

/** 拼接 TeX 片段：\alpha 后面紧跟字母时补空格，避免变成 \alphax */
export function joinTex(parts) {
  let out = '';
  for (const p of parts) {
    if (!p) continue;
    if ((/\\[a-zA-Z]+$/.test(out) || /[_^][A-Za-z0-9]$/.test(out)) && /^[a-zA-Z0-9]/.test(p)) out += ' ';
    out += p;
  }
  return out;
}

function group(tex) {
  const t = tex.trim();
  if (/^[A-Za-z0-9]$/.test(t) || (/^\\[a-zA-Z]+$/.test(t) && !FUNCTIONS.has(t.slice(1)))) return t; // T_\min：KaTeX 要写成 T_{\min}
  return `{${t}}`;
}

function textEscape(s) {
  return s.replace(/[\\{}$&#%_^~]/g, (c) => (c === '\\' ? '\\backslash ' : `\\${c}`));
}

function convertToken(el) {
  const raw = (el.textContent || '').replace(/\s+/g, ' ').trim();
  const tag = name(el);
  if (tag === 'mi') {
    if (!raw) return '';
    const variant = el.getAttribute && el.getAttribute('mathvariant');
    if (raw.length > 1 && FUNCTIONS.has(raw)) return `\\${raw}`;
    const base = mapChars(raw, { ...GREEK, ...OPERATORS });
    if (variant && VARIANTS[variant] && variant !== 'italic') return `${VARIANTS[variant]}{${base}}`;
    if ([...raw].length > 1 && /^[A-Za-z]+$/.test(raw)) return `\\mathrm{${raw}}`;
    return base;
  }
  if (tag === 'mn') return mapChars(raw, OPERATORS);
  if (tag === 'mo') {
    if (!raw) return '';
    if (raw.length > 1 && FUNCTIONS.has(raw)) return `\\${raw}`;
    return mapChars(raw, { ...OPERATORS, ...GREEK });
  }
  if (tag === 'mtext') {
    if (!raw) return '\\ ';
    return `\\text{${textEscape(raw)}}`;
  }
  if (tag === 'ms') return `\\text{"${textEscape(raw)}"}`;
  return raw;
}

function convertChildren(el) {
  return joinTex(elementChildren(el).map(convertNode));
}

function isBigOp(tex) {
  return BIG_OPS.has(tex.trim());
}

function convertNode(el) {
  const tag = name(el);
  const kids = elementChildren(el);
  const arg = (i) => (kids[i] ? convertNode(kids[i]) : '');
  switch (tag) {
  case 'math':
  case 'mrow':
  case 'mstyle':
  case 'mpadded':
  case 'merror':
  case 'menclose':
  case 'mlabeledtr':
    return convertChildren(el);
  case 'semantics': {
    const tex = texAnnotation(el);
    if (tex) return tex;
    return kids[0] && !/^annotation/.test(name(kids[0])) ? convertNode(kids[0]) : '';
  }
  case 'annotation':
  case 'annotation-xml':
  case 'mphantom':
  case 'none':
  case 'mprescripts':
  case 'maligngroup':
  case 'malignmark':
    return '';
  case 'mi':
  case 'mn':
  case 'mo':
  case 'mtext':
  case 'ms':
    return convertToken(el);
  case 'mspace': {
    const w = parseFloat((el.getAttribute && el.getAttribute('width')) || '0');
    return w >= 1 ? '\\quad ' : (w > 0 ? '\\, ' : ' ');
  }
  case 'msub':
    return `${group(arg(0))}_${group(arg(1))}`;
  case 'msup':
    return `${group(arg(0))}^${group(arg(1))}`;
  case 'msubsup':
    return `${group(arg(0))}_${group(arg(1))}^${group(arg(2))}`;
  case 'mfrac': {
    const lt = el.getAttribute && el.getAttribute('linethickness');
    if (lt !== null && lt !== undefined && /^0(\.0*)?(px|pt|em)?$/.test(lt)) return `\\binom{${arg(0)}}{${arg(1)}}`;
    return `\\frac{${arg(0)}}{${arg(1)}}`;
  }
  case 'msqrt':
    return `\\sqrt{${convertChildren(el)}}`;
  case 'mroot':
    return `\\sqrt[${arg(1)}]{${arg(0)}}`;
  case 'mover': {
    const base = arg(0);
    const over = (kids[1] && kids[1].textContent || '').trim();
    if (ACCENTS_OVER[over]) {
      const cmd = ACCENTS_OVER[over];
      const wide = base.replace(/\\[a-zA-Z]+/g, 'x').length > 1;
      if (wide && cmd === '\\bar') return `\\overline{${base}}`;
      if (wide && cmd === '\\hat') return `\\widehat{${base}}`;
      if (wide && cmd === '\\tilde') return `\\widetilde{${base}}`;
      return `${cmd}{${base}}`;
    }
    if (isBigOp(base)) return `${base}^${group(arg(1))}`;
    return `\\overset{${arg(1)}}{${base}}`;
  }
  case 'munder': {
    const base = arg(0);
    const under = (kids[1] && kids[1].textContent || '').trim();
    if (ACCENTS_UNDER[under]) return `${ACCENTS_UNDER[under]}{${base}}`;
    if (isBigOp(base)) return `${base}_${group(arg(1))}`;
    return `\\underset{${arg(1)}}{${base}}`;
  }
  case 'munderover': {
    const base = arg(0);
    if (isBigOp(base)) return `${base}_${group(arg(1))}^${group(arg(2))}`;
    return `\\overset{${arg(2)}}{\\underset{${arg(1)}}{${base}}}`;
  }
  case 'mmultiscripts': {
    const base = arg(0);
    const post = [];
    for (let i = 1; i + 1 < kids.length && name(kids[i]) !== 'mprescripts'; i += 2) post.push([arg(i), arg(i + 1)]);
    return post.reduce((acc, [sub, sup]) => `${acc}${sub ? `_${group(sub)}` : ''}${sup ? `^${group(sup)}` : ''}`, group(base));
  }
  case 'mfenced': {
    const open = el.getAttribute('open') ?? '(';
    const close = el.getAttribute('close') ?? ')';
    const sep = (el.getAttribute('separators') ?? ',').trim().charAt(0) || '';
    const inner = kids.map(convertNode).join(sep ? `${sep} ` : ' ');
    return `\\left${fence(open)} ${inner} \\right${fence(close)}`;
  }
  case 'mtable': {
    const rows = kids.filter((k) => ['mtr', 'mlabeledtr'].includes(name(k)));
    const cols = Math.max(1, ...rows.map((r) => elementChildren(r).filter((c) => name(c) === 'mtd').length));
    const body = rows.map((r) => {
      const cells = elementChildren(r).filter((c) => name(c) === 'mtd');
      return cells.map((c) => convertChildren(c).trim()).join(' & ');
    }).join(' \\\\ ');
    return `\\begin{array}{${'c'.repeat(cols)}} ${body} \\end{array}`;
  }
  case 'mtr':
  case 'mtd':
    return convertChildren(el);
  default:
    return convertChildren(el);
  }
}

function fence(ch) {
  if (!ch) return '.';
  const map = { '{': '\\{', '}': '\\}', '⟨': '\\langle', '⟩': '\\rangle', '〈': '\\langle', '〉': '\\rangle', '|': '|', '‖': '\\|', '⌊': '\\lfloor', '⌋': '\\rfloor', '⌈': '\\lceil', '⌉': '\\rceil' };
  return map[ch] || ch;
}

function texAnnotation(el) {
  const anns = Array.from(el.getElementsByTagName ? el.getElementsByTagName('*') : [])
    .filter((n) => name(n) === 'annotation');
  const tex = anns.find((a) => /tex/i.test(a.getAttribute('encoding') || ''));
  return tex && tex.textContent.trim() ? tex.textContent.trim() : '';
}

/** <math> 是否为独立公式 */
export function isDisplayMath(mathEl) {
  return (mathEl.getAttribute && (mathEl.getAttribute('display') === 'block' || mathEl.getAttribute('mode') === 'display'));
}

/**
 * MathML 元素 → LaTeX 字符串（未清理），失败返回 ''。
 * 优先级：annotation TeX > 逐元素转换 > alttext > 纯文本
 */
export function mathmlToLatex(mathEl) {
  if (!mathEl) return '';
  const ann = texAnnotation(mathEl);
  if (ann) return ann;
  let converted;
  try {
    converted = convertNode(mathEl);
  } catch {
    converted = '';
  }
  converted = converted.replace(/\s{2,}/g, ' ').trim();
  if (converted) return converted;
  const alt = mathEl.getAttribute && mathEl.getAttribute('alttext');
  if (alt && alt.trim()) return alt.trim();
  return (mathEl.textContent || '').trim();
}

/** 数学字母区的字（𝐲 𝒞 𝔼）：[起点, 终点, 命令] */
const LETTER_STYLES = [
  [0x1d400, 0x1d433, 'mathbf'], [0x1d434, 0x1d467, ''], [0x1d468, 0x1d49b, 'boldsymbol'], [0x1d49c, 0x1d503, 'mathcal'], [0x1d504, 0x1d537, 'mathfrak'],
  [0x1d538, 0x1d56b, 'mathbb'], [0x1d56c, 0x1d59f, 'mathfrak'], [0x1d5a0, 0x1d66f, 'mathsf'], [0x1d670, 0x1d6a3, 'mathtt'],
  [0x1d6a4, 0x1d6e1, 'boldsymbol'], [0x1d6e2, 0x1d71b, ''], [0x1d71c, 0x1d7cb, 'boldsymbol'], [0x1d7ce, 0x1d7d7, 'mathbf'], [0x1d7d8, 0x1d7e1, 'mathbb'], [0x1d7e2, 0x1d7ff, ''],
];
const STYLED_LETTERS = /[\u{1D400}-\u{1D7FF}]+|[ℬℰℱℋℐℒℳℛ]|[ℭℌℑℜℨ]|[ℍℙ]/gu;

function styled(letters) {
  const code = letters.codePointAt(0);
  const style = code > 0xffff ? LETTER_STYLES.find(([from, to]) => code >= from && code <= to)?.[2] : { ℍ: 'mathbb', ℙ: 'mathbb' }[letters] || (/[ℭℌℑℜℨ]/.test(letters) ? 'mathfrak' : 'mathcal');
  const plain = mapChars(letters.normalize('NFKD'), GREEK);
  return style ? `\\${style}{${plain}}` : plain;
}

// 括号的大小、标点后的空当写在属性里：先在字前面放一个私有区的记号，转换完再换成命令
const FIRST_MARK = 0xe001;
const SIZES = ['big', 'Big', 'bigg', 'Bigg', 'left', 'right'];
const MARKS = /([\ue001-\ue006])|(\ue007)/g;
const markOf = (size) => String.fromCharCode(FIRST_MARK + SIZES.indexOf(size));
const BRACKET = /^[()[\]{}|‖⟨⟩⌊⌋⌈⌉]$/;

function markSizes(root) {
  const tall = (el) => name(el) === 'mo' && BRACKET.test(el.textContent.trim()) && el.getAttribute('stretchy') !== 'false' && !el.getAttribute('maxsize');
  const put = (el, size) => { el.textContent = markOf(size) + el.textContent.trim(); };
  [root, ...root.querySelectorAll('*')].forEach((el) => {
    if (name(el) === 'mo') {
      const size = parseFloat(el.getAttribute('maxsize') || '');
      if (size > 1 && BRACKET.test(el.textContent.trim())) put(el, SIZES[[1.5, 2, 2.5, Infinity].findIndex((most) => size < most)]);
      if (parseFloat(el.getAttribute('rspace') || '') >= 1) el.textContent += '\ue007';
    } else if (name(el) === 'mrow') {
      const kids = elementChildren(el);
      if (kids.length > 2 && tall(kids[0]) && tall(kids[kids.length - 1])) {
        put(kids[0], 'left');
        put(kids[kids.length - 1], 'right');
      }
    }
  });
}

/** 只看画出来的样子，不看附带的 TeX 源码：源码里有别处不认的命令时用 */
export function latexAsShown(mathEl) {
  const shown = name(elementChildren(mathEl)[0] || mathEl) === 'semantics' ? elementChildren(elementChildren(mathEl)[0])[0] : mathEl;
  if (!shown) return '';
  markSizes(shown);
  return convertNode(shown)
    .replace(MARKS, (_, mark, space) => (space ? '\\quad ' : `\\${SIZES[mark.charCodeAt(0) - FIRST_MARK]}`))
    .replace(/(\\[a-zA-Z]+)?[\u200b\u2061-\u2064]+(?=([a-zA-Z])?)/g, (_, command = '', letter) => (command && letter ? `${command} ` : command)) // 看不见的乘号
    .replace(STYLED_LETTERS, styled)
    .replace(/\\mathrm\{(\\[a-zA-Z]+)\}/g, '{$1}')
    .replace(/\^\{('+)([^{}']*)\}/g, (_, primes, rest) => (rest ? `${primes}^{${rest}}` : primes))
    .replace(/\\parallel(?![a-zA-Z])/g, '\\|')
    .replace(/≔/g, '\\coloneqq ')
    .replace(/\s{2,}/g, ' ').trim();
}
