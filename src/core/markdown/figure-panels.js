/**
 * 一张图里的几幅小图，网页上一行排几幅，笔记里也排几幅：换成一张只放图的表，说明写在各自下面一格。
 * 不这样做，每幅小图各占一段，几十幅就是一长条。
 * 只动「每格一幅图、最多再加一句说明」的行；自己有图号的（Figure 4 和 Figure 5 并排）是两张图，照旧各写各的。
 */
const NUMBERED = /\p{L}{3}|[图表]/u;
const flat = (text) => text.replace(/\s+/g, ' ').trim();

/** 一格里的图和说明；还有别的东西时返回 null */
function panelOf(cell) {
  const images = cell.querySelectorAll('img');
  const captions = cell.querySelectorAll('figcaption');
  if (images.length !== 1 || captions.length > 1) return null;
  if (cell.querySelector('table, .ltx_tabular, svg, pre, .ltx_listing, .ltx_flex_figure, .ltx_note')) return null;
  const [caption] = captions;
  if (flat(cell.textContent) !== flat(caption?.textContent || '')) return null;
  if (caption && NUMBERED.test(caption.querySelector('.ltx_tag')?.textContent || '')) return null;
  return { image: images[0], caption };
}

/** 网页上的每一行；ltx_flex_break 换行 */
function rowsOf(flex) {
  const rows = [[]];
  for (const el of Array.from(flex.children)) {
    if (el.classList.contains('ltx_flex_break')) rows.push([]);
    else if (el.classList.contains('ltx_flex_cell')) rows[rows.length - 1].push(panelOf(el));
    else return [];
  }
  return rows.filter((row) => row.length);
}

export function arrangePanels(doc) {
  doc.querySelectorAll('.ltx_flex_figure').forEach((flex) => {
    const rows = rowsOf(flex);
    const width = Math.max(0, ...rows.map((row) => row.length));
    if (width < 2 || rows.some((row) => row.includes(null))) return;

    const table = doc.createElement('table');
    table.className = 'ltx_tabular';
    const addRow = (nodes) => {
      const tr = doc.createElement('tr');
      for (let x = 0; x < width; x += 1) {
        const td = doc.createElement('td');
        if (nodes[x]) td.append(...nodes[x]);
        tr.appendChild(td);
      }
      table.appendChild(tr);
    };
    rows.forEach((row) => {
      addRow(row.map(({ image }) => [image]));
      if (row.some(({ caption }) => caption)) addRow(row.map(({ caption }) => caption && [caption]));
    });
    flex.replaceWith(table);
  });
}
