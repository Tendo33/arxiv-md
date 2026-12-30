// release-polish 设计 NTF5：中文进行态统一「正在…」+「导出」，按钮名用「」，『』只用于嵌套
import { translations } from '../src/config/locales';
const { zh } = translations;

test('进行态统一「正在…」，动词用「导出」', () => {
  expect(zh.content_progress_checking).toBe('正在查找 HTML 版本…');
  expect(zh.content_progress_parsing).toBe('{provider} 正在解析…');
});
test('zh 文案里没有「X中…」进行态', () => {
  const bad = Object.entries(zh).filter(([, v]) => typeof v === 'string' && /[\u4e00-\u9fff]中(…|$)/.test(v));
  expect(bad).toEqual([]);
});
test('zh 文案不用弯引号/直引号，『』只出现在「」里面', () => {
  for (const [k, v] of Object.entries(zh)) {
    if (typeof v !== 'string') continue;
    expect([k, /[“”‘’"]/.test(v)]).toEqual([k, false]);
    let depth = 0;
    for (const ch of v) {
      if (ch === '「') depth++;
      if (ch === '」') depth--;
      if (ch === '『') expect([k, depth > 0]).toEqual([k, true]);
    }
  }
});
