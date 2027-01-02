import { restoreUnknownTemplate } from './unknown-template.js';
import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';
import logger from '../../utils/logger.js';
import {
  preprocessAuthorsAndMetadata,
  preprocessMathElements,
  preprocessLists,
  preprocessAr5ivElements,
  preprocessTables,
  removeMathMLArtifacts,
  restoreMathPlaceholders,
  postProcessMarkdown,
} from './ar5iv-preprocess.js';
import { addAr5ivTurndownRules } from './ar5iv-turndown-rules.js';
import {
  appendFootnotes,
  convertImageObjects,
  dropNameIcons,
  finalizeReferences,
  fixEmptyMailto,
  preprocessNotes,
  preprocessReferences,
} from './ar5iv-references.js';
import { gatherFrontNotes } from './front-notes.js';
import { labelImages } from './figure-labels.js';
import { arrangePanels } from './figure-panels.js';
import { replaceDrawings } from './paper-drawings.js';
import { joinAroundNotes } from './plain-tex.js';

/**
 * 把已经解析好的 ar5iv 文档转成 Markdown。
 * 内容脚本和夹具测试走同一条预处理与 Turndown 规则。
 */
export function convertAr5ivDocument(doc, options = {}) {
  restoreUnknownTemplate(doc, options.assetPageUrl); // 在删掉认不出的命令名之前
  preprocessAuthorsAndMetadata(doc);
  gatherFrontNotes(doc);
  replaceDrawings(doc, options.assetPageUrl);
  const { doc: cleanedDoc, mathMap } = preprocessMathElements(doc);
  preprocessReferences(cleanedDoc); // 在脚注之前：脚注正文里的引用也要换成占位符
  joinAroundNotes(cleanedDoc);
  const footnotes = preprocessNotes(cleanedDoc);
  fixEmptyMailto(cleanedDoc);
  convertImageObjects(cleanedDoc);
  dropNameIcons(cleanedDoc);
  labelImages(cleanedDoc);
  arrangePanels(cleanedDoc); // 在写好图号之后：要靠图外面的图注认图号
  preprocessLists(cleanedDoc);
  preprocessAr5ivElements(cleanedDoc, options);
  preprocessTables(cleanedDoc, mathMap);
  removeMathMLArtifacts(cleanedDoc);

  // Turndown 转换
  const turndownService = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    bulletListMarker: '-',
    emDelimiter: '*',
    strongDelimiter: '**',
  });

  // 启用 GFM 插件（表格、删除线等）
  turndownService.use(gfm);

  addAr5ivTurndownRules(turndownService, { ...options, mathMap });

  // 执行 Turndown 转换
  let markdown = turndownService.turndown(cleanedDoc.body);

  // 后处理
  markdown = appendFootnotes(markdown, footnotes);
  // 公式这时还是占位符，剩下的 $ 都是金额：不转义会被 Obsidian 当成公式开头。代码和 HTML 表格里保持原样
  markdown = markdown.replace(/(```[\s\S]*?```|~~~~[\s\S]*?~~~~|`[^`\n]+`|<table[\s\S]*?<\/table>)|\$/g, (_, literal) => literal || '\\$');
  markdown = restoreMathPlaceholders(markdown, mathMap);
  markdown = postProcessMarkdown(markdown);
  markdown = finalizeReferences(markdown);
  markdown = markdown.replace(/(```[\s\S]*?```)|\n{3,}/g, (_, code) => code || '\n\n'); // 代码块里的空行保留

  logger.debug(
    `Markdown conversion complete: ${markdown.length} bytes, ${mathMap.size} formulas`,
  );
  return markdown;
}
