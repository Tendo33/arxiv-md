import { h, svg, setChildren } from '@utils/dom';
// 页面右下角的导出按钮：PDF 页、HTML 阅读页一直在；摘要页只在原位按钮滚出屏幕时出现（手机上原位按钮在一屏以下）。
// A3-1：PDF 页悬浮转换按钮（样式取自 ui-v2 的 .fab，arXiv 主色）。放在 Shadow DOM 里，避免和 PDF 查看器互相影响。
const CSS = `
:host{all:initial}
.fab{position:fixed;right:calc(24px + var(--off-x,0px));bottom:calc(24px + var(--off-y,0px));z-index:2147483646;width:44px;height:44px;border-radius:50%;border:0;display:grid;place-items:center;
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
/* 结果气泡：这些页面没有结果卡片，保存成什么名字、为什么失败都写在这里 */
.tip{position:fixed;right:calc(24px + var(--off-x,0px));bottom:calc(80px + var(--off-y,0px));z-index:2147483646;box-sizing:border-box;max-width:min(320px,calc(100vw - 32px));padding:10px 12px;border-radius:10px;border:1px solid #e2e8f0;background:#fff;color:#0f172a;box-shadow:0 12px 28px -8px rgba(15,23,42,.32);font:13px/1.5 "Inter",-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;overflow-wrap:anywhere}
.tip[hidden],.fab[hidden]{display:none}
.tip-act{display:inline-flex;align-items:center;min-height:28px;margin:4px 0 -4px;padding:0;border:0;background:none;color:#b31b1b;font:600 13px/1.4 inherit;font-family:inherit;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.tip-act:focus-visible{outline:2px solid #93c5fd;outline-offset:2px;border-radius:4px}
@media (max-width:600px){.fab{right:calc(16px + var(--off-x,0px));bottom:calc(16px + var(--off-y,0px))}.tip{right:calc(16px + var(--off-x,0px));bottom:calc(72px + var(--off-y,0px))}}
@keyframes spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.fab{transition:none}.fab:hover{transform:none}.fab.run .ring{animation:none;border-color:var(--brand)}}
`;
const TIP_VISIBLE_MS = 10000;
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
  const tip = doc.createElement('div');
  tip.className = 'tip';
  tip.setAttribute('role', 'status');
  tip.hidden = true;
  root.append(style, tip, btn);
  let state = 'idle';
  let timer = null;
  let tipTimer = null;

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
  const hideTip = () => { clearTimeout(tipTimer); tip.hidden = true; };
  const startTipTimer = () => { clearTimeout(tipTimer); tipTimer = setTimeout(hideTip, TIP_VISIBLE_MS); };
  /** @param {string} text @param {{ label: string, onClick: () => Promise<string>|string|void }} [action] onClick 返回的文字替换按钮 */
  const showTip = (text, action) => {
    if (!text) { hideTip(); return; }
    setChildren(tip, h(doc, 'div', {}, text));
    if (action) {
      const act = h(doc, 'button', { type: 'button', class: 'tip-act' }, action.label);
      act.addEventListener('click', async () => {
        const done = await action.onClick();
        if (done) act.textContent = done; else hideTip();
        startTipTimer();
      });
      tip.append(act);
    }
    tip.hidden = false;
    startTipTimer();
  };
  tip.addEventListener('mouseenter', () => clearTimeout(tipTimer));
  tip.addEventListener('mouseleave', startTipTimer);
  tip.addEventListener('focusin', () => clearTimeout(tipTimer));
  btn.addEventListener('click', () => {
    if (state === 'run') return;
    onClick();
  });
  setState('idle');
  // 手机上 arXiv 的 HTML 页常被宽表格、长公式撑得比屏幕宽，fixed 元素会贴到屏幕外；按真正看得见的那块区域往回收
  const view = doc.defaultView;
  const viewport = view?.visualViewport;
  const fit = () => {
    if (viewport.scale > 1.01) return; // 用户在放大看内容，不追着跑
    host.style.setProperty('--off-x', `${Math.max(0, Math.round(view.innerWidth - viewport.offsetLeft - viewport.width))}px`);
    host.style.setProperty('--off-y', `${Math.max(0, Math.round(view.innerHeight - viewport.offsetTop - viewport.height))}px`);
  };
  if (viewport) {
    fit();
    viewport.addEventListener('resize', fit);
    viewport.addEventListener('scroll', fit);
  }
  (doc.body || doc.documentElement).appendChild(host);
  return { host, button: btn, tip, setState, showTip, setHidden: (hidden) => { btn.hidden = hidden; if (hidden) hideTip(); }, getState: () => state, remove: () => { hideTip(); viewport?.removeEventListener('resize', fit); viewport?.removeEventListener('scroll', fit); host.remove(); } };
}
