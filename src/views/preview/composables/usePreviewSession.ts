import { onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import i18n from '@/i18n'
import { useBiEditorStore } from '@/stores/bi-editor'
import { useLinkageStore } from '@/stores/linkage'
import { decodeLinkagePayload } from '@/views/bi-editor/composables/click-navigation'
import { recordRecentDashboard } from '@/utils/recent-dashboards'
import {
  startRealtimeEvents,
  stopRealtimeEvents,
  subscribeRealtimeEvents,
  type RealtimeEvent,
} from '@/utils/realtime-events'

export interface UsePreviewSessionOptions {
  /** 模板加载成功后生成缩略图 */
  onTemplateLoaded?: (templateId: number) => void
}

/**
 * 🔑 预览页会话：路由参数解析、看板/模板加载、刷新与返回。
 *   页面骨架与工具栏由调用方组合。
 */
export function usePreviewSession(options: UsePreviewSessionOptions = {}) {
  const route = useRoute()
  const router = useRouter()
  const store = useBiEditorStore()
  const linkageStore = useLinkageStore()

  const loading = ref(false)
  const loadError = ref('')
  const refreshing = ref(false)
  const lastRefreshAt = ref<Date | null>(null)

  /** 手动 / 自动刷新（自动刷新传入 silent） */
  async function handleRefresh(silent = false) {
    if (refreshing.value) return
    refreshing.value = true
    try {
      await store.refreshAllData()
      lastRefreshAt.value = new Date()
      void silent
    } catch (e) {
      console.error('[Preview] 刷新失败:', e)
    } finally {
      refreshing.value = false
    }
  }

  function handleBack() {
    const isTemplate = route.name === 'PreviewTemplate'
    if (window.history.length > 1) {
      router.back()
    } else {
      router.push(isTemplate ? '/dashboard-templates' : '/dashboard')
    }
  }

  /** 🔑 实时刷新节流：短时间内多个数据集变更事件合并为一次刷新 */
  let lastRealtimeRefreshAt = 0
  let unsubscribeRealtime: (() => void) | null = null

  function handleRealtimeEvent(event: RealtimeEvent) {
    if (event.type !== 'dataset-changed') return
    // 仅当当前看板确实绑定了该数据集时才刷新，避免其他看板的数据集变更引发无谓请求
    const used = store.components.some(
      (comp) => Number(comp.dataSource?.datasetId) === event.datasetId,
    )
    if (!used) return
    const now = Date.now()
    if (now - lastRealtimeRefreshAt < 2000) return
    lastRealtimeRefreshAt = now
    void handleRefresh(true)
  }

  /** 🔑 加载序号：快速切换看板时丢弃过期加载结果 */
  let sessionSeq = 0

  /**
   * 🔑 加载当前路由对应的看板 / 模板。
   *   Vue Router 在 /preview/:id 之间跳转时会复用组件实例（不会重新 mounted），
   *   因此路由参数/query 变化必须由 watch 再次调用本函数，否则页面仍显示上一个看板，
   *   跨看板联动参数也不会被还原。
   */
  async function loadSession() {
    const seq = ++sessionSeq
    // 🔑 跨看板联动：从跳转链接还原联动筛选（须在加载看板前设置，首次取数即生效）
    const carriedFilters = decodeLinkagePayload(route.query.linkage)
    if (carriedFilters.length > 0) linkageStore.setLinkFilters(carriedFilters)
    else linkageStore.clearLinkFilters()

    const id = Number(route.params.id)
    const isTemplate = route.name === 'PreviewTemplate'
    loadError.value = ''
    if (!id || Number.isNaN(id)) {
      loading.value = false
      loadError.value = isTemplate
        ? i18n.global.t('previewPage.templateIdInvalid')
        : i18n.global.t('previewPage.dashboardIdInvalid')
      return
    }
    loading.value = true
    try {
      if (isTemplate) {
        await store.loadTemplate(id)
        if (seq !== sessionSeq) return
        options.onTemplateLoaded?.(id)
      } else {
        await store.loadDashboard(id)
        if (seq !== sessionSeq) return
        // 记录最近访问，供看板列表页快捷入口使用
        recordRecentDashboard({ id, name: store.dashboardName })
      }
      lastRefreshAt.value = new Date()
    } catch {
      if (seq !== sessionSeq) return
      loadError.value = isTemplate
        ? i18n.global.t('previewPage.templateLoadFailed')
        : i18n.global.t('previewPage.dashboardLoadFailed')
    } finally {
      if (seq === sessionSeq) loading.value = false
    }
  }

  onMounted(async () => {
    // 🔑 预览页开启图表点击联动/钻取（编辑器内关闭，避免与选中交互冲突）
    linkageStore.setLinkageEnabled(true)
    if (route.name !== 'PreviewTemplate') {
      // 🔑 实时推送：订阅数据集变更事件，服务端数据更新后自动刷新当前看板
      unsubscribeRealtime = subscribeRealtimeEvents(handleRealtimeEvent)
      startRealtimeEvents()
    }
    await loadSession()
  })

  // 同一路由内切换看板（/preview/69 → /preview/68）或联动参数变化时重新加载
  watch(
    [() => route.name, () => route.params.id, () => route.query.linkage],
    () => {
      void loadSession()
    },
  )

  onUnmounted(() => {
    linkageStore.setLinkageEnabled(false)
    unsubscribeRealtime?.()
    unsubscribeRealtime = null
    stopRealtimeEvents()
  })

  return {
    store,
    loading,
    loadError,
    refreshing,
    lastRefreshAt,
    handleRefresh,
    handleBack,
  }
}
