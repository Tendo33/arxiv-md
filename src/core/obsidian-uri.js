// 不依赖本地 MCP 守护进程的「存入 Obsidian」：Markdown 先进剪贴板，再用 obsidian://new?clipboard 让 Obsidian 自己建笔记。
// 走剪贴板而不是 content= 参数，是因为整篇论文远超 URL 长度上限。

const INVALID_NAME_CHARS = /[\\/:*?"<>|#^[\]]/g;
// 文件名按 UTF-8 字节截断：多数文件系统上限 255 字节，留出 .md 和 Obsidian 重名时追加「 1」的余量
const MAX_NOTE_BYTES = 180;

/** 一段文件或文件夹名：去掉 Obsidian / Windows 不接受的字符，以及会变成隐藏文件的开头点号和结尾的点、空格 */
function cleanSegment(seg) {
  return String(seg ?? '')
    .replace(INVALID_NAME_CHARS, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .replace(/[.\s]+$/, '');
}

/** 库内相对文件夹：去掉首尾斜杠、空段和 . / .. 段，每段再清理非法字符 */
export function normalizeObsidianFolder(folder) {
  return String(folder ?? '')
    .split(/[\\/]+/)
    .filter((seg) => seg.trim() !== '.' && seg.trim() !== '..')
    .map(cleanSegment)
    .filter(Boolean)
    .join('/');
}

/** 笔记名：去掉 .md 后缀和非法字符，过长时截断 */
export function obsidianNoteName(filename, fallback = 'arxiv-paper') {
  const base = cleanSegment(String(filename ?? '').replace(/\.md$/i, ''));
  const encoder = new TextEncoder();
  let cut = '';
  let bytes = 0;
  for (const ch of base) {
    bytes += encoder.encode(ch).length;
    if (bytes > MAX_NOTE_BYTES) break;
    cut += ch;
  }
  return cleanSegment(cut) || fallback;
}

/**
 * @param {{ vault: string, folder?: string, filename?: string }} target
 * @returns {{ uri: string, path: string } | null} 没填库名时返回 null
 */
export function buildObsidianNewUri({ vault, folder = '', filename = '' }) {
  const name = String(vault ?? '').trim();
  if (!name) return null;
  const dir = normalizeObsidianFolder(folder);
  const path = dir ? `${dir}/${obsidianNoteName(filename)}` : obsidianNoteName(filename);
  return {
    uri: `obsidian://new?vault=${encodeURIComponent(name)}&file=${encodeURIComponent(path)}&clipboard`,
    path,
  };
}
