// 后台消息的防御性校验；通用的扩展页面与主机前缀校验委托给共享模块 @utils/sender-guards。
import {
  extensionPagePrefixes,
  isExtensionPageSender as isSharedExtensionPageSender,
  isTrustedHostSender,
} from '@utils/sender-guards';

export { extensionPagePrefixes };

const ARXIV_ID = /^(?:\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})(?:v\d+)?$/i;

export function isValidArxivId(id) {
  return typeof id === 'string' && ARXIV_ID.test(id);
}

/**
 * 只接受本扩展自己的消息：本扩展页面放行，其余必须是 https://arxiv.org。
 */
export function isTrustedArxivSender(sender, runtimeId, baseUrl) {
  return isTrustedHostSender(sender, runtimeId, (hostname) => hostname === 'arxiv.org', baseUrl);
}

/**
 * 快捷键：向当前标签页发 TRIGGER_CONVERSION。非 arXiv 页没有 content script，
 * sendMessage 会报 "Could not establish connection"，这里吞掉，不留未处理的 rejection。
 */
export function triggerConversionInActiveTab(tabsApi, runtime, log = () => {}, hooks = {}) {
  tabsApi.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs && tabs[0];
    if (!tab || tab.id == null) return;
    // 徽标钩子只是反馈：任何异常都吞掉，不能阻断 sendMessage（A2-01）
    const safeHook = (name) => {
      try {
        if (hooks[name]) hooks[name](tab.id);
      } catch (err) {
        log(`徽标更新失败：${err && err.message}`);
      }
    };
    const undelivered = () => safeHook('onUndelivered');
    safeHook('onSent');
    const onDone = () => {
      const err = runtime && runtime.lastError;
      if (err) {
        log(`快捷键转换未发送：${err.message || err}`);
        undelivered();
      }
    };
    try {
      const result = tabsApi.sendMessage(tab.id, { type: 'TRIGGER_CONVERSION' }, onDone);
      if (result && typeof result.catch === 'function') {
        result.catch((err) => {
          log(`快捷键转换未发送：${err && err.message}`);
          undelivered();
        });
      }
    } catch (err) {
      log(`快捷键转换未发送：${err && err.message}`);
      undelivered();
    }
  });
}

/**
 * 审查 P1-1：只认扩展自己的弹窗上下文；带 sender.tab 的消息拒绝。
 */
export function isExtensionPageSender(sender, runtimeId, baseUrl) {
  return isSharedExtensionPageSender(sender, runtimeId, baseUrl, { allowTab: false });
}
