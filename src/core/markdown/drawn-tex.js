/**
 * 作者用画线、盒子、挪位置的底层命令拼出来的符号和小图，网页转换器会把这些命令原样写进公式源码，一个符号几百个字符，哪里都显示不了。
 * 这里只留下内容：自制符号留字，杨表还原成表格，公式里的小图换成方框（图另外给链接，见 paper-drawings.js）。
 */
const LOW_LEVEL = /\\(?:[hv]box|vtop|vcenter|[hv]rule|halign|mathchoice|pgfpicture|raisebox|resizebox|lower|raise|hss|hfil|lx@intercol|lx@cref)(?![a-zA-Z@])|\\lx@inpgf@ignorespaces/;
const BOXES = new Set(['hbox', 'vbox', 'vtop', 'vcenter']);
const SCALED = { raisebox: 1, resizebox: 2, scalebox: 1, rotatebox: 1 }; // 内容前面有几个参数
const SPACERS = new Set('hss vss hfil vfil hfill vfill hfilneg vfilneg ignorespaces nullfont makeatletter lx@intercol offinterlineskip'.split(' '));
const DIMENSION = /\s*-?[\d.]+\s*(?:pt|em|ex|mu|cm|mm)(?:\s*(?:plus|minus)\s*-?[\d.]+\s*(?:pt|fil+|em))*\s?/y;
const RULE_SIZE = /(?:\s*(?:width|height|depth)\s*=?\s*-?[\d.]+\s*pt,?)*/y;
const BOX_SIZE = /\s*(?:(?:to|spread)\s*-?[\d.]+\s*pt)?/y;
const OPTION = /\s*\[[^\]]*\]/y;
const BLANK = /\s*/y;
const STYLE = /\\(?:display|text|script|scriptscript)style(?![a-zA-Z])\s*/g;
const PICTURE_END = '\\endpgfpicture';
export const STAND_IN = '\\boxed{\\text{diagram}}';

/** 从 { 开始的一组到哪里结束（指向 } 的后一位） */
function closing(tex, from) {
  let depth = 0;
  for (let i = from; i < tex.length; i += 1) {
    if (tex[i] === '\\') i += 1;
    else if (tex[i] === '{') depth += 1;
    else if (tex[i] === '}') {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return tex.length;
}

/** 不在括号里的分隔处切开 */
function splitOutside(tex, mark) {
  const parts = [];
  let from = 0;
  let i = 0;
  while (i < tex.length) {
    if (tex.startsWith(mark, i) && (mark.length === 1 || !/[a-zA-Z]/.test(tex[i + mark.length] || ''))) {
      parts.push(tex.slice(from, i));
      i += mark.length;
      from = i;
    } else if (tex[i] === '{') i = closing(tex, i);
    else i += tex[i] === '\\' ? 2 : 1;
  }
  return [...parts, tex.slice(from)];
}

/** 盒子里是文字，夹着 $…$：合成一段公式源码，公式里不能再有 $ */
function mathOf(text) {
  return text.split(/(\$[^$]*\$)/).map((part) => {
    if (part.startsWith('$')) return part.slice(1, -1).replace(STYLE, '').trim();
    const words = part.replace(/~|\\ /g, ' ').replace(/[{}]/g, '').replace(/\s+/g, ' ');
    return words.trim() ? `\\text{${words}}` : '';
  }).filter(Boolean).join(' ');
}

/** 一格一格的小表（杨表）：第一行是格式 */
function gridOf(body, read) {
  const rows = splitOutside(body, '\\cr').slice(1)
    .map((row) => splitOutside(row, '&').map((cell) => mathOf(read(cell, true))))
    .filter((row) => row.some(Boolean));
  if (!rows.length) return '';
  const columns = Math.max(...rows.map((row) => row.length));
  const lines = rows.map((row) => `${row.join('&')}\\\\ \\hline`).join(' ');
  return `\\begin{array}{|${'c|'.repeat(columns)}}\\hline ${lines}\\end{array}`;
}

/** 从左往右读一遍，底层命令只留内容。inText：现在在盒子里，公式要写在 $…$ 里 */
class Reader {
  constructor(tex, inText, picture) {
    Object.assign(this, { tex, inText, picture, at: 0, out: '' });
  }

  again(part, inText) { return new Reader(part, inText, this.picture).read(); }

  skip(pattern) {
    pattern.lastIndex = this.at;
    this.at += pattern.exec(this.tex)?.[0].length || 0;
  }

  argument() {
    this.skip(BLANK);
    if (this.tex[this.at] !== '{') return '';
    const from = this.at + 1;
    this.at = closing(this.tex, this.at);
    return this.tex.slice(from, this.at - 1);
  }

  put(math) { if (math) this.out += this.inText ? `$${math}$` : math; }

  box(inside) { this.put(mathOf(this.again(inside, true))); }

  read() {
    while (this.at < this.tex.length) {
      const char = this.tex[this.at];
      const name = char === '\\' ? /^\\([a-zA-Z@]+)/.exec(this.tex.slice(this.at, this.at + 60))?.[1] : '';
      if (name) {
        this.at += name.length + 1;
        this.command(name);
        if (/[a-zA-Z]/.test(this.tex[this.at] || '') && /\\[a-zA-Z]+$/.test(this.out)) this.out += ' ';
      } else if (char === '{') {
        const inside = this.again(this.argument(), this.inText);
        this.out += this.inText ? inside : `{${inside}}`;
      } else if (char === '$' && this.inText) this.formula();
      else {
        this.out += this.tex.slice(this.at, this.at + (char === '\\' ? 2 : 1));
        this.at += char === '\\' ? 2 : 1;
      }
    }
    return this.out;
  }

  formula() {
    const from = this.at + 1;
    let end = from;
    while (end < this.tex.length && this.tex[end] !== '$') {
      if (this.tex[end] === '{') end = closing(this.tex, end);
      else end += this.tex[end] === '\\' ? 2 : 1;
    }
    this.out += `$${this.again(this.tex.slice(from, end), false)}$`;
    this.at = end + 1;
  }

  command(name) {
    if (name === 'pgfpicture') {
      const end = this.tex.indexOf(PICTURE_END, this.at);
      this.at = end < 0 ? this.tex.length : end + PICTURE_END.length;
      this.put(this.picture());
    } else if (BOXES.has(name)) {
      this.skip(BOX_SIZE);
      this.box(this.argument());
    } else if (name in SCALED) {
      for (let n = SCALED[name]; n; n -= 1) {
        this.skip(OPTION);
        this.argument();
      }
      this.skip(OPTION);
      this.box(this.argument());
    } else if (name === 'text') {
      const inside = this.argument();
      if (LOW_LEVEL.test(inside) || /\\kern/.test(inside)) this.box(inside);
      else this.out += `\\text{${inside}}`;
    } else if (name === 'mathchoice') { // 四种字号各写了一遍
      this.out += this.again(this.argument(), this.inText);
      for (let n = 0; n < 3; n += 1) this.argument();
    } else if (name === 'halign') {
      this.put(gridOf(this.argument(), (cell, inText) => this.again(cell, inText)));
    } else if (name === 'rule') {
      this.skip(OPTION);
      this.argument();
      this.argument();
    } else if (/^[hv]phantom$/.test(name)) {
      const inside = this.argument();
      if (!LOW_LEVEL.test(inside) && !/\\rule/.test(inside)) this.out += `\\${name}{${inside}}`;
    } else if (name === 'lx@cref') {
      this.argument();
      this.argument();
    } else if (/^[hv]rule$/.test(name)) this.skip(RULE_SIZE);
    else if (/^(?:kern|lower|raise)$/.test(name) || (this.inText && /^[hv]skip$/.test(name))) this.skip(DIMENSION);
    else if (!SPACERS.has(name)) this.out += `\\${name}`;
  }
}

/**
 * @param {string} tex 公式源码
 * @param {() => string} [picture] 依次给出每张小图的替代写法
 */
export function withoutDrawingCode(tex, picture = () => STAND_IN) {
  return LOW_LEVEL.test(tex) ? new Reader(tex.replace(/\\lx@inpgf@ignorespaces/g, ''), false, picture).read().trim() : tex;
}

const ACCENTS = { '~': 'tilde', '˜': 'tilde', '^': 'hat', 'ˆ': 'hat', '¯': 'bar', '→': 'vec', '˙': 'dot' };
/** 小图里的标注只有 MathML，没有源码 */
export function texOfMathml(node) {
  const tag = (node.tagName || '').toLowerCase();
  if (/^annotation/.test(tag)) return '';
  if (/^(?:msub|msup|msubsup)$/.test(tag)) {
    const [base = '', first = '', second = ''] = Array.from(node.children, texOfMathml);
    if (tag === 'msubsup') return `${base}_{${first}}^{${second}}`;
    return `${base}${tag === 'msub' ? '_' : '^'}{${first}}`;
  }
  if (tag === 'mover') {
    const [base = '', over = ''] = Array.from(node.children, texOfMathml);
    return `\\${ACCENTS[over] || `overset{${over}}`}{${base}}`;
  }
  const inside = Array.from(node.childNodes, (kid) => (kid.nodeType === 3 ? kid.textContent.replace(/[\u200b\u2061-\u2064]/g, '').replace(/\s+/g, ' ') : texOfMathml(kid))).join('').trim();
  if (tag === 'mtext' || (tag === 'mi' && /^[a-zA-Z]{2,}$/.test(inside))) return inside ? `\\text{${inside}}` : '';
  return inside;
}
