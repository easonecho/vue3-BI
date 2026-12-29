import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  getDashboardPresence,
  heartbeatDashboardPresence,
  leaveDashboardPresence,
  type DashboardEditor,
} from '@/api/dashboard'

/** presence 心跳 / 轮询周期（与后端 30s 过期时间配合） */
const PRESENCE_INTERVAL_MS = 10 * 1000

/**
 * 🔑 编辑器 presence：定时上报「我在编辑」并轮询同看板的其他编辑者。
 *   - 仅正式看板编辑路由生效（模板编辑不参与）
 *   - 页面隐藏时暂停心跳与轮询，避免后台标签页持续请求
 *   - 卸载 / 切换看板时主动清除 presence
 */
export function useDashboardPresence() {
  const route = useRoute()
  const editors = ref<DashboardEditor[]>([])

  const dashboardId = computed(() => {
    if (route.name !== 'BiEditor') return null
    const id = Number(route.params.id)
    return Number.isFinite(id) && id > 0 ? id : null
  })

  const hasOthers = computed(() => editors.value.length > 0)

  let timer: ReturnType<typeof setInterval> | null = null
  let activeId: number | null = null

  async function heartbeat() {
    if (!activeId) return
    try {
      await heartbeatDashboardPresence(activeId)
    } catch {
      // 心跳失败静默处理：下次周期自动重试，不打扰编辑
    }
  }

  async function poll() {
    if (!activeId) return
    try {
      const res = await getDashboardPresence(activeId)
      editors.value = res.data?.users ?? []
    } catch {
      // 轮询失败保留上一次结果，避免提示闪烁
    }
  }

  function tick() {
    if (document.hidden) return
    void heartbeat()
    void poll()
  }

  function stop() {
    if (timer) {
      clearInterval(timer)
      timer = null
    }
    const id = activeId
    activeId = null
    editors.value = []
    if (id) void leaveDashboardPresence(id).catch(() => undefined)
  }

  function start(id: number) {
    activeId = id
    editors.value = []
    void heartbeat()
    void poll()
    timer = setInterval(tick, PRESENCE_INTERVAL_MS)
  }

  function handleVisibilityChange() {
    if (!document.hidden) tick()
  }

  watch(
    dashboardId,
    (id) => {
      stop()
      if (id) start(id)
    },
    { immediate: true },
  )

  document.addEventListener('visibilitychange', handleVisibilityChange)

  onUnmounted(() => {
    document.removeEventListener('visibilitychange', handleVisibilityChange)
    stop()
  })

  return { editors, hasOthers }
}
