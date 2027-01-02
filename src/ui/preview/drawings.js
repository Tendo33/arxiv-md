/**
 * 正文里的「[Diagram](论文地址#图) (in it: 图里的字)」在预览页换成图本身：先显示链接和字，取到图再换；取不到就一直是链接。
 * 图里的字是写给 AI 看的，看得见图时收进图的说明里。存出去、复制走的内容不变。
 */
import { drawingsAt, PAPER_PAGE } from '@core/drawing-links';

const WORDS = /^\s*\(in it: /;
const NUMBER = /^\s*\([\w.\u2032']+\)\s*$/; // 公式的编号，跟在图后面

/** 链接后面那对括号里的内容从正文里拿掉，返回里面的字。公式整个算一个，里面的括号不数 */
function takeWords(link) {
  const first = link.nextSibling;
  if (first?.nodeType !== 3 || !WORDS.test(first.data)) return '';
  const inside = [];
  let depth = 0;
  for (let node = first; node; node = node.nextSibling) {
    while (node.classList?.contains('keep')) { // 为了不换行，把公式和后面的标点包在一起：拆开
      const parts = Array.from(node.childNodes);
      node.replaceWith(...parts);
      [node] = parts;
    }
    const text = node.nodeType === 3 ? node.data : '';
    for (let i = 0; i < text.length; i += 1) {
      if (text[i] === '(') depth += 1;
      else if (text[i] === ')') depth -= 1;
      if (depth || text[i] !== ')') continue;
      inside.push(text.slice(0, i));
      const rest = text.slice(i + 1);
      const whole = inside.join('').replace(WORDS, '').replace(/\s+/g, ' ').trim();
      while (link.nextSibling !== node) link.nextSibling.remove();
      if (rest) node.data = rest; else node.remove();
      return whole;
    }
    if (node.nodeType !== 3) {
      const copy = node.cloneNode(true);
      copy.querySelectorAll?.('annotation').forEach((note) => note.remove());
      inside.push(copy.textContent);
    } else inside.push(text);
  }
  return ''; // 括号没有配上：不动
}

function draw(link, drawings) {
  const doc = link.ownerDocument;
  const name = link.textContent.trim();
  const words = takeWords(link);
  link.replaceChildren(...drawings.map((svg) => {
    const img = doc.createElement('img');
    img.alt = words ? `${name}: ${words}` : name;
    for (const side of ['width', 'height']) {
      const size = Math.round(Number(new RegExp(`^<svg[^>]* ${side}="([\\d.]+)"`).exec(svg)?.[1]));
      if (size) img.setAttribute(side, size);
    }
    img.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    return img;
  }));
  link.classList.add('drawing');
}

/** 自成一段的图居中；带编号的，编号靠右，和公式一样 */
function place(p) {
  const rest = Array.from(p.childNodes).filter((node) => !(node.nodeType === 3 ? !node.data.trim() : node.classList?.contains('drawing')));
  if (rest.length > 1 || (rest[0] && !(rest[0].nodeType === 3 && NUMBER.test(rest[0].data)))) return;
  p.classList.add('drawn');
  if (!rest[0]) return;
  const tag = p.ownerDocument.createElement('span');
  tag.className = 'tag';
  tag.textContent = rest[0].data.trim();
  rest[0].replaceWith(tag);
}

/** @param {(data: { page: string, ids: string[] }) => Promise<{ drawings?: Record<string, string[]> } | null>} ask */
export async function showDrawings(root, ask) {
  const pages = new Map();
  for (const link of root.querySelectorAll('a[href*="#"]')) {
    const [page, hash] = link.getAttribute('href').split('#');
    if (!PAPER_PAGE.test(page) || !/^Diagram\b/.test(link.textContent)) continue;
    const id = decodeURIComponent(hash);
    if (!pages.has(page)) pages.set(page, new Map());
    const links = pages.get(page);
    links.set(id, [...links.get(id) || [], link]);
  }
  await Promise.all(Array.from(pages, async ([page, links]) => {
    const found = (await ask({ page, ids: [...links.keys()] }).catch(() => null))?.drawings || {};
    for (const [id, all] of links) {
      all.forEach((link, nth) => {
        const mine = drawingsAt(found[id] || [], nth, all.length);
        if (mine.length) draw(link, mine);
      });
    }
    for (const p of new Set([...links.values()].flat().map((link) => link.closest('p')))) if (p?.querySelector('.drawing')) place(p);
  }));
}

export const drawingRenderer = (render, ask) => (markdown) => {
  const fragment = render(markdown);
  showDrawings(fragment, ask);
  return fragment;
};
