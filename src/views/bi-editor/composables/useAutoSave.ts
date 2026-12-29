/**
 * 🔑 服务端自动保存
 *
 * 背景：本地草稿（editor-draft）只解决崩溃/误关后的恢复，仍需用户手动保存。
 * 本 composable 按固定周期把「已有看板」的改动静默写回服务端：
 *   - 仅 currentDashboardId != null（新建未命名看板不自动创建记录，避免刷出一堆空看板）
 *   - 模板编辑模式跳过（保存模板需走元数据对话框，不能静默提交）
 *   - 无改动 / 正在加载 / 正在保存 / 正在拖拽组件 / 页面隐藏时跳过
 *   - 跳过缩略图截图，降低自动保存开销（后端缺省该字段会保留原缩略图）
 *   - 失败静默（请求层 silent 标记不弹 toast），保持 isDirty，下个周期自动重试
 */
import { onBeforeUnmount, onMounted } from 'vue'
import { useBiEditorStore } from '@/stores/bi-editor'
import { trackAction } from '@/utils/analytics'

/** 自动保存周期：90 秒（在 60~120s 的推荐区间内） */
export const AUTO_SAVE_INTERVAL_MS = 90_000

/** 自动保存前置条件（抽成纯函数便于单测） */
export interface AutoSaveGuardState {
  currentDashboardId: number | null
  isTemplateMode: boolean
  isDirty: boolean
  isSaving: boolean
  isLoading: boolean
  isDragging: boolean
  isPageHidden: boolean
}

export function shouldAutoSave(state: AutoSaveGuardState): boolean {
  if (state.currentDashboardId === null) return false
  if (state.isTemplateMode) return false
  if (!state.isDirty) return false
  if (state.isSaving || state.isLoading) return false
  // 拖拽过程中的组件坐标是临时态，持久化会产生半途位置，等下个周期再存
  if (state.isDragging) return false
  if (state.isPageHidden) return false
  return true
}

/** 自动保存所依赖的最小 store 契约（便于单测注入桩对象） */
export interface AutoSaveStoreLike {
  currentDashboardId: number | null
  isTemplateMode: boolean
  isDirty: boolean
  isSaving: boolean
  isLoading: boolean
  activeDragId: string | null
  activeDragGroupId: string | null
  components: unknown[]
  saveDashboard: (options?: {
    silent?: boolean
    withThumbnail?: boolean
  }) => Promise<boolean>
}

/**
 * 执行一次自动保存（守卫 → 静默保存 → 埋点 → 失败静默）
 * @returns 是否真正完成保存
 */
export async function performAutoSave(store: AutoSaveStoreLike): Promise<boolean> {
  if (
    !shouldAutoSave({
      currentDashboardId: store.currentDashboardId,
      isTemplateMode: store.isTemplateMode,
      isDirty: store.isDirty,
      isSaving: store.isSaving,
      isLoading: store.isLoading,
      isDragging: store.activeDragId !== null || store.activeDragGroupId !== null,
      isPageHidden: typeof document !== 'undefined' && document.visibilityState === 'hidden',
    })
  ) {
    return false
  }
  try {
    const saved = await store.saveDashboard({ silent: true, withThumbnail: false })
    if (saved) {
      trackAction('editor_autosave', {
        dashboardId: store.currentDashboardId,
        meta: { componentCount: store.components.length },
      })
    }
    return saved
  } catch (e) {
    // 静默失败：不打扰用户，保持 isDirty 让下个周期重试（如网络抖动）
    console.warn('[bi-editor] 自动保存失败，将在下个周期重试', e)
    return false
  }
}

export interface AutoSaveApi {
  start: () => void
  stop: () => void
  /** 立即执行一次自动保存（供测试或「立即保存」入口调用） */
  runAutoSave: () => Promise<boolean>
}

export function useAutoSave(intervalMs: number = AUTO_SAVE_INTERVAL_MS): AutoSaveApi {
  const store = useBiEditorStore()
  let timer: ReturnType<typeof setInterval> | null = null

  function start() {
    if (timer !== null) return
    timer = setInterval(() => {
      void performAutoSave(store)
    }, intervalMs)
  }

  function stop() {
    if (timer === null) return
    clearInterval(timer)
    timer = null
  }

  onMounted(start)
  onBeforeUnmount(stop)

  return {
    start,
    stop,
    runAutoSave: () => performAutoSave(store),
  }
}
