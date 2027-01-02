/** 正文里指向「直接画在网页上的图」的链接：存图片和预览页都靠它认 */
export const DRAWING_LINK = /\[(Diagram[^\]]*)\]\((https:\/\/(?:arxiv\.org|ar5iv\.labs\.arxiv\.org)\/html\/[^)\s#]+)#([^)\s]+)\)/g;

export const PAPER_PAGE = /^https:\/\/(?:arxiv\.org|ar5iv\.labs\.arxiv\.org)\/html\/[^\s#?]+$/;

/** 一条公式里画了几张图，几处链接指的是同一个 id：第几处就是第几张；张数对不上时都放在第一处 */
export function drawingsAt(drawings, nth, links) {
  if (links < 2) return drawings;
  if (drawings.length === links) return [drawings[nth]];
  return nth ? [] : drawings;
}
