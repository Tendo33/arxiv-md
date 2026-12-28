const fs = require('fs');
const path = require('path');
import { translations } from '@config/locales';

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

describe('设计验收 M1：模式卡、页面按钮、进度、统计不再写死 MinerU', () => {
  test('模式卡：PDF 解析模式 / 需要 Key（中英）', () => {
    expect(translations.zh.mode_mineru_title).toBe('PDF 解析');
    expect(translations.zh.mode_requires_token).toBe('需要 Key');
    expect(translations.en.mode_mineru_title).toBe('PDF parsing');
    expect(translations.en.mode_requires_token).toBe('Needs a key');
  });

  test('页面按钮、进度、重复确认、统计里不出现具体后端名；进度用 {provider}', () => {
    for (const l of ['zh', 'en']) {
      const tr = translations[l];
      for (const k of ['mode_mineru_title', 'mode_mineru_desc', 'mode_requires_token', 'stats_mineru',
        'content_btn_parse', 'content_progress_submitting', 'content_progress_processing',
        'content_progress_parsing', 'content_confirm_duplicate']) {
        expect(`${l}.${k}: ${tr[k]}`.split(': ')[1]).not.toMatch(/MinerU|Token|token/);
      }
      expect(tr.content_btn_parse).toMatch(/\{provider\}/);
      expect(tr.content_progress_submitting).toMatch(/\{provider\}/);
      expect(tr.content_progress_parsing).toMatch(/\{provider\}/);
      expect(tr.content_progress_processing).not.toMatch(/\{provider\}/);
    }
  });

  test('旧的「MinerU API 配置」区文案已删除（设置页早已不用）', () => {
    for (const l of ['zh', 'en']) {
      expect(Object.keys(translations[l]).filter((k) => /^mineru_(title|desc|token_|visit|hint|about|feature|quota)/.test(k))).toEqual([]);
    }
  });

  test('README 中英都叫 PDF 解析模式', () => {
    expect(read('README_en.md')).not.toMatch(/MinerU mode/);
    expect(read('README.md')).not.toMatch(/MinerU 模式/);
  });


});
