import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { __peekQueue, __resetAnalyticsForTest, flushActions, trackAction } from './analytics'

const getTokenMock = vi.fn()

vi.mock('@/utils/request', () => ({
  getToken: () => getTokenMock(),
}))

describe('analytics 埋点队列', () => {
  beforeEach(() => {
    __resetAnalyticsForTest()
    getTokenMock.mockReset()
    vi.useFakeTimers()
  })

  afterEach(() => {
    __resetAnalyticsForTest()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('事件入队后可在 flush 时批量上报', async () => {
    getTokenMock.mockReturnValue('token-abc')
    const fetchMock = vi.fn().mockResolvedValue({ ok: true })
    vi.stubGlobal('fetch', fetchMock)

    trackAction('editor_save', { dashboardId: 7 })
    trackAction('editor_export_png')
    expect(__peekQueue()).toHaveLength(2)

    flushActions()
    // flush 后队列清空
    expect(__peekQueue()).toHaveLength(0)
    await Promise.resolve()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/usage/actions')
    expect(init.keepalive).toBe(true)
    expect(init.headers.Authorization).toBe('Bearer token-abc')
    const body = JSON.parse(init.body)
    expect(body.events).toEqual([
      { action: 'editor_save', dashboardId: 7, meta: null },
      { action: 'editor_export_png', dashboardId: null, meta: null },
    ])
  })

  it('未登录 (无 token) 时不上报且不报错', async () => {
    getTokenMock.mockReturnValue('')
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    trackAction('editor_save')
    flushActions()
    await Promise.resolve()

    expect(fetchMock).not.toHaveBeenCalled()
    expect(__peekQueue()).toHaveLength(0)
  })

  it('队列超过上限时丢弃最旧事件', () => {
    getTokenMock.mockReturnValue('t')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }))
    for (let i = 0; i < 105; i++) trackAction(`action_${i}`)
    const queue = __peekQueue()
    expect(queue).toHaveLength(100)
    expect(queue[0].action).toBe('action_5')
    expect(queue[99].action).toBe('action_104')
  })

  it('接口失败时静默丢弃, 不抛未处理 rejection', async () => {
    getTokenMock.mockReturnValue('t')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')))

    trackAction('editor_save')
    expect(() => flushActions()).not.toThrow()
    await Promise.resolve()
    expect(__peekQueue()).toHaveLength(0)
  })

  it('定时器自动 flush', async () => {
    getTokenMock.mockReturnValue('t')
    const fetchMock = vi.fn().mockResolvedValue({ ok: true })
    vi.stubGlobal('fetch', fetchMock)

    trackAction('editor_preview')
    expect(fetchMock).not.toHaveBeenCalled()

    vi.advanceTimersByTime(10_000)
    await Promise.resolve()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
