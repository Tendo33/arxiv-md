// 首次使用引导：安装后打开一次，也能从设置的「关于」里再打开
import storage from '@utils/storage';
import { translations } from '@config/locales';
import { applyThemePreference } from '@core/export-options';
import { renderWelcome } from '@utils/welcome';

// 引导页上「粘贴出来是什么样」：示例页真实导出的几行，只删不改
const SAMPLE = {
  preset: 'core',
  note: String.raw`# Attention Is All You Need

……
### 3.2.1 Scaled Dot-Product Attention
……
$$
\mathrm{Attention}(Q,K,V)=\mathrm{softmax}(\frac{QK^{T}}{\sqrt{d_{k}}})V\tag{1}
$$
……
### 6.1 Machine Translation
……
| Model | BLEU / EN-DE | BLEU / EN-FR |
| --- | --- | --- |
| Transformer (big) | **28.4** | **41.8** |
……`,
  left: ['Acknowledgements', 'References'],
};

async function main() {
  const [{ themePreference }, commands, lang] = await Promise.all([
    chrome.storage.sync.get({ themePreference: 'auto' }),
    chrome.commands?.getAll().catch(() => []) ?? [],
    storage.getLanguage(),
  ]);
  applyThemePreference(themePreference);
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  await renderWelcome({
    lang,
    name: 'arXiv to Markdown',
    icon: 'assets/icon-128.png',
    example: { url: 'https://arxiv.org/abs/1706.03762', desc: translations[lang].guide_example, sample: SAMPLE },
    shortcut: commands.find((c) => c.name === 'convert-current-paper')?.shortcut || '',
    folderExample: 'Papers/arXiv',
    load: () => chrome.storage.sync.get(['saveImages', 'obsidianVault', 'obsidianFolder']),
    save: (patch) => chrome.storage.sync.set(patch),
  });
}

main();
