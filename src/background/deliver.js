/**
 * 转换好的 Markdown 送到用户选的地方：笔记文件夹、本地 MCP 知识库，或下载。
 * 选了笔记文件夹时它是默认去处；写不进去就报错，不会悄悄改成下载。
 */
import { createZip } from '@pdf-core/output/zip';
import { folderStatus, safeSegment, saveToFolder } from '@utils/folder-store';
import { wantsImages } from '@utils/save-panel';
import { savedName, waitForDownload } from '@utils/blob-download';
import { downloadBlob } from '@utils/chrome-downloads';
import { localizeImages, IMAGE_DIR } from '@core/paper-images';
import { paperFetch } from '@core/paper-cache';

let vault = null;
/** 由后台入口注入 MCP 连接，避免循环引用 */
export function setVault(bridge) { vault = bridge; }

export async function defaultTarget() {
  const { state } = await folderStatus().catch(() => ({ state: 'none' }));
  return state === 'none' ? 'download' : 'folder';
}

/** 正文之后还要下图片：要多久这时还不知道 */
export async function imagesNext(target) {
  const { saveImages } = await chrome.storage.sync.get('saveImages');
  return wantsImages(saveImages, { kind: target || await defaultTarget() });
}

function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** 保存窗口一直开着时 downloadBlob 会先报 download_pending；untilSaved 为 true 就接着等到存好或取消 */
async function save(blob, filename, { untilSaved, onProgress }) {
  let saving = downloadBlob(blob, filename, { onWaiting: () => onProgress({ stage: 'saving' }) });
  for (;;) {
    try {
      return await saving;
    } catch (error) {
      if (!untilSaved || error.code !== 'download_pending') throw error;
      saving = waitForDownload(error.downloadId);
    }
  }
}

/**
 * @param {{ markdown: string, filename: string, target?: string, untilSaved?: boolean, onProgress?: Function, fetchImpl?: typeof fetch, control?: { signal?: AbortSignal, commit: () => void } }} note control：见 export-jobs.js 的 run()
 * @returns {Promise<{ target: string, path: string, downloadId?: number, images: number, imagesFailed: number }>} path：给用户看的位置
 */
export async function deliverNote({ markdown, filename, target, untilSaved = false, onProgress = () => {}, fetchImpl, control = { commit() {} } }) {
  const to = target || await defaultTarget();
  if (to === 'folder' && (await folderStatus()).state !== 'ready') await saveToFolder([]); // 先报权限问题，不白下载图片
  const { saveImages } = await chrome.storage.sync.get('saveImages');
  const local = wantsImages(saveImages, { kind: to })
    ? await localizeImages(markdown, { fetchImpl, fetchPaper: paperFetch, signal: control.signal, onProgress: (done, total) => onProgress({ stage: 'images', done, total }) })
    : { markdown, images: [], failed: 0 };
  control.commit(); // 取消过就到此为止；从这里起开始写，不能再取消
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
    const downloadId = await save(new Blob([local.markdown], { type: 'text/markdown;charset=utf-8' }), filename, { untilSaved, onProgress });
    return { target: to, path: await savedName(downloadId, filename), downloadId, ...counts };
  }
  const stem = safeSegment(filename.replace(/\.md$/i, ''), 'paper');
  const zip = createZip([
    { name: `${stem}.md`, data: local.markdown },
    ...local.images.map((image) => ({ name: `${IMAGE_DIR}/${image.filename}`, data: image.data })),
  ]);
  const downloadId = await save(new Blob([zip], { type: 'application/zip' }), `${stem}.zip`, { untilSaved, onProgress });
  return { target: to, path: await savedName(downloadId, `${stem}.zip`), downloadId, ...counts };
}
