import { layoutPdfText } from '@pdf-core/text/layout';

const BODY = { size: 10, font: 'Serif-Roman' };
const HEAD = { size: 9, font: 'Sans-Semibold', bold: true };
const at = (x, y, str, style = BODY) => ({ str, x, y, w: str.length * 5, ...style });
const text = (y, n = 4) => Array.from({ length: n }, (_, i) => at(50, y - i * 12, i === n - 1 ? 'and this is where the whole paragraph comes to its end.' : 'These are lines of running text, which fill the column from its left to its right side.'));
const filler = text(770, 12);
const read = (...items) => layoutPdfText([{ width: 600, height: 800, number: 2, items: [...filler, ...items.flat()] }]).markdown;

test('a heading over two lines is one heading, though its second line starts in lower case', () => {
  const md = read(at(50, 600, 'Comparison of the factors that are associated with vaccination in young', HEAD), at(50, 588, 'women and men', HEAD), text(576));
  expect(md).toMatch(/^#+ Comparison of the factors that are associated with vaccination in young women and men$/m);
  expect(md).toMatch(/^These are lines of running text/m);
});

test('a quote in italics over two lines stays text', () => {
  const italic = { size: 10, font: 'Serif-It' };
  const md = read(at(50, 600, 'If I knew that it was free of charge, that would be very good. (Klara, aged', italic), at(50, 588, 'forty)', italic), text(560));
  expect(md).not.toMatch(/^#+ If I knew/m);
});

test('a numbered heading on the same line as its text', () => {
  const lead = '2.2.1 Dynamics and constraints.';
  const md = read(at(50, 600, lead, { ...BODY, font: 'Serif-Bold', bold: true }), at(210, 600, 'The dynamics of the movement go by these equations.'), text(588));
  expect(md).toMatch(/^#### 2\.2\.1 Dynamics and constraints\n\nThe dynamics of the movement/m);
});

test('statements after the text are sections of their own', () => {
  const small = { size: 8, font: 'Sans-Cn' };
  const row = (y, name, rest) => [at(50, y, name, { size: 8, font: 'Sans-BdCn', bold: true }), at(50 + name.length * 5 + 4, y, rest, small)];
  const pages = [{ width: 600, height: 800, number: 1, items: filler }, { width: 600, height: 800, number: 2, items: [at(50, 790, 'Conclusion', HEAD), ...filler, ...row(600, 'Contributors', 'AB wrote the first draft.'), ...row(588, 'Data availability statement', 'Data are available upon request.')] }];
  const md = layoutPdfText(pages).markdown;
  expect(md).toContain('## Contributors\n\nAB wrote the first draft.\n\n## Data availability statement\n\nData are available upon request.');
});

test('who the authors are is not part of the conclusion (BMJ, BMC)', () => {
  const small = { size: 8, font: 'Sans-Cn' };
  const own = (y, name) => at(50, y, name, { size: 8, font: 'Sans-BdCn', bold: true });
  const place = (y, no, name) => [at(50, y + 3, no, { ...small, size: 5.3 }), at(53, y, name, small)];
  const last = [at(50, 790, 'Conclusion', HEAD), ...filler, own(600, 'Author affiliations'), ...place(590, '1', 'University Hospital of Wales, Cardiff, UK'), ...place(580, '2', 'Trauma Unit, Cardiff, UK'), own(560, 'ORCID iDs'), at(50, 550, 'Ann Lee https://orcid.org/0000-0002-0853-1485', small)];
  const md = layoutPdfText([{ width: 600, height: 800, number: 1, items: filler }, { width: 600, height: 800, number: 2, items: last }]).markdown;
  expect(md).toMatch(/\n\n## Author affiliations\n\n.*University Hospital of Wales.*Trauma Unit, Cardiff, UK\n\n## ORCID iDs\n\nAnn Lee/);
});
