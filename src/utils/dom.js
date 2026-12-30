// 改 DOM 时不经过 HTML 字符串，避免 innerHTML（AMO UNSAFE_VAR_ASSIGNMENT）。

/** AR-04：复制子节点（与复制 innerHTML 结果相同，但不重新解析 HTML） */
export function copyChildren(src, dst) {
  dst.append(...Array.from(src.childNodes, (n) => n.cloneNode(true)));
  return dst;
}

/** AR-04：只改文本节点 */
export function replaceInTextNodes(root, pattern, replacement) {
  for (const n of Array.from(root.childNodes)) {
    if (n.nodeType === 3) n.nodeValue = n.nodeValue.replace(pattern, replacement);
    else if (n.nodeType === 1) replaceInTextNodes(n, pattern, replacement);
  }
}
