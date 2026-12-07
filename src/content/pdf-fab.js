import { h, svg, setChildren } from '@utils/dom';
// A3-1：PDF 页悬浮转换按钮（样式取自 ui-v2 的 .fab，arXiv 主色）。放在 Shadow DOM 里，避免和 PDF 查看器互相影响。
const CSS = `
:host{all:initial}
.fab{position:fixed;right:24px;bottom:24px;z-index:2147483646;width:44px;height:44px;border-radius:50%;border:0;display:grid;place-items:center;
  background:var(--brand);color:var(--brand-on);box-shadow:0 0 0 2px #fff,inset 0 1px 0 rgba(255,255,255,.22),0 8px 20px -4px rgba(15,23,42,.48);cursor:pointer;font:700 14px/1 "Inter",-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;letter-spacing:-0.01em;
  --brand:#b31b1b;--brand-hover:#961616;--brand-on:#ffffff;--success:#0d7a3e;--danger:#b91c1c;transition:transform 210ms cubic-bezier(.34,1.35,.64,1),background-color 130ms cubic-bezier(.22,1,.36,1),box-shadow 210ms cubic-bezier(.22,1,.36,1)}
.fab::before{content:"";position:absolute;inset:-4px;border-radius:50%}
/* 设计验收 R3：PDF 查看器槽位固定 #282828、纸面白，不随系统深浅色；统一浅色方案 + 2px 白环 */
.fab:hover{transform:translateY(-2px);background:var(--brand-hover);box-shadow:0 0 0 2px #fff,inset 0 1px 0 rgba(255,255,255,.22),0 12px 24px -6px rgba(15,23,42,.56)}
.fab:active{transform:translateY(0) scale(.96);transition-duration:75ms}
.fab:focus-visible{outline:3px solid #93c5fd;outline-offset:3px}
.fab .ring{position:absolute;inset:-4px;border-radius:50%;border:3px solid transparent;pointer-events:none}
.fab.run .ring{border-color:var(--brand) transparent transparent transparent;animation:spin 750ms linear infinite}
.fab.ok{background:var(--success)}
.fab.err{background:var(--danger)}
.fab[aria-busy=true]{cursor:progress}
@keyframes spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.fab{transition:none}.fab:hover{transform:none}.fab.run .ring{animation:none;border-color:var(--brand)}}
`;
const ICON = {
  idle: 'M↓',
  run: 'M↓',
  // AR-04：图标交给 utils/dom.svg 构建
  ok: ['svg', { 'aria-hidden': 'true', width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2.5' }, [['path', { d: 'M5 12l5 5L20 7' }]]],
  err: ['svg', { 'aria-hidden': 'true', width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2.5' }, [['path', { d: 'M12 7v6M12 16.5v.5' }]]],
};

/**
 * @param {Document} doc
 * @param {{labels:{idle:string,run:string,ok:string,err:string}, onClick:()=>void}} opts
 */
export function mountPdfFab(doc, { labels, onClick }) {
  const host = doc.createElement('arxiv-md-fab');
  host.id = 'arxiv-md-pdf-fab';
  const root = host.attachShadow({ mode: 'open' });
  const style = doc.createElement('style');
  style.textContent = CSS;
  const btn = doc.createElement('button');
  btn.type = 'button';
  btn.className = 'fab';
  root.append(style, btn);
  let state = 'idle';
  let timer = null;

  const setState = (next) => {
    state = next;
    btn.className = next === 'idle' ? 'fab' : `fab ${next}`;
    const icon = ICON[next] || ICON.idle;
    setChildren(btn, h(doc, 'span', { class: 'ring' }), typeof icon === 'string' ? icon : svg(doc, icon));
    btn.setAttribute('aria-label', labels[next] || labels.idle);
    btn.title = labels[next] || labels.idle;
    btn.setAttribute('aria-busy', next === 'run' ? 'true' : 'false');
    if (timer) { clearTimeout(timer); timer = null; }
    if (next === 'ok' || next === 'err') timer = setTimeout(() => setState('idle'), next === 'ok' ? 4000 : 6000);
  };
  btn.addEventListener('click', () => {
    if (state === 'run') return;
    onClick();
  });
  setState('idle');
  (doc.body || doc.documentElement).appendChild(host);
  return { host, button: btn, setState, getState: () => state, remove: () => host.remove() };
}
