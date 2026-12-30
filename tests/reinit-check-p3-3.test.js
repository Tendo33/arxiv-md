/**
 * P3-3：「重新初始化」先只读核对 DNR 规则 4001：已装 → 提示就绪、不重载；有 pending/processing 任务 → 不重载；
 * 规则读不到（挂起超过 1.5 s / 报错 / 没有）→ 才 runtime.reload。设置页不写规则。
 */
import { REINIT_CHECK_TIMEOUT_MS, UI_PADDLE_RULE_ID, reinit } from '../src/ui/settings/pdf-actions';
import { PADDLE_ORIGIN_RULE_ID } from '../src/background/paddle-origin-rule';
import { translations } from '../src/config/locales';

async function run({ rules = [], tasks = [], dnr = { getDynamicRules: jest.fn(async () => rules), updateDynamicRules: jest.fn() }, lang = 'zh' } = {}) {
  const runtime = { reload: jest.fn() };
  const { ok, text } = await reinit(translations[lang], { runtime, local: { get: async () => ({ mineruTasks: tasks }) }, dnr });
  return { reloads: runtime.reload.mock.calls.length, ok, text, dnr };
}
const { zh } = translations;
const RELOADED = { reloads: 1, ok: true, text: '' };
const READY = { reloads: 0, ok: true, text: zh.pdf_reinit_ready };
const busy = (text) => ({ reloads: 0, ok: false, text });

test('规则 id 与 background 一致', () => {
  expect(UI_PADDLE_RULE_ID).toBe(PADDLE_ORIGIN_RULE_ID);
});
test('规则已装 → 说已就绪，不重载，不写规则', async () => {
  const got = await run({ rules: [{ id: 4001 }] });
  expect(got).toMatchObject(READY);
  expect(got.dnr.updateDynamicRules).not.toHaveBeenCalled();
});
test.each([
  ['有任务在跑', [{ status: 'processing' }, { status: 'pending' }, { status: 'completed' }], 'zh', zh.pdf_reinit_busy.replace('{n}', 2)],
  ['一个等重载、一个普通的：只算普通的', [{ status: 'pending', dnrReinitWaitSince: 1 }, { status: 'pending' }], 'zh', zh.pdf_reinit_busy_one],
  ['正在跑的，带不带等待标记都算忙', [{ status: 'processing', dnrReinitWaitSince: 1 }], 'zh', zh.pdf_reinit_busy_one],
  ['英文单数', [{ status: 'pending' }], 'en', '1 PDF task is still running. Reinitialize after it finishes.'],
  ['英文复数', [{ status: 'pending' }, { status: 'processing' }], 'en', '2 PDF tasks are still running. Reinitialize after they finish.'],
])('%s → 不重载，说明还有几个', async (_name, tasks, lang, text) => {
  expect(await run({ tasks, lang })).toMatchObject(busy(text));
});
test('规则没有，或只有别的规则 → 重载', async () => {
  expect(await run()).toMatchObject(RELOADED);
  expect(await run({ rules: [{ id: 9999 }, { id: 4002 }] })).toMatchObject(RELOADED);
});
test('只剩等重载的任务 → 不算忙；标记是 0 也算在等', async () => {
  expect(await run({ tasks: [{ status: 'pending', dnrReinitWaitSince: 1 }] })).toMatchObject(RELOADED);
  expect(await run({ rules: [{ id: 4001 }], tasks: [{ status: 'pending', dnrReinitWaitSince: 0 }] })).toMatchObject(READY);
});
test('读规则一直没有回应 → 到时限后重载', async () => {
  jest.useFakeTimers();
  const got = run({ dnr: { getDynamicRules: () => new Promise(() => {}) } });
  await jest.advanceTimersByTimeAsync(REINIT_CHECK_TIMEOUT_MS + 1);
  jest.useRealTimers();
  expect(await got).toMatchObject(RELOADED);
});
