// 图里的字（坐标轴、图例、流程图）归到图注下面，不当成正文段落；正文、标题、注释的尾巴留在原处
import { layoutPdfText } from '@pdf-core/text/layout';

const at = (str, x, y, size = 9, font = 'Body') => ({ str, x, y, w: str.length * size * 0.45, size, bold: false, font });
const body = (y, n) => Array.from({ length: n }, (_, i) => ({ ...at(`Body text line ${i} that is long enough to count as the usual size of this page.`, 50, y - i * 12), w: 480 }));
const caption = (y, text = 'Figure 1. Accuracy during training of the two models.') => at(text, 50, y, 8);
const md = (items) => layoutPdfText([{ width: 600, height: 800, number: 1, items, rules: [] }]).markdown;

const chart = [at('Accuracy', 300, 620, 5, 'Sans'), at('0.9', 120, 600, 5, 'Sans'), at('0.8', 120, 560, 5, 'Sans'), at('10 KAN train', 300, 560, 5, 'Sans'), at('0', 140, 530, 5, 'Sans'), at('5000', 300, 530, 5, 'Sans'), at('Steps', 300, 520, 5, 'Sans')];

test('words inside a figure go in one line under its caption', () => {
  const out = md([...body(780, 10), ...chart, caption(490), ...body(450, 10)]);
  expect(out).toContain('> **Figure 1** (PDF p. 1) Accuracy during training of the two models.\n\n(In the figure: Accuracy · 0.9 · 0.8 · 10 KAN train · 0 · 5000 · Steps)\n\nBody text line 0');
  expect(out).not.toMatch(/^(0\.9|Steps)/m);
});

test('headings and the text above the figure stay where they are', () => {
  const out = md([...body(780, 10), { ...at('3.2 Results', 50, 645, 11, 'Bold'), bold: true }, at('The model of this section.', 50, 630), ...chart, caption(490), ...body(450, 10)]);
  expect(out).toMatch(/^#+ 3\.2 Results$/m);
  expect(out).toContain('The model of this section.');
  expect(out.match(/\(In the figure: (.*)\)/)[1]).toMatch(/^Accuracy · 0\.9/);
});

test('the end of a note above a figure is not taken for its words', () => {
  const out = md([...body(780, 10), at('Values are given as the mean of all runs in the group and the', 50, 560, 7, 'Sans'), at('standard deviation', 50, 551, 7, 'Sans'), caption(520), ...body(450, 10)]);
  expect(out).not.toContain('In the figure');
  expect(out).toContain('standard deviation');
});

test('a caption right after an unfinished line is still a caption once the figure is gone', () => {
  const lines = body(780, 10);
  const out = md([...lines, ...chart, { ...caption(490), size: 9 }, ...body(450, 10)]);
  expect(out).toContain('> **Figure 1** (PDF p. 1) Accuracy');
});

test('nothing is taken from the top of the first page', () => {
  const out = md([at('A Study of Models', 200, 760, 18, 'Bold'), at('Ann Lee', 250, 730, 8), at('Example University', 250, 720, 8), at('Example Town', 250, 710, 8), caption(600), ...body(560, 30)]);
  expect(out).not.toContain('In the figure');
});
