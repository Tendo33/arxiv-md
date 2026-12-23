/**
 * Puts the result of a PDF parsing service into the notes folder, shared by arxiv-md and journal-md.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
import { folderStatus, saveToFolder } from './folder-store.js';
import { unzip } from './unzip.js';

/** The note inside a MinerU ZIP: full.md plus the images it uses */
export async function readMineruZip(bytes) {
  const files = await unzip(bytes, (name) => /(^|\/)(full\.md|images\/[^/]+)$/.test(name));
  const body = [...files].find(([name]) => name.endsWith('full.md'));
  if (!body) throw new Error('ZIP has no full.md');
  const root = body[0].slice(0, -'full.md'.length);
  const markdown = new TextDecoder().decode(body[1]);
  const images = [...files]
    .filter(([name]) => name !== body[0])
    .map(([name, data]) => ({ name: name.slice(root.length), data }))
    .filter(({ name }) => markdown.includes(name));
  return { markdown, images };
}

/**
 * @param {string} base file name without extension
 * @param {() => Promise<{ markdown: string, images: { name: string, data: Uint8Array }[] }>} read only called when a folder is set
 * @param {{ warn?: (...args: any[]) => void }} [log] logger object (kept bound so prototype methods never lose `this`)
 * @returns {Promise<{ id: null, filename: string } | null>} null: download it instead. Parsing took quota and time,
 *   so a folder that cannot be written to must not lose the result; the task row says where the file went.
 */
export async function savePdfToFolder(base, read, log) {
  const { state } = await folderStatus().catch(() => ({ state: 'none' }));
  if (state === 'none') return null;
  try {
    const { markdown, images } = await read();
    const { folder, paths } = await saveToFolder([{
      filename: `${base}.md`, content: markdown, imageDir: images[0]?.name.split('/')[0] || 'images',
      images: images.map(({ name, data }) => ({ filename: name.split('/').pop(), data })),
    }]);
    return { id: null, filename: `${folder}/${paths[0]}` };
  } catch (error) {
    if (log && typeof log.warn === 'function') {
      log.warn('Could not save the parsed PDF to the notes folder, downloading it instead:', error);
    }
    return null;
  }
}
