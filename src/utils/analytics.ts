/**
 * 轻量埋点上报
 *
 * 设计目标: 记录编辑器关键操作 (保存/导出/新增组件等), 支撑产品使用分析,
 *   且对主流程零影响 —— 不阻塞、不弹错、失败静默丢弃。
 *
 * 机制:
 *   - 事件先入内存队列, 定时(FLUSH_INTERVAL_MS)合并为一次批量请求
 *   - 页面隐藏/卸载时立即 flush (fetch keepalive, 保证离开页面也能送达)
 *   - 队列上限 MAX_QUEUE, 超出丢弃最旧事件, 避免异常场景下无限增长
 *   - 未登录 (无 token) 或接口失败 → 静默丢弃, 不重试, 避免消耗用户带宽
 *
 * 注意: 埋点仅用于统计, 不得携带敏感信息 (密码/完整 SQL 等)。
 */
import { getToken } from '@/utils/request'

/** 单条操作事件 */
export interface ActionEvent {
  action: string
  dashboardId?: number | null
  meta?: Record<string, unknown> | null
}

const ENDPOINT = '/api/usage/actions'
const FLUSH_INTERVAL_MS = 10_000
const MAX_QUEUE = 100

let queue: ActionEvent[] = []
let timer: ReturnType<typeof setInterval> | null = null
let listenersBound = false

/** 发送一批事件 (fetch keepalive: 页面卸载时仍可送达) */
async function send(events: ActionEvent[]): Promise<void> {
  const token = getToken()
  if (!token) return
  try {
    await fetch(ENDPOINT, {
      method: 'POST',
      keepalive: true,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ events }),
    })
  } catch {
    // 埋点失败静默丢弃: 不影响业务, 也不向控制台抛未处理 rejection
  }
}

/** 立即上报队列中的全部事件 (幂等: 队列为空时无动作) */
export function flushActions(): void {
  if (queue.length === 0) return
  const batch = queue
  queue = []
  void send(batch)
}

function ensureTimer(): void {
  if (timer !== null) return
  timer = setInterval(() => flushActions(), FLUSH_INTERVAL_MS)
  // Node/测试环境下 unref, 避免阻塞进程退出
  const maybeUnref = timer as unknown as { unref?: () => void }
  maybeUnref.unref?.()
}

/** 页面隐藏/卸载时兜底上报 */
function bindLifecycle(): void {
  if (listenersBound || typeof document === 'undefined') return
  listenersBound = true
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushActions()
  })
  window.addEventListener('pagehide', () => flushActions())
}

/**
 * 记录一次操作事件 (入队, 定时批量上报)
 *
 * @example trackAction('editor_save', { dashboardId: 12, meta: { componentCount: 8 } })
 */
export function trackAction(
  action: string,
  options: { dashboardId?: number | null; meta?: Record<string, unknown> | null } = {},
): void {
  if (!action) return
  queue.push({
    action,
    dashboardId: options.dashboardId ?? null,
    meta: options.meta ?? null,
  })
  if (queue.length > MAX_QUEUE) {
    // 丢弃最旧事件, 保留最新操作
    queue = queue.slice(queue.length - MAX_QUEUE)
  }
  ensureTimer()
  bindLifecycle()
}

/** 仅用于测试: 清空队列并重置定时器/监听状态 */
export function __resetAnalyticsForTest(): void {
  queue = []
  if (timer !== null) {
    clearInterval(timer)
    timer = null
  }
  listenersBound = false
}

/** 仅用于测试/调试: 读取当前队列快照 */
export function __peekQueue(): ActionEvent[] {
  return [...queue]
}
