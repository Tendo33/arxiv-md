/**
 * LaTeXML 给每张图的说明都是同一句「Refer to caption」。换成图号（「Figure 3 (a)」），
 * AI 和读者才知道正文里说的是哪一张；没有图号的（标志、题图）用文件名。
 * 要在表格拆开之前做：放在表格里的图，拆开以后就找不到外面的图注了。
 */
const PLACEHOLDER = /^(?:refer to caption|figure|image|\[uncaptioned image\])?$/i;
const NUMBERED = /\p{L}{3}|[图表]/u; // 「Figure 3」「Fig. 3」；「(a)」「B」只是其中一幅
const CONTENT = 'img, object, embed, svg, table, math';
const MAX_CLIMB = 5;

const flat = (text) => text.replace(/\s+/g, ' ').trim();

function ownTag(figure) {
  const tag = Array.from(figure.children).find((el) => el.nodeName === 'FIGCAPTION')?.querySelector('.ltx_tag');
  return tag ? flat(tag.textContent).replace(/[\s:.]+$/, '') : '';
}

function numberOutside(img) {
  const panels = [];
  let outermost = null;
  for (let figure = img.closest('figure'); figure; figure = figure.parentElement?.closest('figure')) {
    outermost = figure;
    const tag = ownTag(figure);
    if (NUMBERED.test(tag)) return [tag, ...panels].join(' ');
    if (tag) panels.unshift(tag);
  }
  return numberBeside(img, outermost) || panels.join(' ');
}

/** 两张图并排、各自的图注在下面一行：外层没有图号，按先后对上 */
function numberBeside(img, figure) {
  if (!figure) return '';
  const tags = Array.from(figure.querySelectorAll('figure')).map(ownTag).filter((tag) => NUMBERED.test(tag));
  const images = Array.from(figure.querySelectorAll('img'));
  if (tags.length === 1) return tags[0];
  return tags.length === images.length ? tags[images.indexOf(img)] : '';
}

const isBlank = (node) => !node.textContent.trim();
const holdsOnlyCaption = (el) => el.nodeName === 'FIGURE' && !el.querySelector(CONTENT)
  && flat(el.textContent) === flat(el.querySelector('figcaption')?.textContent || '');

/** 题图常写成「一段只放图，后面跟一个只有图注的 figure」 */
function numberBelow(img) {
  let node = img;
  for (let level = 0; node && level < MAX_CLIMB; level += 1) {
    for (let next = node.nextSibling; next; next = next.nextSibling) {
      if (next.nodeType === 1 && holdsOnlyCaption(next)) return ownTag(next);
      if (!isBlank(next)) return '';
    }
    node = node.parentElement;
    if (!node || /^(?:SECTION|ARTICLE|BODY|FIGURE|TD|TH)$/.test(node.nodeName)) return '';
  }
  return '';
}

function fileName(img) {
  const name = (img.getAttribute('src') || '').split(/[?#]/)[0].split('/').pop().replace(/\.\w+$/, '');
  const words = flat(name.replace(/%[0-9a-f]{2}/gi, ' ').replace(/[^\p{L}\p{N}.]+/gu, ' '));
  return /\p{L}{2}/u.test(words) && !name.startsWith('data:') ? words : 'image';
}

export function labelImages(doc) {
  doc.querySelectorAll('img').forEach((img) => {
    if (!PLACEHOLDER.test((img.getAttribute('alt') || '').trim())) return;
    img.setAttribute('alt', numberOutside(img) || numberBelow(img) || fileName(img));
  });
}
