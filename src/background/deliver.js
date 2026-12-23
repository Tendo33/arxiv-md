/**
 * 转换好的 Markdown 送到用户选的地方：笔记文件夹、本地 MCP 知识库，或下载。
 * 选了笔记文件夹时它是默认去处；写不进去就报错，不会悄悄改成下载。
 */
import { createZip } from '@pdf-core/output/zip';
import { folderStatus, safeSegment, saveToFolder } from '@utils/folder-store';
import { wantsImages } from '@utils/save-panel';
import { downloadBlob } from '@utils/chrome-downloads';
import { localizeImages, IMAGE_DIR } from '@core/paper-images';

let vault = null;
/** 由后台入口注入 MCP 连接，避免循环引用 */
export function setVault(bridge) { vault = bridge; }

export async function defaultTarget() {
  const { state } = await folderStatus().catch(() => ({ state: 'none' }));
  return state === 'none' ? 'download' : 'folder';
}

function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** 标签页里点 <a download>；标签页已关时改由后台下载 */
async function downloadMarkdown(content, filename, tabId) {
  if (tabId != null) {
    const response = await chrome.tabs.sendMessage(tabId, { type: 'DOWNLOAD_FILE', data: { content, filename, mimeType: 'text/markdown;charset=utf-8' } }).catch(() => null);
    if (response?.success) return undefined;
  }
  return downloadBlob(new Blob([content], { type: 'text/markdown;charset=utf-8' }), filename);
}

/**
 * @param {{ markdown: string, filename: string, target?: string, tabId?: number|null, onProgress?: Function, fetchImpl?: typeof fetch }} note
 * @returns {Promise<{ target: string, path: string, downloadId?: number, images: number, imagesFailed: number }>} path：给用户看的位置
 */
export async function deliverNote({ markdown, filename, target, tabId = null, onProgress = () => {}, fetchImpl }) {
  const to = target || await defaultTarget();
  if (to === 'folder' && (await folderStatus()).state !== 'ready') await saveToFolder([]); // 先报权限问题，不白下载图片
  const { saveImages } = await chrome.storage.sync.get('saveImages');
  const local = wantsImages(saveImages, { kind: to })
    ? await localizeImages(markdown, { fetchImpl, onProgress: (done, total) => onProgress({ stage: 'images', done, total }) })
    : { markdown, images: [], failed: 0 };
  const counts = { images: local.images.length, imagesFailed: local.failed };

  if (to === 'folder') {
    const { folder, paths } = await saveToFolder([{ filename, content: local.markdown, images: local.images, imageDir: IMAGE_DIR }]);
    return { target: to, path: `${folder}/${paths[0]}`, ...counts };
  }
  if (to === 'mcp') {
    const saved = await vault.saveToVault({
      filename, content: local.markdown, imageDir: IMAGE_DIR, overwrite: false,
      images: local.images.map((image) => ({ filename: image.filename, base64: toBase64(image.data) })),
    });
    return { target: to, path: [saved.vaultDirName, saved.relativePath].filter(Boolean).join('/'), ...counts };
  }
  if (!local.images.length) {
    const downloadId = await downloadMarkdown(local.markdown, filename, tabId);
    return { target: to, path: filename, downloadId, ...counts };
  }
  const stem = safeSegment(filename.replace(/\.md$/i, ''), 'paper');
  const zip = createZip([
    { name: `${stem}.md`, data: local.markdown },
    ...local.images.map((image) => ({ name: `${IMAGE_DIR}/${image.filename}`, data: image.data })),
  ]);
  const downloadId = await downloadBlob(new Blob([zip], { type: 'application/zip' }), `${stem}.zip`);
  return { target: to, path: `${stem}.zip`, downloadId, ...counts };
}
