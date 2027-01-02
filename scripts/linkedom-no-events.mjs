/**
 * 打包时顶替 linkedom 的 event-target.js。原版给每个节点和每个属性都建一份监听表，
 * 一篇长论文有几十万个，光建和回收就占转换时间的四成；转换从不用事件。
 * 只在打包时换：webpack.config.js 和 to-md-mcp/scripts/build-cores.js。
 */
export class EventTarget {
  _getParent() { return null; }

  addEventListener() {}

  removeEventListener() {}

  dispatchEvent() { return true; }
}
