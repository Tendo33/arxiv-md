/**
 * v3 Design System verification (Linear / Raycast refined utility aesthetic, arXiv crimson brand).
 * Mathematically verifies WCAG AA contrast (>= 4.5:1 text, >= 3:1 controls) in both Light & Dark,
 * checks v3 layout structure for Popup & 2-column Settings workspace, and checks MCP UI hooks.
 */

import fs from 'node:fs';
import path from 'node:path';
import { parseTokens, ratio, resolve, over } from './helpers/contrast';
import { PAGE_BUTTON_STYLES } from '../src/content/page-button-styles';

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const ui = read('src/ui/shared/ui-v3.css');
const popHtml = read('src/ui/popup/popup.html');
const popCss = read('src/ui/popup/popup.css');
const setHtml = read('src/ui/settings/settings.html');
const setCss = read('src/ui/settings/settings.css');

const headCss = ui.slice(0, ui.indexOf('@media (prefers-color-scheme: dark)'));
const pick = (sel) => parseTokens(headCss, (s) => s === sel);
const light = pick(':root');
const dark = { ...light, ...pick('[data-theme="dark"]') };
const contrastOf = (tokens, fg, bg) => {
  const bgColor = resolve(`var(${bg})`, tokens);
  const fgColor = over(resolve(`var(${fg})`, tokens), bgColor);
  return ratio(fgColor, bgColor);
};

describe('v3 Design System & WCAG AA Contrast (arXiv crimson)', () => {
  test('HTML pages link ui-v3.css cleanly without legacy ui-v2.css or series.css', () => {
    expect(popHtml).toMatch(/href="ui-v3\.css"/);
    expect(popHtml).not.toMatch(/ui-v2\.css|series\.css/);
    expect(setHtml).toMatch(/href="ui-v3\.css"/);
    expect(setHtml).not.toMatch(/ui-v2\.css|series\.css/);
  });

  test('Popup v3 includes live MCP Bridge status pill and preserved action IDs', () => {
    expect(popHtml).toContain('id="mcpPill"');
    expect(popCss).toMatch(/\.mcp-pill\[data-state="connected"\]/);
    for (const id of ['exportBtn', 'copyBtn', 'mineruBtn', 'pdfBtn', 'taskList', 'confirmOverlay']) {
      expect(popHtml).toContain(`id="${id}"`);
    }
  });

  test('Settings v3 uses 2-column sidebar workspace with 4 panels, live previews, and MCP Bridge config', () => {
    expect(setHtml).toContain('class="opt-sidebar"');
    expect(setHtml).toContain('data-tab="general"');
    expect(setHtml).toContain('data-tab="export"');
    expect(setHtml).toContain('data-tab="mcp"');
    expect(setHtml).toContain('data-tab="about"');
    expect(setHtml).toContain('id="filenamePreview"');
    expect(setHtml).toContain('id="frontmatterPreview"');
    expect(setHtml).toContain('id="mcpConfigJson"');
    expect(setHtml).toContain('value="17390"');
    expect(setCss).toMatch(/grid-template-columns:\s*236px 1fr/);
  });

  const textPairs = [
    ['--text', '--surface'],
    ['--text-2', '--surface'],
    ['--text', '--surface-2'],
    ['--text-2', '--surface-2'],
    ['--brand-on', '--brand'],
    ['--brand-text', '--surface'],
    ['--success', '--success-bg'],
    ['--warning', '--warning-bg'],
    ['--danger', '--danger-bg'],
    ['--info', '--info-bg'],
  ];

  test.each([['light', light], ['dark', dark]])('%s theme meets WCAG AA (>= 4.5:1 text, >= 3:1 switch track)', (_mode, tokens) => {
    for (const [fg, bg] of textPairs) {
      expect(contrastOf(tokens, fg, bg)).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrastOf(tokens, '--text-disabled', '--surface')).toBeGreaterThanOrEqual(3.0);
  });

  test('injected page button dark mode crimson primary button meets WCAG AA >= 4.5:1', () => {
    const darkBtnTokens = parseTokens(PAGE_BUTTON_STYLES, (s) => s === '.arxiv-md-btn-container[data-theme="dark"]');
    const r = ratio(resolve(darkBtnTokens['--amd-brand-on'], darkBtnTokens), resolve(darkBtnTokens['--amd-brand'], darkBtnTokens));
    expect(r).toBeGreaterThanOrEqual(4.5);
  });
});
