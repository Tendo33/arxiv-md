/** 从论文 HTML 里取出直接画在网页上的图，做成能单独打开的 SVG。链接由 markdown/paper-drawings.js 写进正文 */
import { parseHTML } from 'linkedom';

export const DRAWING_LINK = /\[(Diagram[^\]]*)\]\((https:\/\/(?:arxiv\.org|ar5iv\.labs\.arxiv\.org)\/html\/[^)\s#]+)#([^)\s]+)\)/g;

const SVG = 'http://www.w3.org/2000/svg';
const MATHML = 'http://www.w3.org/1998/Math/MathML';
const XHTML = 'http://www.w3.org/1999/xhtml';
const MATH_TAG = /^(math|m(?!ain$|ark$|enu|eta$|eter$)[a-z]+|semantics)$/i;
const STYLE = 'foreignObject{overflow:visible;font-family:"Latin Modern Math","STIX Two Math","Times New Roman",serif;line-height:1.2}'
  + 'foreignObject>*{display:block;white-space:nowrap}foreignObject p{margin:0}'
  + 'foreignObject .ltx_minipage,foreignObject .ltx_inline-block{white-space:normal}foreignObject img{max-width:100%}';
const KEEP = /^(id|class|style|href|src|alt|width|height|viewBox|version|transform|d|x|y|x1|x2|y1|y2|cx|cy|r|rx|ry|points|offset|overflow|gradientUnits|gradientTransform|spreadMethod|patternUnits|patternTransform|clipPathUnits|marker\w*|orient|refX|refY|(?:fill|stroke|stop|font|text|clip|dominant|color|opacity|vector)[\w-]*|colspan|rowspan|math\w+|display\w*|lspace|rspace|stretchy|accent|accentunder|largeop|movablelimits|symmetric|fence|separator|form|minsize|maxsize|linethickness|column\w+|row\w+|scriptlevel|depth|voffset)$/;

const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  // eslint-disable-next-line no-control-regex -- XML 里不许有控制字符
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');

/** HTML 写法（<br>、没有命名空间）换成 XML。space 是外层的命名空间：公式里的图，标注是没有 <math> 外壳的 MathML，补上 */
function toXml(node, space) {
  if (node.nodeType === 3) return escape(node.nodeValue);
  if (node.nodeType !== 1) return '';
  const tag = node.localName || node.tagName.toLowerCase();
  if (tag === 'object' && /^image\//.test(node.getAttribute('type') || '')) return `<img xmlns="${XHTML}" src="${escape(node.getAttribute('data') || '')}"/>`;
  if (/^(script|style|iframe|object|embed|annotation|annotation-xml)$/i.test(tag)) return '';
  const name = /^foreignobject$/i.test(tag) ? 'foreignObject' : tag;
  const own = space === SVG || tag === 'svg' ? SVG : space === MATHML || MATH_TAG.test(tag) ? MATHML : XHTML;
  const attrs = Array.from(node.attributes).filter((a) => KEEP.test(a.name)).map((a) => ` ${a.name}="${escape(a.value)}"`).join('');
  const body = Array.from(node.childNodes).map((child) => toXml(child, name === 'foreignObject' ? '' : own)).join('');
  const xml = (xmlns) => `<${name}${xmlns}${attrs}>${body}</${name}>`;
  if (own === space) return xml('');
  return own === MATHML && tag !== 'math' ? `<math xmlns="${MATHML}">${xml('')}</math>` : xml(` xmlns="${own}"`);
}

/** 从 from 处的开始标签到配对的结束标签 */
function element(html, from, tag) {
  const tags = new RegExp(`<(/?)${tag}(?=[\\s>])`, 'gi');
  tags.lastIndex = from;
  let depth = 0;
  for (let m = tags.exec(html); m; m = tags.exec(html)) {
    depth += m[1] ? -1 : 1;
    if (!depth) return html.slice(from, html.indexOf('>', m.index) + 1);
  }
  return '';
}

/** @returns {{ svg: string, images: string[] }[]} id 指的那张图；id 是公式时，公式里的每一张 */
export function drawingsOf(html, id) {
  const at = html.indexOf(`id="${id}"`);
  const start = html.lastIndexOf('<', at);
  const tag = /^<(svg|math)\b/i.exec(html.slice(start, start + 6))?.[1];
  if (at < 0 || !tag) return [];
  const { document } = parseHTML(`<!doctype html><html><body>${element(html, start, tag)}</body></html>`);
  return Array.from(document.querySelectorAll('svg')).filter((svg) => !svg.parentElement.closest('svg')).map((svg) => {
    const [width, height] = ['width', 'height'].map((side) => parseFloat(svg.getAttribute(side)) || 0);
    const box = svg.getAttribute('viewBox') || `0 0 ${width} ${height}`;
    const body = Array.from(svg.childNodes).map((child) => toXml(child, SVG)).join('');
    return {
      // 白底：线和字是黑的，深色笔记里透明底看不见
      svg: `<svg xmlns="${SVG}" width="${width}" height="${height}" viewBox="${box}" color="#000"><style>${STYLE}</style><rect x="${box.split(/[\s,]+/)[0]}" y="${box.split(/[\s,]+/)[1]}" width="100%" height="100%" fill="#fff"/>${body}</svg>`,
      images: Array.from(svg.querySelectorAll('img, object[type^="image/"]')).map((img) => img.getAttribute('src') || img.getAttribute('data')).filter(Boolean),
    };
  });
}
