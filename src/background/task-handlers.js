// PDF / MinerU 后台任务消息处理器（增删查、重试、清空）
import { TASK_STATUS } from '@config/constants';

export function createTaskHandlers({
  taskManager,
  storage,
  providerRegistry,
  deletedTaskGuard,
  abortParseTask,
  startParseTask,
  logger,
}) {
  async function resolvePdfProvider(requested) {
    if (requested && providerRegistry.has(requested)) return requested;
    // R4-13：已选 → 用它；老用户有 MinerU token → mineru；否则 paddleocr
    return storage.getPdfProvider((id) => providerRegistry.has(id));
  }

  async function startPdfTask(paperInfo, sendResponse, skipDuplicateCheck, requestedProvider) {
    try {
      const provider = await resolvePdfProvider(requestedProvider);
      if (!skipDuplicateCheck) {
        const existingTask = await taskManager.findTaskByArxivId(paperInfo.arxivId, provider);
        if (existingTask) {
          sendResponse({
            success: false,
            duplicate: true,
            existingTask: {
              id: existingTask.id,
              status: existingTask.status,
              arxivId: existingTask.paperInfo.arxivId,
              title: existingTask.paperInfo.title,
              provider: existingTask.provider,
            },
          });
          return;
        }
      }

      const task = await taskManager.addTask(paperInfo, 'mineru', provider);
      sendResponse({ success: true, taskId: task.id, provider });

      // 立即异步处理任务（不阻塞响应）
      Promise.resolve().then(() => {
        startParseTask(task.id);
      });
    } catch (error) {
      logger.error('Failed to start PDF task:', error);
      sendResponse({ success: false, error: error.message });
    }
  }

  async function startMinerUTask(paperInfo, sendResponse) {
    logger.info('Starting MinerU background task:', paperInfo.arxivId);
    return startPdfTask(paperInfo, sendResponse, false, null);
  }

  async function startMinerUTaskForce(paperInfo, sendResponse) {
    logger.info('Force starting MinerU background task:', paperInfo.arxivId);
    return startPdfTask(paperInfo, sendResponse, true, null);
  }

  async function getTasks(sendResponse) {
    try {
      const tasks = await taskManager.getTasks();
      const stats = await taskManager.getStatistics();
      sendResponse({ success: true, tasks, stats });
    } catch (error) {
      logger.error('Failed to get tasks:', error);
      sendResponse({ success: false, error: error.message });
    }
  }

  async function deleteTask(taskId, sendResponse) {
    try {
      // 先落盘删除标记，再删任务记录，避免 service worker 在两步之间重启后继续下载
      await deletedTaskGuard.mark(taskId);
      abortParseTask(taskId); // 审查 P2-3：进行中的发送立即中止

      const success = await taskManager.deleteTask(taskId);
      sendResponse({ success });
    } catch (error) {
      logger.error('Failed to delete task:', error);
      sendResponse({ success: false, error: error.message });
    }
  }

  async function retryTask(taskId, sendResponse) {
    try {
      const task = await taskManager.getTask(taskId);
      if (!task) {
        sendResponse({ success: false, error: '任务不存在' });
        return;
      }

      await taskManager.updateTask(taskId, {
        status: TASK_STATUS.PENDING,
        progress: 0,
        error: null,
        errorCode: null,
        errorReason: null,
        jobId: null, // 重试 = 重新提交
        startedAt: null,
        submitStartedAt: null,
        // 审查 P3-4：手动重试 = 重新开始，清掉上一轮「等 DNR 重载」的状态
        dnrReinitWaitSince: null,
        dnrAutoReinit: null,
      });

      sendResponse({ success: true });
      startParseTask(taskId);
    } catch (error) {
      logger.error('Failed to retry task:', error);
      sendResponse({ success: false, error: error.message });
    }
  }

  async function clearCompletedTasks(sendResponse) {
    try {
      const count = await taskManager.clearCompletedTasks();
      sendResponse({ success: true, cleared: count });
    } catch (error) {
      logger.error('Failed to clear completed tasks:', error);
      sendResponse({ success: false, error: error.message });
    }
  }

  return {
    startPdfTask,
    startMinerUTask,
    startMinerUTaskForce,
    getTasks,
    deleteTask,
    retryTask,
    clearCompletedTasks,
  };
}
