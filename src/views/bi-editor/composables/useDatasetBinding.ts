/**
 * 🔑 数据集绑定 composable —— 封装 executeDataset 取数 + 字段推断 + 数据缓存。
 *   各图表 Widget.vue 用此 hook 获取数据集行数据,再根据自身 dataConfig 做字段映射。
 *
 *   设计:
 *   - 取数:executeDataset(datasetId) → Record[] 行数据
 *   - 字段推断:从首行 keys 提取字段名列表(后端 Dataset.fields 是 Record<string, unknown>,结构不明,用首行推断更可靠)
 *   - 缓存:模块级 Map 按 datasetId 缓存取数结果,避免多组件绑同数据集重复请求
 *   - 自动重取:watch dataSource.datasetId 变化时自动重新取数
 */
import {
  ref,
  reactive,
  watch,
  computed,
  onUnmounted,
  getCurrentInstance,
  type Ref,
  type ComputedRef,
} from 'vue'
import { type DatasetQueryParams } from '@/api/dataset'
import { executePublicDataset, queryPublicDataset } from '@/api/share'
import { getPublicDashboardContext } from '@/utils/public-dashboard-context'
import { useLinkageStore } from '@/stores/linkage'
import { applyRowFilters, type LinkFieldMap } from './linkage-filter'
import { applyChartFilters, normalizeChartFilters } from './chart-filters'
import { requestDatasetExecute, requestDatasetQuery } from './dataset-batch'
import i18n from '@/i18n'

/** 模块级缓存:cacheKey → { rows, fields, ts },同一数据集只取一次。缓存保存全量行,筛选后再采样 */
const datasetCache = new Map<
  string,
  { rows: Record<string, unknown>[]; fields: string[]; ts: number }
>()

/**
 * 🔑 in-flight Promise 缓存:cacheKey → 当前进行中的取数 Promise。
 *
 * 性能优化:多个图表 Widget 绑定同一 datasetId 时,首次加载若只缓存"已解析数据",
 *   所有 Widget 实例的同步缓存检查都会未命中 → 并发发起 N 个相同请求。
 *   缓存 in-flight Promise 后,所有并发调用者共享同一 Promise,只发一次请求。
 *   Promise resolve 后写入 datasetCache 并清除 in-flight 记录。
 */
const inflightRequests = new Map<
  string,
  Promise<{ rows: Record<string, unknown>[]; fields: string[] }>
>()

/**
 * 🔑 缓存 key:公开分享/嵌入页与登录态使用独立命名空间,
 *   避免分享页匿名取数结果与编辑器鉴权取数结果互相串用。
 */
function buildCacheKey(datasetId: number): string {
  const publicCtx = getPublicDashboardContext()
  return publicCtx ? `public:${publicCtx.token}:${datasetId}` : `auth:${datasetId}`
}

/** 缓存有效期 5 分钟(同一编辑会话内不重复请求) */
const CACHE_TTL = 5 * 60 * 1000

/** 手动清除指定数据集缓存(配置变更后可调用) */
export function invalidateDatasetCache(datasetId: number) {
  const suffix = `:${datasetId}`
  for (const key of datasetCache.keys()) {
    if (key.endsWith(suffix)) datasetCache.delete(key)
  }
  for (const key of inflightRequests.keys()) {
    if (key.endsWith(suffix)) inflightRequests.delete(key)
  }
}

/** 清除全部缓存(看板切换时调用) */
export function clearAllDatasetCache() {
  datasetCache.clear()
  inflightRequests.clear()
}

/**
 * 🔑 性能优化：全局刷新信号。
 *   refreshAllData 递增此值，所有 useDatasetBinding 实例自动重新取数。
 *   替代旧的 v-for key 强制重挂载机制，避免 ECharts/VDR/ResizeObserver 全部重新初始化。
 */
const refreshSignal = ref(0)

/** 全局刷新信号：供其他取数 composable（如服务端分页）复用同一刷新机制 */
export { refreshSignal }

/** 触发所有 useDatasetBinding 实例重新取数（配合 clearAllDatasetCache 使用） */
export function triggerDatasetRefresh() {
  refreshSignal.value++
}

/** 单组件取数状态 (加载中 / 原始行数 / 错误信息) */
export interface ComponentDatasetStatus {
  loading: boolean
  rowCount: number
  error: string
}

/**
 * 🔑 组件数据状态注册表 (模块级, 由 useDatasetBinding 写入)。
 *   BaseChart 通过 compId 读取, 展示加载中/空数据/加载失败覆盖层。
 */
export const datasetStatusMap = reactive<Record<string, ComponentDatasetStatus>>({})

export function useDatasetBinding(
  dataSource: Ref<{ datasetId: number | null }>,
  /** 是否自动监听 dataSource 变化重新取数,默认 true */
  autoWatch = true,
  /**
   * 🔑 聚合下推请求:非空时走服务端 GROUP BY,返回聚合结果行;
   *   null/undefined 时沿用原始行取数 + 客户端联动过滤。
   */
  aggregateRequest?: Ref<DatasetQueryParams | null>,
) {
  const linkageStore = useLinkageStore()
  // 🔑 组件 ID 从当前 setup 实例的 props.comp 推断,避免修改所有 Widget 调用点。
  //    用于联动筛选时排除源组件自身;非组件场景(如右侧面板数据预览)为 undefined。
  const instanceProps = getCurrentInstance()?.props as Record<string, unknown> | undefined
  const componentId = (() => {
    const comp = instanceProps?.comp as { id?: string } | undefined
    return comp?.id ? String(comp.id) : undefined
  })()

  /** 🔑 联动字段映射: 跨数据集字段名不一致时, 把源字段名翻译为当前组件字段名
   *  在 computed 内读取 instanceProps.comp, 保证组件对象被替换时仍能跟踪最新配置 */
  const linkFieldMap = computed<LinkFieldMap | undefined>(() => {
    const comp = instanceProps?.comp as { props?: Record<string, unknown> } | undefined
    const map = comp?.props?.linkFieldMap
    return map && typeof map === 'object' ? (map as LinkFieldMap) : undefined
  })

  /**
   * 🔑 图表级过滤器 (dataConfig.filters): 仅作用于当前组件,
   *   在联动/钻取过滤之后应用; 聚合模式下作用于聚合结果行 (度量条件等价 HAVING)。
   */
  const chartFilters = computed(() => {
    const comp = instanceProps?.comp as { dataConfig?: Record<string, unknown> } | undefined
    return normalizeChartFilters(comp?.dataConfig?.filters)
  })

  /**
   * 🔑 组件级自动刷新间隔（秒，comp.props.refreshInterval）。
   *   0 / 非法值 = 关闭；页面隐藏时跳过本轮，重新可见后等下一个周期。
   */
  const refreshIntervalSec = computed(() => {
    const comp = instanceProps?.comp as { props?: Record<string, unknown> } | undefined
    const value = Number(comp?.props?.refreshInterval)
    if (!Number.isFinite(value) || value <= 0) return 0
    return Math.min(Math.floor(value), 3600)
  })

  let componentRefreshTimer: ReturnType<typeof setInterval> | null = null

  function resetComponentRefreshTimer() {
    if (componentRefreshTimer) {
      clearInterval(componentRefreshTimer)
      componentRefreshTimer = null
    }
    const seconds = refreshIntervalSec.value
    const datasetId = dataSource.value.datasetId
    if (!autoWatch || !datasetId || seconds <= 0) return
    componentRefreshTimer = setInterval(() => {
      if (document.hidden) return
      // 先失效该数据集的模块级缓存，再重新取数（组件间共享缓存同步失效）
      invalidateDatasetCache(datasetId)
      void loadData()
    }, seconds * 1000)
  }

  // 间隔或绑定数据集变化时重建定时器
  watch([refreshIntervalSec, () => dataSource.value.datasetId], resetComponentRefreshTimer, {
    immediate: true,
  })

  if (getCurrentInstance()) {
    onUnmounted(() => {
      if (componentRefreshTimer) {
        clearInterval(componentRefreshTimer)
        componentRefreshTimer = null
      }
    })
  }
  const rawRows = ref<Record<string, unknown>[]>([])
  const fields = ref<string[]>([])
  const loading = ref(false)
  const error = ref('')
  /** 🔑 当前数据是否已在服务端完成过滤+聚合 (此时不再重复客户端联动过滤) */
  const serverFiltered = ref(false)

  /**
   * 🔑 组件数据状态注册表使用模块级 datasetStatusMap (见上方导出),
   *   按 componentId 写入, 供 BaseChart 展示「加载中 / 空数据 / 加载失败」。
   */

  function setStatus(patch: Partial<ComponentDatasetStatus>) {
    if (!componentId) return
    const current: ComponentDatasetStatus =
      datasetStatusMap[componentId] ?? { loading: false, rowCount: 0, error: '' }
    datasetStatusMap[componentId] = { ...current, ...patch }
  }

  /**
   * 🔑 联动/钻取/全局筛选/图表过滤后展示行。
   * 不再做 2000 行等距采样: 采样会让求和/计数类图表结果失真;
   * 本 composable 仍按 5000 行请求, 图表侧按需使用自身的聚合/分页能力。
   */
  const rows = computed<Record<string, unknown>[]>(() => {
    const source = serverFiltered.value
      ? rawRows.value
      : applyRowFilters(rawRows.value, {
          globalFilters: linkageStore.filterValues,
          linkFilters: linkageStore.linkFilters,
          drillFilters: componentId ? linkageStore.getDrillStack(componentId) : [],
          componentId,
          linkFieldMap: linkFieldMap.value,
        })
    return chartFilters.value.length > 0 ? applyChartFilters(source, chartFilters.value) : source
  })

  async function loadData() {
    const datasetId = dataSource.value.datasetId
    if (!datasetId) {
      rawRows.value = []
      fields.value = []
      serverFiltered.value = false
      setStatus({ loading: false, rowCount: 0, error: '' })
      return
    }
    setStatus({ loading: true, error: '' })

    // 🔑 聚合下推规格:非空时服务端执行 GROUP BY,缓存 key 需包含完整规格
    const spec = aggregateRequest?.value ?? null
    const cacheKey = spec
      ? `agg:${JSON.stringify(spec)}:${buildCacheKey(datasetId)}`
      : buildCacheKey(datasetId)

    // 命中缓存且未过期 → 直接用
    const cached = datasetCache.get(cacheKey)
    if (cached && Date.now() - cached.ts < CACHE_TTL) {
      rawRows.value = cached.rows
      fields.value = cached.fields
      serverFiltered.value = !!spec
      setStatus({ loading: false, rowCount: cached.rows.length, error: '' })
      return
    }

    // 🔑 命中 in-flight Promise → 复用进行中的请求,避免并发重复发起
    const inflight = inflightRequests.get(cacheKey)
    if (inflight) {
      loading.value = true
      try {
        const data = await inflight
        rawRows.value = data.rows
        fields.value = data.fields
        serverFiltered.value = !!spec
        error.value = ''
        setStatus({ loading: false, rowCount: data.rows.length, error: '' })
      } catch {
        // 复用失败结果;错误已在原发起方记录
        rawRows.value = []
        fields.value = []
        setStatus({ loading: false, rowCount: 0, error: 'failed' })
      } finally {
        loading.value = false
      }
      return
    }

    // 🔑 发起新请求:把 Promise 写入 in-flight 缓存,所有并发调用者共享
    const requestPromise = (async () => {
      const publicCtx = getPublicDashboardContext()
      // 登录态走批量调度器 (同帧多图表合并为一次 batch-query); 公开分享走匿名单请求
      const payload = publicCtx
        ? (spec
            ? await queryPublicDataset(publicCtx.token, datasetId, {
                password: publicCtx.password,
                ...spec,
              })
            : await executePublicDataset(publicCtx.token, datasetId, {
                password: publicCtx.password,
                limit: 5000,
              })
          ).data
        : spec
          ? await requestDatasetQuery(datasetId, spec)
          : await requestDatasetExecute(datasetId, 5000)
      // 🔑 后端 execute/query 返回 { columns, rows, rowCount };优先用 rows,columns 作字段名兜底
      const list = payload.rows ?? []
      // 字段名:优先用后端返回的 columns,否则从首行 keys 推断
      const inferredFields = payload.columns?.length
        ? payload.columns
        : list.length > 0
          ? Object.keys(list[0])
          : []
      // 缓存结果行;过滤在渲染时进行,不再采样
      datasetCache.set(cacheKey, {
        rows: list,
        fields: inferredFields.slice(),
        ts: Date.now(),
      })
      return { rows: list, fields: inferredFields }
    })()

    inflightRequests.set(cacheKey, requestPromise)

    loading.value = true
    error.value = ''
    try {
      const data = await requestPromise
      rawRows.value = data.rows
      fields.value = data.fields
      serverFiltered.value = !!spec
      setStatus({ loading: false, rowCount: data.rows.length, error: '' })
    } catch (e) {
      console.error('[useDatasetBinding] 取数失败:', e)
      error.value = e instanceof Error ? e.message : i18n.global.t('editorUi.dataset.loadFailed')
      rawRows.value = []
      fields.value = []
      serverFiltered.value = false
      setStatus({ loading: false, rowCount: 0, error: error.value })
    } finally {
      // 🔑 请求结束(成功或失败)都清除 in-flight 记录,允许后续重试
      inflightRequests.delete(cacheKey)
      loading.value = false
    }
  }

  // 组件卸载时清理状态注册表, 避免泄漏与「僵尸状态」被 BaseChart 读取
  if (componentId && getCurrentInstance()) {
    onUnmounted(() => {
      delete datasetStatusMap[componentId]
    })
  }

  if (autoWatch) {
    watch(
      () => dataSource.value.datasetId,
      () => loadData(),
      { immediate: true },
    )
    // 🔑 性能优化：监听全局刷新信号，refreshAllData 后自动重新取数
    //   替代旧的 v-for key 强制重挂载机制，避免 ECharts/VDR/ResizeObserver 全部重新初始化
    watch(refreshSignal, () => loadData())
    // 🔑 聚合规格变化 (切换聚合方式/映射字段/联动筛选/钻取) → 重新请求
    if (aggregateRequest) {
      watch(aggregateRequest, () => loadData(), { deep: true })
    }
  }

  return { rows, fields, loading, error, loadData }
}

// ==================== 🔑 Worker 数据集映射（categories + series） ====================

/**
 * 🔑 Worker 数据集映射：把大数据集的 categories + series 映射计算移到后台线程。
 *
 *   小数据集（<= WORKER_THRESHOLD 行）：直接在主线程计算，避免 Worker 通信开销。
 *   大数据集（> WORKER_THRESHOLD 行）：postMessage 给 Worker，主线程零计算开销。
 *
 *   适用图表：bar / line / scatter / combo（categories + series 映射）。
 *   其他图表（pie / radar / funnel / heatmap）的映射逻辑不同，仍用主线程 computed。
 *
 *   设计：共享 Worker 实例（所有图表共用一个 Worker），通过 requestId 区分请求结果。
 */
const WORKER_THRESHOLD = 500

let sharedWorker: Worker | null = null
let workerRefCount = 0

function getSharedWorker(): Worker {
  if (!sharedWorker) {
    sharedWorker = new Worker(new URL('./dataset-worker.ts', import.meta.url), { type: 'module' })
  }
  return sharedWorker
}

export function useWorkerMappedData(
  rows: Ref<Record<string, unknown>[]>,
  categoryField: ComputedRef<string | undefined>,
  valueFields: ComputedRef<string[] | undefined>,
) {
  const result = ref<{ categories: string[]; series: { name: string; data: number[] }[] } | null>(
    null,
  )
  let requestId = 0

  const worker = getSharedWorker()
  workerRefCount++

  function onWorkerMessage(e: MessageEvent) {
    if (e.data.id !== requestId) return
    result.value = e.data.result
  }
  worker.addEventListener('message', onWorkerMessage)

  watch(
    [rows, categoryField, valueFields],
    () => {
      const cat = categoryField.value
      const vals = valueFields.value
      if (!cat || !vals?.length || rows.value.length === 0) {
        result.value = null
        return
      }

      if (rows.value.length > WORKER_THRESHOLD) {
        // 🔑 大数据集：用 Worker，主线程零计算开销
        const id = ++requestId
        worker.postMessage({ id, rows: rows.value, categoryField: cat, valueFields: vals })
      } else {
        // 🔑 小数据集：直接计算（避免 Worker 通信开销）
        const r = rows.value
        result.value = {
          categories: r.map((row) => String(row[cat] ?? '')),
          series: vals.map((f) => ({
            name: f,
            data: r.map((row) => Number(row[f] ?? 0)),
          })),
        }
      }
    },
    { immediate: true },
  )

  onUnmounted(() => {
    worker.removeEventListener('message', onWorkerMessage)
    workerRefCount--
    if (workerRefCount <= 0 && sharedWorker) {
      sharedWorker.terminate()
      sharedWorker = null
      workerRefCount = 0
    }
  })

  return result
}
