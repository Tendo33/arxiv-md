/**
 * 网页转换器不认识的模板命令：命令名标成错误（随后删掉），参数却原样印在旁边——插图只剩「[width=]figures/x.pdf」，
 * 作者和单位挤成一段「Zhiruo Zhou1,2,eq」，定理没有「Theorem」。在删掉命令名之前，照着它写回该有的样子。
 */
const commandOf = (el) => el.textContent.trim();
const squeeze = (text) => text.replace(/\s+/g, ' ').trim();

/** 命令后面紧跟着的文字，可能在下一个段落里 */
function textAfter(command) {
  const skip = (node) => {
    while (node && (node.nodeType === 3 ? !node.textContent.trim() : node.nodeName?.toLowerCase() === 'br')) node = node.nextSibling;
    return node;
  };
  let next = skip(command.nextSibling);
  while (next?.nodeType === 1 && next.matches('.ltx_p')) next = skip(next.firstChild);
  return next?.nodeType === 3 ? next : null;
}

const GRAPHICS = /^\s*(?:\[[^\]]*\]\s*)*((?:[\w.+@-]+\/)*[\w.+@-]+\.(?:pdf|png|jpe?g|eps|ps|svg|tikz)|(?:[\w.+@-]+\/)+[\w.+@-]+)/i;

/** 图没有进网页：说清楚缺了哪张，给论文 PDF 的链接 */
function missingFigure(doc, command, pageUrl) {
  const text = textAfter(command);
  const [whole, path] = GRAPHICS.exec(text?.textContent || '') || [];
  if (!path) return;
  const id = /\/html\/([^?#]+?)\/?(?:[?#]|$)/.exec(pageUrl)?.[1];
  const words = `Figure missing from the web version: ${path.split('/').pop()}`;
  const note = doc.createElement(id ? 'a' : 'em');
  note.textContent = id ? `${words} (see the PDF)` : words;
  if (id) note.setAttribute('href', `https://arxiv.org/pdf/${id}`);
  text.textContent = text.textContent.slice(whole.length);
  text.before(note);
}

const SYMBOLS = { eq: '*', equal: '*', corr: '†', corresponding: '†' };

/** 从作者区里按命令切开：[{ kind, nodes }] */
function piecesOf(area) {
  const pieces = [];
  const read = (parent) => Array.from(parent.childNodes).forEach((node) => {
    if (node.nodeType === 1 && node.matches('.ltx_ERROR')) {
      const kind = /^\\add(author|affiliation)(?:break)?$|^\\firstcolumn(footnote)$/.exec(commandOf(node));
      pieces.push({ kind: kind?.[1] || kind?.[2] || '', nodes: [] });
    } else if (node.nodeType === 1 && node.matches('.ltx_p')) read(node);
    else pieces[pieces.length - 1]?.nodes.push(node);
  });
  read(area);
  return pieces.map((piece) => ({ ...piece, text: squeeze(piece.nodes.map((node) => node.textContent).join('')) })).filter((piece) => piece.text);
}

/** IEEE 新模板的作者区：名字一行，单位一行，说明一行。名字后面的代号写进括号 */
function authorBlock(doc) {
  const first = Array.from(doc.querySelectorAll('.ltx_ERROR')).find((el) => commandOf(el) === '\\addauthor');
  const area = first?.closest('.ltx_para');
  if (!area) return;
  const pieces = piecesOf(area);
  if (pieces.some((piece) => !piece.kind)) return; // 里面还有别的东西，不动
  const places = pieces.filter((piece) => piece.kind === 'affiliation').map(({ text }) => {
    const [, code = '', name] = /^(\d+|[a-z]+(?=\p{Lu}))?\s*(.*)$/u.exec(text);
    return { code, name };
  });
  const numbered = places.length > 1;
  const marks = new Map(Object.entries(SYMBOLS));
  places.forEach(({ code }, i) => { if (code) marks.set(code, numbered ? String(/^\d/.test(code) ? code : i + 1) : ''); });
  const words = [...marks.keys()].filter((mark) => /^[a-z]/.test(mark)).sort((a, b) => b.length - a.length).join('|');
  const ending = new RegExp(`(?:(?:\\d+|[*∗†‡§]|(?<![a-z],?)(?:${words})|(?<=,)(?:${words})|(?<=\\p{L})(?:${words})),?\\s*)+$`, 'u');
  const people = pieces.filter((piece) => piece.kind === 'author').map(({ text }) => {
    const codes = ending.exec(text)?.[0] || '';
    const shown = (codes.match(new RegExp(`\\d+|[*∗†‡§]|${words}`, 'g')) || []).map((code) => marks.get(code) ?? code).filter(Boolean);
    return `${squeeze(text.slice(0, text.length - codes.length))}${shown.length ? ` (${shown.join(', ')})` : ''}`;
  });
  const line = (...nodes) => { const p = doc.createElement('p'); p.append(...nodes); return p; };
  const lines = [line(people.join(', '))];
  if (places.length) lines.push(line(places.map(({ code, name }, i) => (numbered ? `${/^\d/.test(code) ? code : i + 1} ${name}` : name)).join('; ')));
  const notes = pieces.filter((piece) => piece.kind === 'footnote');
  if (notes.length) lines.push(line(...notes.flatMap(({ nodes }) => [...nodes, ' '])));
  area.replaceWith(...lines);
}

const LABELS = {
  theorem: 'Theorem', lemma: 'Lemma', corollary: 'Corollary', proposition: 'Proposition', definition: 'Definition', assumption: 'Assumption', remark: 'Remark',
  example: 'Example', claim: 'Claim', conjecture: 'Conjecture', observation: 'Observation', hypothesis: 'Hypothesis', problem: 'Problem', proof: 'Proof',
  keywords: 'Keywords', IEEEkeywords: 'Keywords', acknowledgments: 'Acknowledgments', acknowledgements: 'Acknowledgments',
};
const COMMAND_LABELS = { '\\Keywords': 'Keywords', '\\keywords': 'Keywords', '\\JEL': 'JEL' };

/** 命令写在一段话中间：从它开始另起一段 */
function startParagraph(doc, command) {
  const parent = command.parentElement;
  if (!parent?.matches('.ltx_p')) return;
  const before = Array.from(parent.childNodes);
  const at = before.indexOf(command);
  if (!before.slice(0, at).some((node) => node.textContent.trim() || (node.nodeType === 1 && node.querySelector('img')))) return;
  const rest = doc.createElement('p');
  rest.className = 'ltx_p';
  rest.append(...before.slice(at));
  parent.after(rest);
}

/** 定理、证明、关键词：开头补上名称。编号网页上没有，不猜 */
function label(doc, command, name) {
  startParagraph(doc, command);
  const next = command.nextElementSibling;
  const place = command.nextSibling?.nodeType === 3 && command.nextSibling.textContent.trim() ? null : next;
  const strong = doc.createElement('strong');
  const text = textAfter(command);
  const [whole, title] = /^\s*\[([^\]]+)\]\s*/.exec(text?.textContent || '') || [];
  if (title) text.textContent = text.textContent.slice(whole.length);
  strong.textContent = title && /^proof\b/i.test(title) ? `${title}.` : `${name}${title ? ` (${title})` : ''}.`;
  if (place?.matches('.ltx_p')) place.prepend(strong, ' ');
  else command.after(strong, ' ');
}

/** 在删掉 .ltx_ERROR 之前调用 */
export function restoreUnknownTemplate(doc, pageUrl = '') {
  const commands = Array.from(doc.querySelectorAll('.ltx_ERROR'));
  if (!commands.length) return;
  authorBlock(doc);
  commands.forEach((command) => {
    const name = commandOf(command);
    const known = COMMAND_LABELS[name] || LABELS[/^\{(\w+)\*?\}$/.exec(name)?.[1]];
    if (name === '\\includegraphics') missingFigure(doc, command, pageUrl);
    else if (known) label(doc, command, known);
    else if (name === '\\shortTitle') { // 页眉用的短标题，正文里已经有全名
      const text = textAfter(command);
      const title = squeeze(doc.querySelector('.ltx_title_document')?.textContent || '');
      if (text && title.startsWith(squeeze(text.textContent))) text.textContent = '';
    }
    else if (/^\{wrap\w+\}$/.test(name)) { // 版式参数「r0.3」
      const text = textAfter(command);
      if (text) text.textContent = text.textContent.replace(/^\s*(?:lstlisting|figure|table)?\s*(?:\[\d+\])?[rlioRLIO]?[\d.]+(?:pt|cm|in|em)?\s*(?=$|\n)/, '');
    }
  });
}
