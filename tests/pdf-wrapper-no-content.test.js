// 作者用 \includepdf 把整篇 PDF 塞进 LaTeX（1412.6980 Adam 等）：arXiv HTML 只有一句「See pages 1-last of x.pdf」，
// ar5iv 只有每页的截图。两边都没有正文，要提示用 PDF，不能存一篇空笔记还报成功。
jest.mock('@utils/logger', () => ({ __esModule: true, default: { error: jest.fn(), info: jest.fn(), warn: jest.fn(), debug: jest.fn() } }));
import { isNoContentPage } from '../src/core/html-paper';
import converter from '../src/core/converter/ar5iv-converter';
import { exportArxivPaper } from '../src/core/paper-export';
const fs = require('fs');
const path = require('path');

const fixture = (name) => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
const wrapper = fixture('arxiv-pdf-wrapper-1412.6980.html');
const pageImages = fixture('ar5iv-pdf-pages-1412.6980.html');
const paper = (body) => `<article class="ltx_document">${body}</article>`;
const placeholder = '<p class="ltx_p">See pages 1-last of <a href="https://x.pdf" class="ltx_ref">x.pdf</a></p>';

const resp = (body, url) => ({ ok: true, status: 200, url, headers: { get: () => 'text/html; charset=utf-8' }, text: async () => body });
const fetchImpl = async (u) => {
  if (/ar5iv/.test(u)) return resp(pageImages, u);
  if (/\/html\//.test(u)) return resp(wrapper, u);
  return resp('<feed><entry><id>http://arxiv.org/abs/1412.6980v9</id><title>Adam: A Method for Stochastic Optimization</title><summary>We introduce Adam.</summary><author><name>Diederik P. Kingma</name></author></entry></feed>', u);
};

test('只有 PDF 占位句的页面没有正文', () => {
  expect(isNoContentPage(wrapper)).toBe(true);
  expect(isNoContentPage(paper(placeholder + placeholder))).toBe(true);
});

test('有正文的论文夹着 PDF 附录，或正文里提到页码，仍算有正文', () => {
  expect(isNoContentPage(paper(`<p class="ltx_p">Real text.</p>${placeholder}`))).toBe(false);
  expect(isNoContentPage(paper('<p class="ltx_p">See pages 3-5 of the book for a proof. We extend it here.</p>'))).toBe(false);
});

test('两个来源都没有正文 → EMPTY_HTML', async () => {
  await expect(converter.convert('1412.6980', { fetchImpl })).rejects.toMatchObject({ code: 'EMPTY_HTML' });
});

test('离线转换退到标题和摘要，不返回空笔记', async () => {
  const result = await exportArxivPaper({ arxivId: '1412.6980', fetchImpl });
  expect(result.partial?.reason).toBe('no_html');
  expect(result.content).toContain('We introduce Adam.');
  expect(result.content).not.toContain('See pages');
});
