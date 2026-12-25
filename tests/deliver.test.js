/** 保存去处：带图下载打成 ZIP，图片失败保留在线链接，写不进文件夹时不改成下载 */
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const mockFolder = { state: 'none', name: '' };
const mockSave = jest.fn(async (notes) => {
  if (mockFolder.state !== 'ready') throw Object.assign(new Error('locked'), { code: 'folder_locked' });
  return { folder: mockFolder.name, paths: notes.map((n) => n.filename) };
});
jest.mock('@utils/folder-store', () => ({
  __esModule: true, ...jest.requireActual('@utils/folder-store'), folderStatus: async () => mockFolder, saveToFolder: (...a) => mockSave(...a),
}));
const mockDownload = jest.fn(async () => 1);
jest.mock('@utils/chrome-downloads', () => ({ __esModule: true, downloadBlob: (...a) => mockDownload(...a) }));
import { deliverNote, setVault } from '@background/deliver';

const markdown = '# T\n\n![Figure [1]](https://arxiv.org/html/1/x1.png)\n\n![b](https://arxiv.org/html/1/gone.png)\n\n![again](https://arxiv.org/html/1/x1.png)';
const png = new Uint8Array([137, 80, 78, 71]);
const fetchImpl = jest.fn(async (url) => (url.includes('gone')
  ? new Response('<h1>404</h1>', { status: 404, headers: { 'content-type': 'text/html' } })
  : new Response(png, { headers: { 'content-type': 'image/png' } })));
let saveImages;

beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(mockFolder, { state: 'none', name: '' });
  saveImages = undefined;
  globalThis.chrome = { storage: { sync: { get: async () => ({ saveImages }) } } };
});

test('没选文件夹、没开图片：由后台下载原文，不碰图片；取消就报取消，不算已保存', async () => {
  const saved = await deliverNote({ markdown, filename: 'T (2024).md', fetchImpl });
  expect(saved).toMatchObject({ target: 'download', path: 'T (2024).md', downloadId: 1 });
  expect(await mockDownload.mock.calls[0][0].text()).toBe(markdown);
  expect(fetchImpl).not.toHaveBeenCalled();
  mockDownload.mockRejectedValueOnce(Object.assign(new Error('USER_CANCELED'), { code: 'download_canceled' }));
  await expect(deliverNote({ markdown, filename: 'T.md', fetchImpl })).rejects.toMatchObject({ code: 'download_canceled' });
});

test('批量导出时保存窗口一直开着：接着等，存好才算完；单篇仍先报还没存完', async () => {
  const pending = () => Object.assign(new Error('still running'), { code: 'download_pending', downloadId: 7 });
  mockDownload.mockRejectedValueOnce(pending());
  await expect(deliverNote({ markdown, filename: 'T.md' })).rejects.toMatchObject({ code: 'download_pending' });

  let state = 'in_progress';
  const listeners = new Set();
  chrome.downloads = {
    search: async () => [{ id: 7, state }],
    onChanged: { addListener: (f) => listeners.add(f), removeListener: (f) => listeners.delete(f) },
  };
  mockDownload.mockRejectedValueOnce(pending());
  let saved = null;
  const done = deliverNote({ markdown, filename: 'T.md', untilSaved: true }).then((x) => { saved = x; });
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(saved).toBeNull();
  state = 'complete';
  listeners.forEach((f) => f({ id: 7, state: { current: 'complete' } }));
  await done;
  expect(saved).toMatchObject({ path: 'T.md', downloadId: 7 });
});

test('开了图片：ZIP 里正文用论文标题命名，失败的图保留在线链接', async () => {
  saveImages = true;
  const saved = await deliverNote({ markdown, filename: 'What... Now (2024).md', fetchImpl });
  expect(saved).toEqual({ target: 'download', path: 'What... Now (2024).zip', downloadId: 1, images: 1, imagesFailed: 1 });
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'deliver-')), 'a.zip');
  fs.writeFileSync(file, Buffer.from(await mockDownload.mock.calls[0][0].arrayBuffer()));
  expect(execFileSync('unzip', ['-Z1', file]).toString().trim().split('\n')).toEqual(['What... Now (2024).md', 'images/01-x1.png']);
  expect(execFileSync('unzip', ['-p', file, '*.md']).toString()).toBe('# T\n\n![Figure [1]](images/01-x1.png)\n\n![b](https://arxiv.org/html/1/gone.png)\n\n![again](images/01-x1.png)');
});

test('选了文件夹就默认存进去并带图；权限失效时不下载图片，也不改成下载', async () => {
  Object.assign(mockFolder, { state: 'ready', name: 'Notes' });
  const onProgress = jest.fn();
  expect(await deliverNote({ markdown, filename: 'T.md', fetchImpl, onProgress })).toMatchObject({ target: 'folder', path: 'Notes/T.md', images: 1 });
  expect(onProgress).toHaveBeenLastCalledWith({ stage: 'images', done: 2, total: 2 });
  fetchImpl.mockClear();
  mockFolder.state = 'locked';
  await expect(deliverNote({ markdown, filename: 'T.md', fetchImpl })).rejects.toMatchObject({ code: 'folder_locked' });
  expect(fetchImpl).not.toHaveBeenCalled();
  expect(mockDownload).not.toHaveBeenCalled();
});

test('存进知识库也带图', async () => {
  const saveToVault = jest.fn(async () => ({ vaultDirName: 'V', relativePath: 'T.md' }));
  setVault({ saveToVault });
  expect(await deliverNote({ markdown, filename: 'T.md', target: 'mcp', fetchImpl })).toMatchObject({ path: 'V/T.md', images: 1 });
  expect(saveToVault.mock.calls[0][0].images).toEqual([{ filename: '01-x1.png', base64: 'iVBORw==' }]);
});
