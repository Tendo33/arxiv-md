// 通用异步超时与延时原语（纯工具，不依赖业务层或浏览器 API）

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * 为 Promise 附加超时控制，结算后自动清理定时器。
 * @template T
 * @param {Promise<T>} promise
 * @param {number} ms
 * @param {() => Error} [makeError]
 * @returns {Promise<T>}
 */
export function withTimeout(promise, ms, makeError = () => new Error(`Operation timed out after ${ms} ms`)) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(makeError()), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}
