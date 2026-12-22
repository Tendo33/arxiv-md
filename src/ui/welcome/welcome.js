// 首次使用引导：安装后打开一次，也能从设置的「关于」里再打开
import storage from '@utils/storage';
import { translations } from '@config/locales';
import { applyThemePreference } from '@core/export-options';
import { renderWelcome } from '@utils/welcome';

async function main() {
  const [{ themePreference }, commands, lang] = await Promise.all([
    chrome.storage.sync.get({ themePreference: 'auto' }),
    chrome.commands?.getAll().catch(() => []) ?? [],
    storage.getLanguage(),
  ]);
  applyThemePreference(themePreference);
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  await renderWelcome({
    root: document.getElementById('guide'),
    lang,
    name: 'arXiv to Markdown',
    icon: 'assets/icon-128.png',
    example: { url: 'https://arxiv.org/abs/1706.03762', desc: translations[lang].guide_example },
    shortcut: commands.find((c) => c.name === 'convert-current-paper')?.shortcut || '',
    folderExample: 'Papers/arXiv',
    load: () => chrome.storage.sync.get(['saveImages', 'obsidianVault', 'obsidianFolder']),
    save: (patch) => chrome.storage.sync.set(patch),
  });
}

main();
