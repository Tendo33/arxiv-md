import fs from 'fs';
import path from 'path';
import { pageContext, recentTasks, taskForPaper } from '../src/ui/popup/page-context';
import { onNextOutcome, notifyOutcome } from '../src/content/progress-ui';

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

describe('page-context', () => {
  test('abs / pdf / html 页解析出 id 与标题', () => {
    expect(pageContext({ url: 'https://arxiv.org/abs/1706.03762v7', title: '[1706.03762v7] Attention Is All You Need' }))
      .toMatchObject({ supported: true, kind: 'abs', arxivId: '1706.03762v7', title: 'Attention Is All You Need', loading: false });
    expect(pageContext({ url: 'https://arxiv.org/pdf/2401.00001.pdf', title: '2401.00001.pdf' }))
      .toMatchObject({ kind: 'pdf', arxivId: '2401.00001', title: 'arXiv:2401.00001' });
    expect(pageContext({ url: 'https://arxiv.org/html/2401.00001v2/', title: 'X', status: 'loading' }))
      .toMatchObject({ kind: 'html', arxivId: '2401.00001v2', loading: true });
    expect(pageContext({ url: 'https://arxiv.org/abs/hep-th/9901001?context=x', title: '' }).arxivId).toBe('hep-th/9901001');
  });
  test('非 arXiv 论文页 → 不支持', () => {
    for (const url of ['https://arxiv.org/list/cs.AI/recent', 'https://example.com/abs/1', '', undefined]) {
      expect(pageContext({ url }).supported).toBe(false);
    }
    expect(pageContext(null).supported).toBe(false);
  });
  test('最近任务倒序取 3 条；按论文找任务忽略版本号', () => {
    const ts = [1, 5, 3, 4].map((c) => ({ id: `t${c}`, createdAt: c, paperInfo: { arxivId: c === 3 ? '2401.1v2' : 'x' } }));
    expect(recentTasks(ts).map((x) => x.id)).toEqual(['t5', 't4', 't3']);
    expect(taskForPaper(ts, '2401.1').id).toBe('t3');
    expect(taskForPaper(ts, null)).toBeNull();
  });
});



describe('内容脚本回执', () => {
  test('onNextOutcome 只收到一次结果', () => {
    const cb = jest.fn();
    onNextOutcome(cb);
    notifyOutcome({ ok: true, filename: 'a.md' });
    notifyOutcome({ ok: false, error: 'x' });
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith({ ok: true, filename: 'a.md' });
  });
  test('转换器：forceMineru 且当前后端已配置时走 PDF 解析（R4-01）', () => {
    expect(read('src/core/converter/index.js')).toMatch(/paperInfo\.forceMineru\)\s*&&\s*pdfReady/);
    const idx = read('src/content/index.js');
    expect(idx).toMatch(/onNextOutcome\(sendResponse\)/);
    expect(idx).toMatch(/forceMineru\s*=\s*true/);
  });
});

