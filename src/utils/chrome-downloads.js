// Chrome 下载进度跟踪、Blob 下载和桌面通知
import { toDownloadUrl } from '@pdf-core/output/save';
import { STORAGE_KEYS } from '@config/constants';
import { downloadFilename, getSharedBlobDownloader } from './blob-download';
import logger from './logger';

// batch8 AB7-01：拿到 downloadId 只代表下载开始了，不代表保存成功（404/403/429/500、DNS 失败、用户取消都会先给 id）。
// 这里等到 chrome.downloads.onChanged 报 complete / interrupted 才 resolve / reject：
// - 监听器在调用 download() 之前就挂上，id 未知时先缓存事件；拿到 id 后再 search() 一次，覆盖「监听前已结束」的竞态；
// - 超时（默认 4 分钟）reject，code = DOWNLOAD_STILL_RUNNING（batch9：下载可能还在继续，不算失败）；定时器都会清掉。
// - 审查阻断项：MV3 service worker 30 秒内没有事件 / 扩展 API 调用会被回收，onChanged 不报进度。
//   等待期间每 20 秒调用一次 downloads.search({id})：扩展 API 调用会重置空闲计时器（keepalive），
//   同时兜底漏掉的 onChanged 事件。超时降到 4 分钟，留在 Chrome 单个事件 5 分钟上限之内。
// - interrupted 时 reject 的 Error 带 code = DOWNLOAD_INTERRUPTED 和 downloadError（Chrome 的 InterruptReason，如 SERVER_FORBIDDEN）。
export const DOWNLOAD_TIMEOUT_MS = 4 * 60 * 1000;
export const DOWNLOAD_KEEPALIVE_MS = 20 * 1000;

// batch9 ①（审查 P3）：4 分钟后 Chrome 里的下载往往还在继续，不能报「下载失败」，也不能取消（会丢掉用户的文件）。
// 改为 reject 一个 DOWNLOAD_STILL_RUNNING，调用方提示「仍在下载」；同时停止 keepalive（不再让 SW 常驻），
// 只留下 onChanged 监听：SW 还活着时如果之后收到 complete，调用 onLateComplete(id) 补发「已保存」。
// SW 被回收后监听随之消失，不会补发，这是有意的取舍（不加权限、不常驻）。
// release-polish AB8-05：onProgress(percent|null) —— 每 progressMs 读一次 bytesReceived/totalBytes；
// totalBytes 未知（0 / -1）时给 null，界面不显示百分比，不再写死 0%。
export const DOWNLOAD_PROGRESS_MS = 1000;
export function downloadFile(url, filename, { timeoutMs = DOWNLOAD_TIMEOUT_MS, keepaliveMs = DOWNLOAD_KEEPALIVE_MS, onLateComplete = null, onLateFailure = null, onProgress = null, progressMs = DOWNLOAD_PROGRESS_MS } = {}) {
  const downloads = chrome.downloads;
  return new Promise((resolve, reject) => {
    let id = null;
    let done = false;
    let timer = null;
    let keepalive = null;
    let progressTimer = null;
    let lastPercent = null;
    const early = [];

    let lingering = false;
    const stopTimers = () => {
      if (timer) clearTimeout(timer);
      if (keepalive) clearInterval(keepalive);
      if (progressTimer) clearInterval(progressTimer);
      timer = null;
      keepalive = null;
      progressTimer = null;
    };
    const finish = (fn, value) => {
      if (done) return;
      done = true;
      stopTimers();
      downloads.onChanged.removeListener(onChanged);
      fn(value);
    };
    const interrupted = (reason) => {
      const error = new Error(`Download interrupted: ${reason || 'UNKNOWN'}`);
      error.code = 'DOWNLOAD_INTERRUPTED';
      error.downloadError = reason || 'UNKNOWN';
      error.downloadId = id;
      return error;
    };
    const settle = (item) => {
      const state = item?.state && typeof item.state === 'object' ? item.state.current : item?.state;
      const err = item?.error && typeof item.error === 'object' ? item.error.current : item?.error;
      if (state === 'complete') finish(resolve, id);
      else if (state === 'interrupted') finish(reject, interrupted(err));
    };
    function onChanged(delta) {
      if (lingering) {
        if (delta.id !== id) return;
        const state = delta.state && typeof delta.state === 'object' ? delta.state.current : delta.state;
        if (state !== 'complete' && state !== 'interrupted') return;
        lingering = false;
        downloads.onChanged.removeListener(onChanged);
        if (state === 'complete' && onLateComplete) {
          try { onLateComplete(id); } catch { /* 补发通知失败不影响任何东西 */ }
        }
        if (state === 'interrupted' && onLateFailure) {
          const err = delta.error && typeof delta.error === 'object' ? delta.error.current : delta.error;
          try { onLateFailure(interrupted(err)); } catch { /* 同上 */ }
        }
        return;
      }
      if (done) return;
      if (id === null) { early.push(delta); return; }
      if (delta.id === id) settle(delta);
    }

    downloads.onChanged.addListener(onChanged);
    timer = setTimeout(() => {
      if (done) return;
      const error = new Error(`Download still running after ${timeoutMs} ms`);
      error.code = 'DOWNLOAD_STILL_RUNNING';
      error.downloadId = id;
      done = true;
      stopTimers();
      if (id !== null && (onLateComplete || onLateFailure)) lingering = true;
      else downloads.onChanged.removeListener(onChanged);
      reject(error);
    }, timeoutMs);

    try {
      downloads.download({ url, filename: downloadFilename(filename), saveAs: false }, (downloadId) => {
        if (chrome.runtime.lastError || downloadId === undefined) {
          finish(reject, chrome.runtime.lastError || new Error('Download failed to start'));
          return;
        }
        id = downloadId;
        early.splice(0).filter((d) => d.id === id).forEach(settle);
        if (done) return;
        const poll = () => Promise.resolve(downloads.search({ id })).then((items) => {
          if (done) return;
          if (Array.isArray(items) && items.length === 0) {
            const error = new Error('Download removed from the download list');
            error.code = 'DOWNLOAD_REMOVED';
            error.downloadId = id;
            finish(reject, error);
            return;
          }
          if (items && items[0]) {
            reportProgress(items[0]);
            settle(items[0]);
          }
        }, () => { /* search 失败就继续等 onChanged / 超时 */ });
        const reportProgress = (item) => {
          if (!onProgress || done || item.state !== 'in_progress') return;
          const total = Number(item.totalBytes);
          const got = Number(item.bytesReceived);
          const percent = total > 0 && got >= 0 ? Math.min(99, Math.floor((got / total) * 100)) : null;
          if (percent === lastPercent) return;
          lastPercent = percent;
          try { onProgress(percent); } catch { /* 进度失败不影响下载 */ }
        };
        poll();
        if (!done) keepalive = setInterval(poll, keepaliveMs);
        if (!done && onProgress) progressTimer = setInterval(poll, progressMs);
      });
    } catch (error) {
      finish(reject, error);
    }
  });
}

/**
 * batch8 AB7-01：下载失败归类，用于选 zh/en 文案；原始原因只进日志。
 * @returns {'network'|'notfound'|'forbidden'|'server'|'canceled'|'file'|'pending'|'removed'|'other'}
 */
export function downloadFailureKind(error) {
  if (error?.code === 'DOWNLOAD_STILL_RUNNING') return 'pending';
  if (error?.code === 'DOWNLOAD_REMOVED') return 'removed';
  const reason = error?.code === 'DOWNLOAD_INTERRUPTED' ? String(error.downloadError || '') : '';
  if (/^NETWORK_/.test(reason) || reason === 'SERVER_CONTENT_LENGTH_MISMATCH') return 'network';
  if (reason === 'SERVER_BAD_CONTENT') return 'notfound';
  if (reason === 'SERVER_FORBIDDEN' || reason === 'SERVER_UNAUTHORIZED') return 'forbidden';
  if (/^SERVER_/.test(reason)) return 'server';
  if (reason === 'USER_CANCELED' || reason === 'USER_SHUTDOWN') return 'canceled';
  if (/^FILE_/.test(reason)) return 'file';
  return 'other';
}

export function downloadBlob(blob, filename) {
  if (!filename || typeof filename !== 'string' || filename.trim() === '') {
    filename = `arxiv_document_${Date.now()}.md`;
  }

  let cleanFilename =
    filename
      .replace(/[<>:"/\\|?*[\]]/g, '_')
      .replace(/\s+/g, ' ')
      .replace(/^\.+/, '')
      .trim() || `arxiv_${Date.now()}.md`;

  if (!cleanFilename.includes('.')) {
    cleanFilename += '.md';
  }

  const dotIdx = cleanFilename.lastIndexOf('.');
  const ext = dotIdx > 0 ? cleanFilename.slice(dotIdx) : '.md';
  const rawStem = dotIdx > 0 ? cleanFilename.slice(0, dotIdx) : cleanFilename;
  const asciiStem = rawStem
    .replace(/[^ -~]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '') || `arxiv_${Date.now()}`;
  const asciiSafeFilename = `${asciiStem}${ext}`;

  const viaApi = () => toDownloadUrl(blob).then(({ url, revoke, kind }) => new Promise((resolve, reject) => {
    const scheduleRevoke = () => {
      if (kind === 'blob') {
        const t = setTimeout(revoke, 60000);
        if (t && typeof t.unref === 'function') t.unref();
      }
    };
    chrome.downloads.download(
      {
        url,
        filename: downloadFilename(cleanFilename),
        saveAs: false,
        conflictAction: 'uniquify',
      },
      (downloadId) => {
        if (!chrome.runtime.lastError && downloadId != null) {
          scheduleRevoke();
          resolve(downloadId);
          return;
        }
        chrome.downloads.download(
          {
            url,
            filename: asciiSafeFilename,
            saveAs: false,
            conflictAction: 'uniquify',
          },
          (retryId) => {
            scheduleRevoke();
            if (chrome.runtime.lastError || retryId == null) {
              reject(new Error(chrome.runtime.lastError?.message || 'Blob download failed'));
            } else {
              resolve(retryId);
            }
          },
        );
      },
    );
  }));

  const bd = getSharedBlobDownloader(logger);
  if (bd.canUseOffscreen()) {
    return bd.downloadBlob(blob, cleanFilename, viaApi);
  }
  return viaApi();
}

export async function showNotification(title, message, type = 'basic') {
  const showNotifications = await chrome.storage.sync.get(STORAGE_KEYS.SHOW_NOTIFICATIONS);

  if (showNotifications[STORAGE_KEYS.SHOW_NOTIFICATIONS] === false) {
    return;
  }

  chrome.notifications.create({
    type: type,
    iconUrl: 'assets/icon-128.png',
    title: title,
    message: message,
  });
}
