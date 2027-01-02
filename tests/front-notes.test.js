/** 论文首页：附带信息写明白，作者名字照原样 */
import { parseHTML } from 'linkedom';
import { convertAr5ivDocument } from '@core/markdown/markdown-convert';

const person = (html) => `<span class="ltx_creator ltx_role_author"><span class="ltx_personname">${html}\n</span></span>`;
const authors = (...people) => `<div class="ltx_authors">\n${people.map(person).join('\n<span class="ltx_author_before">  </span>')}</div>`;
const pubnote = (role, name, html) => `<span class="ltx_pubnote ltx_role_${role}">${name && `<span class="ltx_note_name">${name}: </span>`}<span class="ltx_text">${html}</span></span>`;
const note = (role, type, html) => `<span class="ltx_note ltx_role_${role}"><sup class="ltx_note_mark">†</sup><span class="ltx_note_outer"><span class="ltx_note_content"><sup class="ltx_note_mark">†</sup><span class="ltx_note_type">${type}: </span>${html}</span></span></span>`;
const convert = (front, title = 'A Title') => convertAr5ivDocument(parseHTML(`<!doctype html><html><body><article class="ltx_document"><h1 class="ltx_title ltx_title_document">${title}</h1>${front}<div class="ltx_para"><p class="ltx_p">Text.</p></div></article></body></html>`).document, { assetPageUrl: 'https://arxiv.org/html/2401.00001' }).trim();

test('会议、DOI、主页写在作者下面，不再是一排注号；书号和页眉去掉', () => {
  const pub = `<span class="ltx_pubnotes">${pubnote('conference', 'Conference', 'The 9th Workshop; May 1, 2026; Rome')}${pubnote('booktitle', '', 'The 9th Workshop (W ’26), May 1, 2026, Rome')}${pubnote('doi', 'DOI', '<a href="https://doi.org/">10.1145/123.456</a>')}${pubnote('isbn', 'ISBN', '979-8-4007-3071-9')}${pubnote('ccs', 'CCS', 'Information systems')}</span>`;
  const md = convert(`${pub}${authors('Ada Lovelace')}${note('Homepage', 'Homepage', 'https://x.test')}${note('shortheadings', 'shortheadings', 'A Title / Lovelace')}`);
  expect(md).toBe(['# A Title', 'Ada Lovelace', 'Conference: The 9th Workshop (W ’26), May 1, 2026, Rome · DOI: [10.1145/123.456](https://doi.org/10.1145/123.456) · CCS concepts: Information systems · Homepage: <https://x.test>', 'Text.'].join('\n\n'));
});

test('没填的模板不写；说不清是谁的「共同贡献」不写；单位按编号列出', () => {
  const md = convert(`<span class="ltx_pubnotes">${pubnote('doi', 'DOI', 'XXXXXXX.XXXXXXX')}</span>${authors('Ada Lovelace')}${note('affiliationnotice', 'affiliationnotice', 'Equal contribution')}`);
  expect(md).toBe('# A Title\n\nAda Lovelace\n\nText.');
  const place = (n, name) => note('institutetext', 'institutetext', name).replaceAll('†', n);
  expect(convert(`${authors('Ada Lovelace')}${place(1, `Tokyo ${note('email', 'email', 'ada@x.test')}`)}${place(2, 'Kyoto')}`)).toContain('Affiliations: <sup>1</sup> Tokyo, ada@x.test; <sup>2</sup> Kyoto\n');
});

test('名字里的空格留着，并排的人用逗号隔开，写了两遍的名单只留一遍', () => {
  expect(convert(authors('Simon&nbsp;Johansson', 'and&nbsp;Andrey&nbsp;Kiselev'))).toContain('\nSimon Johansson, and Andrey Kiselev\n');
  expect(convert(authors('Ada Lovelace&nbsp;&nbsp;&nbsp;&nbsp;\n&nbsp;&nbsp;Alan Turing'))).toContain('\nAda Lovelace, Alan Turing\n');
  expect(convert(authors('Ada Lovelace<sup class="ltx_sup">1</sup>\u2003Alan Turing<sup class="ltx_sup">2</sup>'))).toContain('\nAda Lovelace<sup>1</sup>, Alan Turing<sup>2</sup>\n');
  expect(convert(authors('Ada Lovelace', 'Alan Turing', 'Ada Lovelace', 'Alan Turing'))).toContain('\nAda Lovelace, Alan Turing\n');
});

test('ORCID 图标不在名字和逗号之间留空格', () => {
  const orcid = '<span class="ltx_contact ltx_role_orcid"><a class="ltx_ref ltx_orcid" href="https://orcid.org/0"><svg></svg></a>\n</span>';
  const one = (name) => `<span class="ltx_creator ltx_role_author"><span class="ltx_annotated_personname">\n<span class="ltx_personname">${name}\n</span>\n${orcid}</span></span>`;
  expect(convert(`<div class="ltx_authors">${one('Ada Lovelace')}\n<span class="ltx_author_before">, </span>${one('Alan Turing')}</div>`)).toContain('\nAda Lovelace, Alan Turing\n');
});

test('标题里画成图的名字写出来', () => {
  expect(convert('', '<img src="a/yimu_wordmark.svg" alt="yimu wordmark" class="ltx_graphics">: Direct Your Avatar')).toContain('# yimu: Direct Your Avatar');
});

test('CCS 分类的两级之间写箭头，网页上只空了一格', () => {
  const { document } = parseHTML(`<!doctype html><html><body><article class="ltx_document"><h1 class="ltx_title ltx_title_document">T</h1><span class="ltx_pubnotes">${pubnote('ccs', 'CCS', 'Information systems\u00a0Question answering')}${pubnote('ccs', 'CCS', 'Hardware\u00a0Robotics')}</span><p class="ltx_p">Text</p></article></body></html>`);
  expect(convertAr5ivDocument(document, {})).toContain('CCS concepts: Information systems → Question answering; Hardware → Robotics');
});
