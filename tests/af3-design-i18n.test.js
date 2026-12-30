/**
 * AF3 设计验收：不完整通知本地化（_locales）+ 文案
 */
import fs from 'fs';
import path from 'path';
import { translations } from '../src/config/locales';

const LOC = path.join(__dirname, '..', 'src', '_locales');
const load = (lang) => JSON.parse(fs.readFileSync(path.join(LOC, lang, 'messages.json'), 'utf8'));

// storage.js 导入时会实例化单例并读 chrome.storage.sync，先放一个最小 chrome 再 require
global.chrome = { storage: { sync: {} }, i18n: { getUILanguage: () => 'en-US' } };
const { incompleteNotification } = require('../src/core/converter/incomplete-notification');

const args = { expected: 58, actual: 25, filename: 'paper.md' };

describe('AF3 设计验收：_locales', () => {

  test('en 与 zh_CN 的 key 集合一致', () => {
    expect(Object.keys(load('en')).sort()).toEqual(Object.keys(load('zh_CN')).sort());
  });

  // 浏览器 UI 语言与设置语言相反，断言通知用的是设置里的语言
  const withUiLang = (ui, fn) => {
    const prev = global.chrome;
    global.chrome = { i18n: { getUILanguage: () => ui, getMessage: () => 'UI-LOCALE' } };
    try { return fn(); } finally { global.chrome = prev; }
  };
  const zh = { title: '已保存，但可能不完整', message: 'paper.md\n约 58 个标题只转出 25 个，请核对文件。' };
  const en = { title: 'Saved, but maybe not complete', message: 'paper.md\nOnly 25 of about 58 headings came through. Please check the file.' };

  test('设置为 zh（浏览器是 en-US）→ 中文通知', () => {
    expect(withUiLang('en-US', () => incompleteNotification(args, 'zh'))).toEqual(zh);
  });

  test('设置为 en（浏览器是 zh-CN）→ 英文通知', () => {
    expect(withUiLang('zh-CN', () => incompleteNotification(args, 'en'))).toEqual(en);
  });

  test.each([undefined, null, 'auto'])('未设置/自动（%s）→ 按浏览器默认规则', (lang) => {
    expect(withUiLang('zh-CN', () => incompleteNotification(args, lang))).toEqual(zh);
    expect(withUiLang('en-US', () => incompleteNotification(args, lang))).toEqual(en);
  });



  test('所有不完整文案：不带 U+FE0F，不出现「后半部分」/ later sections', () => {
    const texts = [
      ...['en', 'zh'].flatMap((l) => [translations[l].content_progress_incomplete, translations[l].content_result_incomplete,
        translations[l].notify_incomplete_title, translations[l].notify_incomplete_body]),
      fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'converter', 'incomplete-notification.js'), 'utf8'),
    ];
    for (const s of texts) {
      expect(s).not.toMatch(/\uFE0F/);
      expect(s).not.toMatch(/后半部分/);
      expect(s).not.toMatch(/later sections/i);
    }
  });
});
