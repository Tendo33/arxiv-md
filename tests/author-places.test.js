import { parseHTML, Node } from 'linkedom';
import { convertAr5ivDocument } from '../src/core/markdown/markdown-convert.js';

const who = (name, places = '', extra = '') => `<span class="ltx_creator ltx_role_author"><span class="ltx_personname">${name}</span>${extra}${places && `<span class="ltx_author_notes"><span class="ltx_author_notes_content">${places}</span></span>`}</span>`;
const at = (place, role = 'affiliation') => `<span class="ltx_contact ltx_role_${role}"><span class="ltx_contact_name">Affiliation: </span>${place}</span>`;
const open = (people, intro = '') => {
  const { document } = parseHTML(`<html><body><article class="ltx_document"><h1 class="ltx_title ltx_title_document">T</h1><div class="ltx_authors">${people.join('<span class="ltx_author_before">  </span>')}</div>
    <div class="ltx_abstract"><h6 class="ltx_title">Abstract</h6><p class="ltx_p">Words.</p></div>
    <section class="ltx_section" id="S1"><h2 class="ltx_title">1 Introduction</h2><div class="ltx_para"><p class="ltx_p">First words${intro}.</p></div></section></article></body></html>`);
  const md = convertAr5ivDocument(document, {});
  const text = typeof md === 'string' ? md : md.markdown || md.content;
  return { text, lines: text.split(/\n{2,}/).map((line) => line.trim()) };
};
const sup = (x) => `<sup class="ltx_sup">${x}</sup>`;

beforeAll(() => {
  global.Node = Node;
});

describe('作者的单位', () => {
  test('每位都写了单位：同一家只写一次，编号跟在名字后面', () => {
    const { lines } = open([who('Ada Lovelace', at('NVIDIA') + at('MIT')), who('Alan Turing', at('MIT'))]);
    expect(lines).toContain('Ada Lovelace<sup>1,2</sup>, Alan Turing<sup>2</sup>');
    expect(lines).toContain('Affiliations: <sup>1</sup> NVIDIA; <sup>2</sup> MIT');
  });

  test('大家都在一处：不编号', () => {
    const { lines } = open([who('Ada Lovelace', at('MIT')), who('Alan Turing', at('MIT'))]);
    expect(lines).toContain('Ada Lovelace, Alan Turing');
    expect(lines).toContain('Affiliations: MIT');
  });

  test('只记在最后一位名下：列出单位，不说是谁的', () => {
    const { lines } = open([who('Ada Lovelace'), who('Alan Turing', at('NVIDIA') + at('MIT'))]);
    expect(lines).toContain('Ada Lovelace, Alan Turing');
    expect(lines).toContain('Affiliations: NVIDIA; MIT');
  });

  test('作者自己编了号，单位挤在一条里：照他的号拆开，邮箱不带', () => {
    const { lines } = open([who(`Ada Lovelace${sup(1)}, Alan Turing${sup(2)}`, at(`${sup(1)}Zhejiang University, China <br class="ltx_break">${sup(2)}Microsoft Research, China <br class="ltx_break">{ada, alan}@x.edu`))]);
    expect(lines).toContain('Ada Lovelace<sup>1</sup>, Alan Turing<sup>2</sup>');
    expect(lines).toContain('Affiliations: <sup>1</sup> Zhejiang University, China; <sup>2</sup> Microsoft Research, China');
  });

  test('名字后面粘着单位，记号的说明写在引言里', () => {
    const note = '<span class="ltx_note ltx_role_footnotetext"><sup class="ltx_note_mark">0</sup><span class="ltx_note_outer"><span class="ltx_note_content"><sup class="ltx_note_mark">0</sup><span class="ltx_note_type">footnotetext: </span><math alttext="\\dagger" display="inline"><mo>†</mo></math>: Core contributors.</span></span></span>';
    const { text, lines } = open([who('Ada Lovelace'), who(`Gabriel Synnaeve${sup('†')}Meta AI`)], note);
    expect(lines).toContain('Ada Lovelace, Gabriel Synnaeve†');
    expect(lines).toContain('Affiliations: Meta AI');
    expect(text.indexOf('Core contributors')).toBeLessThan(text.indexOf('## Abstract'));
    expect(lines).toContain('First words.');
  });

  test('地址并进单位，说明写明是谁，网址能点', () => {
    const { lines } = open([who('Ada Lovelace', at('University of Washington') + at('Seattle, WA, USA') + at('Equal contribution', 'note')), who('Alan Turing', at('NVIDIA, Code: https://example.org/code')), who('Grace Hopper', at('MIT'))]);
    expect(lines).toContain('Affiliations: <sup>1</sup> University of Washington, Seattle, WA, USA; <sup>2</sup> NVIDIA; <sup>3</sup> MIT');
    expect(lines).toContain('Equal contribution (Ada Lovelace) · Code: <https://example.org/code>');
  });

  test('没写单位、或者只写了邮箱：不多出一行', () => {
    expect(open([who('Ada Lovelace'), who('Alan Turing', at('{ada, alan}@x.edu'))]).text).not.toContain('Affiliations');
  });
});
