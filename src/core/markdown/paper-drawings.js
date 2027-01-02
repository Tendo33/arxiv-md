/**
 * LaTeXML 把 TikZ、xy-pic 直接画在网页里（<svg class="ltx_picture">），没有图片地址，Turndown 只会留下图里的零散文字。
 * 这里换成指向原图位置的链接，图里的文字跟在后面；连图片一起保存时，再按同一个链接取出 SVG 存成文件（见 paper-images.js）。
 */
import { STAND_IN as XY_STAND_IN, texOfMathml, withoutDrawingCode } from './drawn-tex.js';

const PROSE = 120; // 一个格子里有这么多字，就是正文装在框里，不是图上的标注
const ICON = 40; // 比这还小、又没有字的是行内小图标
const flat = (el) => el.textContent.replace(/\s+/g, ' ').trim();
const XY = '\\lx@xy@svg';
export const DRAWING_CLASS = 'to-md-drawing';
const AFTER_CLASS = 'to-md-after-equation';

/** 图上的一处标注：公式算它的 alttext，不把每个符号的 MathML 和 TeX 各算一遍 */
function lengthOf(label) {
  const copy = label.cloneNode(true);
  copy.querySelectorAll('annotation, annotation-xml').forEach((n) => n.remove());
  return flat(copy).length;
}

const labelsOf = (svg) => Array.from(svg.querySelectorAll('foreignObject')).filter((fo) => fo.parentElement.closest('foreignObject') === null);

/** 带边框、底色的文字框（tcolorbox）、圈起来的数字也是 ltx_picture：里面是正文，照原样导出 */
function isDrawing(svg, labels) {
  const longest = Math.max(0, ...labels.map(lengthOf));
  if (!svg.querySelector('path, line, circle, ellipse, polygon, polyline, rect')) return false;
  if (!labels.length) return ['width', 'height'].every((side) => parseFloat(svg.getAttribute(side)) >= ICON);
  if (labels.length <= 3 && longest >= PROSE) return false;
  return labels.length > 1 || ['width', 'height'].every((side) => parseFloat(svg.getAttribute(side)) >= 3 * ICON);
}

function captionTag(node) {
  for (let figure = node.closest('figure'); figure; figure = figure.parentElement?.closest('figure')) {
    const tag = Array.from(figure.children).find((el) => el.matches('figcaption'))?.querySelector('.ltx_tag');
    const text = tag ? flat(tag).replace(/[\s:.]+$/, '') : '';
    if (/[A-Za-z]/.test(text)) return text;
  }
  return '';
}

function link(doc, node, pageUrl) {
  const id = node.getAttribute('id') || node.closest('[id]')?.getAttribute('id') || '';
  const label = ['Diagram', captionTag(node)].filter(Boolean).join(', ');
  if (!pageUrl || !id) return doc.createTextNode(`[${label}]`);
  const a = doc.createElement('a');
  a.setAttribute('href', `${pageUrl.split('#')[0]}#${id}`);
  a.textContent = label;
  return a;
}

/** `\lx@xy@svg{…}` 是 LaTeXML 的内部写法，几千个字符，哪里都显示不了 */
export function dropXyCode(tex) {
  let out = tex;
  for (let at = out.indexOf(XY); at >= 0; at = out.indexOf(XY)) {
    let end = at + XY.length;
    if (out[end] === '{') {
      let depth = 0;
      do {
        if (out[end] === '\\') end += 1;
        else if (out[end] === '{') depth += 1;
        else if (out[end] === '}') depth -= 1;
        end += 1;
      } while (depth && end < out.length);
    }
    out = `${out.slice(0, at)}${XY_STAND_IN}${out.slice(end)}`;
  }
  return out.trim();
}

/** 标注只要内容：去掉字号；公式里的图，标注是没有 TeX 原文的 MathML，按文字算 */
function tidyLabel(doc, label) {
  const maths = Array.from(label.querySelectorAll('math'));
  maths.forEach((math) => {
    const tex = math.getAttribute('alttext');
    if (tex) math.setAttribute('alttext', tex.replace(/\\(?:display|text|script|scriptscript)style(?![a-zA-Z])\s*/g, '').replace(/^\{(.*)\}$/, (whole, inner) => (/^[^{}]*(?:\{[^{}]*\}[^{}]*)*$/.test(inner) ? inner : whole)));
  });
  if (maths.length || !label.querySelector('mi, mo, mn, mtext')) return;
  label.querySelectorAll('annotation, annotation-xml').forEach((note) => note.remove());
  label.replaceChildren(doc.createTextNode(flat(label)));
}

/** 分了段的短标注会把整行拆开：段落换成它的内容，公式里面不动 */
function flattenLabel(label) {
  label.querySelectorAll('p, div').forEach((part) => {
    if (!part.closest('math')) part.replaceWith(...part.childNodes, ' ');
  });
}

/** 链接和图里的文字；流程图的格子里可能是整段文字，分段留着，不挤成一行 */
function describe(doc, node, labels, pageUrl) {
  const box = doc.createElement('span');
  box.className = DRAWING_CLASS;
  box.append(link(doc, node, pageUrl));
  labels.forEach((label) => tidyLabel(doc, label));
  const texts = labels.filter((label) => flat(label) || label.querySelector('img, object'));
  if (texts.some((label) => lengthOf(label) >= PROSE)) {
    return [box, ...texts.map((label) => { const div = doc.createElement('div'); div.append(...label.childNodes); return div; })];
  }
  texts.forEach(flattenLabel);
  texts.forEach((label, i) => box.append(i ? ' · ' : ' (in it: ', ...label.childNodes));
  if (texts.length) box.append(')');
  return [box];
}

/** 公式位置上的图：放到公式表格后面自成一段；表格里没有别的内容就去掉表格，编号跟着图走 */
function afterEquation(doc, table, nodes) {
  const p = doc.createElement('div');
  p.append(...nodes);
  const last = table.nextElementSibling?.classList.contains(AFTER_CLASS) ? table.nextElementSibling : null;
  if (last) { last.append(p); return; }
  const place = doc.createElement('div');
  place.className = AFTER_CLASS;
  place.append(p);
  table.after(place);
}

const equationOf = (node) => {
  let table = null;
  for (let el = node.closest('table'); el?.matches('.ltx_equation, .ltx_equationgroup, .ltx_eqn_table'); el = el.parentElement?.closest('table')) table = el;
  return table;
};

/** 公式里用 TikZ 画的小图：只圈着一个标注的，写成带框的标注；其余写「diagram」，图的链接跟在公式后面 */
function picturesInside(math) {
  const svgs = Array.from(math.querySelectorAll('svg')).filter((svg) => !svg.parentElement.closest('svg'));
  const linked = [];
  let n = 0;
  const tex = withoutDrawingCode(math.getAttribute('alttext'), () => {
    const svg = svgs[n];
    n += 1;
    const labels = svg ? labelsOf(svg) : [];
    const plain = labels.length === 1 && !labels[0].querySelector('svg, img, table, mfrac, mtable') && lengthOf(labels[0]) < ICON;
    const label = plain ? texOfMathml(labels[0]).trim() : '';
    if (label) return `\\boxed{${label}}`;
    if (svg) linked.push(svg);
    return XY_STAND_IN;
  });
  return { tex, linked };
}

/** 在处理公式之前调用：标注里的公式随后和正文公式一样转换 */
export function replaceDrawings(doc, pageUrl = '') {
  const equations = new Set();
  const place = (node, nodes, keep) => {
    const table = equationOf(node);
    if (!table) { keep ? node.after(' ', ...nodes) : node.replaceWith(' ', ...nodes, ' '); return; }
    if (!keep) node.remove();
    equations.add(table);
    afterEquation(doc, table, nodes);
  };
  doc.querySelectorAll('math').forEach((math) => {
    if (!math.getAttribute('alttext')?.includes(XY)) return;
    const labels = Array.from(math.querySelectorAll('svg')).flatMap(labelsOf);
    const tex = dropXyCode(math.getAttribute('alttext'));
    math.setAttribute('alttext', tex);
    math.querySelectorAll('annotation').forEach((note) => { note.textContent = dropXyCode(note.textContent); });
    const nodes = describe(doc, math, labels, pageUrl);
    math.querySelectorAll('svg').forEach((svg) => svg.remove());
    place(math, nodes, tex.replace(/\\displaystyle|[\s.,]/g, '') !== XY_STAND_IN);
  });
  doc.querySelectorAll('math[alttext]').forEach((math) => {
    if (math.parentElement?.closest('math')) return;
    const { tex, linked } = picturesInside(math);
    if (tex === math.getAttribute('alttext')) return;
    math.setAttribute('alttext', tex);
    const nodes = linked.flatMap((svg) => [' ', ...describe(doc, svg, labelsOf(svg), pageUrl)]);
    math.querySelectorAll('svg').forEach((svg) => svg.remove());
    if (nodes.length) place(math, nodes, tex.replace(/\\displaystyle|[\s.,]/g, '') !== XY_STAND_IN);
  });
  doc.querySelectorAll('svg.ltx_picture').forEach((svg) => {
    if (svg.parentElement?.closest('svg')) return;
    const labels = labelsOf(svg);
    if (isDrawing(svg, labels)) place(svg, describe(doc, svg, labels, pageUrl));
  });
  equations.forEach((table) => {
    if (table.querySelector('math, img, svg')) return;
    const number = flat(table);
    if (number && !/^\(?[\w.\s]+\)?$/.test(number)) return;
    if (number) table.nextElementSibling.lastElementChild.append(` ${number}`);
    table.remove();
  });
}
