/**
 * 实时事件订阅（SSE）
 *
 * - 使用 fetch + ReadableStream 手写解析，携带 Authorization 头，
 *   避免 EventSource 无法设置请求头、只能把 token 放到 URL 的泄露风险。
 * - 全局单例连接，断线指数退避重连（最长 30s）；页面隐藏时不重连，恢复可见后补连。
 * - 事件仅做分发，业务侧按需订阅（预览页收到 dataset-changed 后刷新图表）。
 */
import { getToken } from './request'

export interface DatasetChangedEvent {
  type: 'dataset-changed'
  datasetId: number
  at?: number
}

export type RealtimeEvent = DatasetChangedEvent

type RealtimeListener = (event: RealtimeEvent) => void

const listeners = new Set<RealtimeListener>()

let started = false
let connected = false
let controller: AbortController | null = null
let retryTimer: ReturnType<typeof setTimeout> | null = null
let retryDelay = 1000
let visibilityBound = false

const MAX_RETRY_DELAY = 30 * 1000

function notify(event: RealtimeEvent) {
  for (const listener of listeners) {
    try {
      listener(event)
    } catch (err) {
      console.warn('[realtime] 事件处理失败:', err)
    }
  }
}

/** 解析单帧 SSE 文本（event/data 多行拼接） */
function handleFrame(frame: string) {
  let eventName = 'message'
  const dataLines: string[] = []
  for (const line of frame.split('\n')) {
    if (line.startsWith('event:')) eventName = line.slice(6).trim()
    else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
  }
  if (dataLines.length === 0) return
  let payload: unknown
  try {
    payload = JSON.parse(dataLines.join('\n'))
  } catch {
    return
  }
  if (eventName === 'dataset-changed') {
    const datasetId = Number((payload as { datasetId?: unknown })?.datasetId)
    if (!Number.isFinite(datasetId) || datasetId <= 0) return
    notify({
      type: 'dataset-changed',
      datasetId,
      at: Number((payload as { at?: unknown })?.at) || undefined,
    })
  }
}

function scheduleReconnect() {
  if (!started || retryTimer) return
  if (typeof document !== 'undefined' && document.hidden) return
  const delay = retryDelay
  retryDelay = Math.min(retryDelay * 2, MAX_RETRY_DELAY)
  retryTimer = setTimeout(() => {
    retryTimer = null
    void connect()
  }, delay)
}

function handleVisibilityChange() {
  if (!started || document.hidden || connected) return
  if (retryTimer) {
    clearTimeout(retryTimer)
    retryTimer = null
  }
  void connect()
}

async function connect() {
  if (!started || connected) return
  const token = getToken()
  if (!token) {
    // 登录态尚未恢复（页面刷新静默续期），稍后重试
    scheduleReconnect()
    return
  }

  connected = true
  controller = new AbortController()

  try {
    const res = await fetch('/api/realtime/events', {
      headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
      signal: controller.signal,
      credentials: 'same-origin',
    })
    if (!res.ok || !res.body) throw new Error(`SSE 连接失败: ${res.status}`)

    retryDelay = 1000
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    while (started) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let index = buffer.indexOf('\n\n')
      while (index >= 0) {
        const frame = buffer.slice(0, index)
        buffer = buffer.slice(index + 2)
        if (frame.trim()) handleFrame(frame)
        index = buffer.indexOf('\n\n')
      }
    }
  } catch (err) {
    if (started && (err as { name?: string })?.name !== 'AbortError') {
      console.warn('[realtime] SSE 连接中断，稍后重连:', err)
    }
  } finally {
    connected = false
    controller = null
    if (started) scheduleReconnect()
  }
}

/** 订阅实时事件，返回取消订阅函数 */
export function subscribeRealtimeEvents(listener: RealtimeListener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** 启动全局 SSE 连接（重复调用无副作用） */
export function startRealtimeEvents() {
  if (started) return
  started = true
  retryDelay = 1000
  if (typeof document !== 'undefined' && !visibilityBound) {
    document.addEventListener('visibilitychange', handleVisibilityChange)
    visibilityBound = true
  }
  void connect()
}

/** 停止连接并清理重连定时器（预览页卸载时调用） */
export function stopRealtimeEvents() {
  started = false
  connected = false
  if (retryTimer) {
    clearTimeout(retryTimer)
    retryTimer = null
  }
  controller?.abort()
  controller = null
}

/** 当前是否已建立 SSE 连接（测试/调试用） */
export function isRealtimeConnected(): boolean {
  return connected
}
