// 从 arXiv 页面提取论文元数据（标题、作者、年份、ID 等）

import { extractArxivId } from '@utils/helpers';
import logger from '@utils/logger';
import { parseArxivAtom, yearFromArxivId } from './arxiv-api';

/**
 * 元数据提取器 - 从 arXiv 页面提取论文信息
 */
class MetadataExtractor {
  /**
   * 从 arXiv Abstract 页面提取元数据
   * @param {Document} doc - DOM Document
   * @returns {Object} 论文元数据
   */
  extractFromAbsPage(doc = document) {
    logger.debug('Extracting metadata from abstract page');

    try {
      // 提取标题
      const titleElement = doc.querySelector('h1.title.mathjax');
      const title = titleElement
        ? titleElement.textContent.replace('Title:', '').trim()
        : null;

      // 提取作者
      const authorsElement = doc.querySelector('.authors');
      const authors = authorsElement
        ? Array.from(authorsElement.querySelectorAll('a')).map((a) =>
          a.textContent.trim(),
        )
        : [];

      // 提取摘要
      const abstractElement = doc.querySelector('.abstract.mathjax');
      const abstract = abstractElement
        ? abstractElement.textContent.replace('Abstract:', '').trim()
        : null;

      // 提取 arXiv ID
      const arxivId = this._extractIdFromUrl(window.location.href);

      // 提取日期和版本
      const submissionElement = doc.querySelector('.dateline');
      const { year, version } = this._parseSubmissionDate(
        submissionElement?.textContent,
      );

      // 提取分类
      const subjects = Array.from(
        doc.querySelectorAll('.subjects span.primary-subject, .subjects a'),
      ).map((el) => el.textContent.trim());

      // 构造 PDF URL
      const pdfUrl = arxivId ? `https://arxiv.org/pdf/${arxivId}.pdf` : null;

      const metadata = {
        arxivId,
        title,
        authors,
        abstract,
        year,
        version,
        subjects,
        pdfUrl,
        pageType: 'abstract',
      };

      logger.info('Extracted metadata:', metadata);
      return metadata;
    } catch (error) {
      logger.error('Failed to extract metadata:', error);
      return this._getMinimalMetadata();
    }
  }

  /**
   * 通过 API 获取完整元数据（备用方案）
   * @param {string} arxivId - arXiv ID
   * @returns {Promise<Object>}
   */
  async fetchMetadataFromApi(arxivId, fetchXml = null) {
    logger.info('Fetching metadata from arXiv API:', arxivId);

    try {
      // 内容脚本直接请求 export.arxiv.org 会被 CORS 拦截，默认交给后台（已有该 host 权限）去取
      const xmlText = fetchXml
        ? await fetchXml(arxivId)
        : await fetchArxivApiXmlViaBackground(arxivId);
      return parseArxivAtom(xmlText);
    } catch (error) {
      logger.error('Failed to fetch metadata from API:', error);
      return this._getMinimalMetadata(arxivId);
    }
  }

  /**
   * 从 URL 提取 arXiv ID
   * @private
   */
  _extractIdFromUrl(url) {
    return extractArxivId(url);
  }

  /**
   * 解析提交日期文本
   * @private
   */
  _parseSubmissionDate(dateText) {
    if (!dateText) return { year: null, version: null };

    // 格式: "[Submitted on 12 Dec 2017 (v1), last revised 6 Jun 2018 (this version, v2)]"
    const yearMatch = dateText.match(/\b(\d{4})\b/);
    const versionMatch = dateText.match(/\(v(\d+)\)/);

    return {
      year: yearMatch ? parseInt(yearMatch[1]) : null,
      version: versionMatch ? parseInt(versionMatch[1]) : 1,
    };
  }

  /**
   * 获取最小元数据（兜底）
   * @private
   */
  _getMinimalMetadata(arxivId = null) {
    arxivId = arxivId || this._extractIdFromUrl(window.location.href);

    return {
      arxivId,
      title: `arXiv Paper ${arxivId}`,
      authors: [],
      abstract: null,
      year: yearFromArxivId(arxivId),
      subjects: [],
      pdfUrl: arxivId ? `https://arxiv.org/pdf/${arxivId}.pdf` : null,
      isMinimal: true,
    };
  }
}

/** 通过后台 Service Worker 读取 arXiv API XML */
export function fetchArxivApiXmlViaBackground(arxivId) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type: 'FETCH_ARXIV_API', arxivId }, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (response && response.success) resolve(response.xml);
      else reject(new Error(response?.error || 'arXiv API request failed'));
    });
  });
}

export default new MetadataExtractor();
