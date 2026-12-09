/**
 * Safe local filesystem writer for saving exported arXiv Markdown files directly to disk.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { estimateMarkdownStats, sanitizeFilenameSegment } from '../src/core/export-options.js';

function safeMarkdownName(filename) {
  const base = path.basename(String(filename || 'arxiv-paper.md'));
  const stem = base.replace(/\.md$/i, '');
  const clean = sanitizeFilenameSegment(stem, 120) || 'arxiv-paper';
  return `${clean}.md`;
}

async function resolveUniquePath(dir, filename, overwrite) {
  const initial = path.join(dir, filename);
  if (overwrite) return initial;

  const ext = path.extname(filename);
  const stem = filename.slice(0, filename.length - ext.length);
  for (let i = 0; i < 100; i++) {
    const candidate = i === 0 ? initial : path.join(dir, `${stem}_${i}${ext}`);
    try {
      await fs.access(candidate);
    } catch {
      return candidate;
    }
  }
  return path.join(dir, `${stem}_${Date.now()}${ext}`);
}

/**
 * Save Markdown content safely inside outputDir.
 * @param {{
 *   outputDir: string,
 *   filename: string,
 *   content: string,
 *   overwrite?: boolean
 * }} params
 * @returns {Promise<{ markdownPath: string }>}
 */
export async function saveMarkdownToDisk({
  outputDir,
  filename,
  content,
  overwrite = true,
}) {
  if (!outputDir || typeof outputDir !== 'string') {
    throw new Error('output_dir is required');
  }
  const absDir = path.resolve(outputDir);
  await fs.mkdir(absDir, { recursive: true });

  const safeMdName = safeMarkdownName(filename);
  const markdownPath = await resolveUniquePath(absDir, safeMdName, overwrite);

  // Double-check resolved path remains strictly inside absDir
  if (!markdownPath.startsWith(absDir + path.sep) && markdownPath !== absDir) {
    throw new Error('Refusing to write outside output_dir');
  }

  const text = String(content ?? '');
  await fs.writeFile(markdownPath, text, 'utf8');
  const stats = estimateMarkdownStats(text);
  return {
    markdownPath,
    bytes: Buffer.byteLength(text, 'utf8'),
    estimatedTokens: stats.estimatedTokens,
    readingMinutes: stats.readingMinutes,
  };
}
