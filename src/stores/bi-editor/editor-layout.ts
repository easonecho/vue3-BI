import { nextTick, type Ref } from 'vue'
import type {
  ComponentInstance,
  CanvasState,
  DashboardGridConfig,
  DashboardLayout,
  GuideLine,
} from '@/views/bi-editor/types'
import { resolveComponentAggregateSpec } from '@/views/bi-editor/component-defs/aggregate-spec'
import { DEFAULT_ZOOM, DEFAULT_VIEWPORT_OFFSET } from '@/views/bi-editor/constants/canvas-constants'
import {
  DEFAULT_GRID_CONFIG,
  applyGridToComponents,
  resolveGridConfig,
  withGridPlacement,
} from '@/views/bi-editor/utils/grid-layout'
import { hiddenComponentIds } from '@/views/bi-editor/composables/tab-container'

export interface ApplyEditorLayoutDeps {
  canvas: Ref<CanvasState>
  components: Ref<ComponentInstance[]>
  guides: Ref<GuideLine[]>
  selectedId: Ref<string | null>
  isLoading: Ref<boolean>
  isDirty: Ref<boolean>
  /** 栅格配置（布局 v2，随看板持久化） */
  gridConfig: Ref<DashboardGridConfig>
  clearHistory: () => void
  resetViewport: () => void
}

/**
 * 序列化单个组件: 按当前 dataConfig/props 重新固化聚合规格,
 * 并丢弃加载时残留的旧规格, 避免字段改动后报表仍按旧口径取数。
 */
function serializeComponent(comp: ComponentInstance): ComponentInstance {
  const rest = { ...comp }
  delete rest.aggregateSpec
  const aggregateSpec = resolveComponentAggregateSpec(rest)
  return aggregateSpec ? { ...rest, aggregateSpec } : rest
}

/**
 * 序列化当前编辑器状态为可持久化的 DashboardLayout。
 * 视口状态(zoom/scrollX/scrollY)不持久化, 加载时由 resetViewport 还原。
 * 使用 JSON.parse(JSON.stringify(...)) 剥离 Vue 响应式 Proxy(与 history.ts 思路一致)。
 */
export function serializeEditorLayout(
  canvas: CanvasState,
  components: ComponentInstance[],
  guides: GuideLine[],
  gridConfig?: Partial<DashboardGridConfig> | null,
): DashboardLayout {
  const config = resolveGridConfig(gridConfig ?? DEFAULT_GRID_CONFIG)
  return {
    // v2: 12 栅格流式布局
    version: '2.0',
    grid: config,
    canvas: {
      ...canvas,
      // 视口状态不持久化, 用默认值占位, 加载时 resetViewport 会覆盖
      zoom: DEFAULT_ZOOM,
      scrollX: DEFAULT_VIEWPORT_OFFSET.x,
      scrollY: DEFAULT_VIEWPORT_OFFSET.y,
    },
    components: JSON.parse(
      JSON.stringify(
        components.map((comp) => withGridPlacement(serializeComponent(comp), canvas.width, config)),
      ),
    ),
    guides: JSON.parse(JSON.stringify(guides)),
  }
}

/**
 * 将 DashboardLayout 应用到当前编辑器状态。
 * 通过 isLoading 标志拦截脏状态检测 watch, 避免恢复过程被误判为用户改动。
 * 🔑 迁移逻辑: 老看板的 ComponentInstance 没有 dataSource/dataConfig 字段, 统一补默认值。
 */
export function applyEditorLayout(layout: DashboardLayout, deps: ApplyEditorLayoutDeps) {
  const {
    canvas,
    components,
    guides,
    selectedId,
    isLoading,
    isDirty,
    gridConfig,
    clearHistory,
    resetViewport,
  } = deps
  isLoading.value = true
  // 布局 v2: 记录栅格配置（老看板缺省为 12 列）
  gridConfig.value = resolveGridConfig(layout.grid)
  // 迁移组件: 给老组件补 dataSource/dataConfig 默认值(向后兼容)
  const migrated = (layout.components ?? []).map((c) => ({
    ...c,
    dataSource: c.dataSource ?? { datasetId: null },
    dataConfig: c.dataConfig ?? {},
    style: c.style ?? {},
    visible: c.visible ?? true,
  }))
  const mergedCanvas = { ...canvas.value, ...layout.canvas }
  // 🔑 布局 v2 迁移: 老看板只有绝对坐标, 加载时自动换算为 12 栅格并流式打包
  //   不可见 / Tab 非当前页组件不参与占位
  const hidden = hiddenComponentIds(migrated as never)
  const visible = migrated.filter((c) => c.visible !== false && !hidden.has(c.id))
  const packed = applyGridToComponents(visible, mergedCanvas.width, gridConfig.value)
  const packedById = new Map(packed.components.map((c) => [c.id, c]))
  components.value = migrated.map((c) => packedById.get(c.id) ?? c)
  canvas.value = {
    ...mergedCanvas,
    // 内容高于设计高度时自动扩展画布, 避免流式布局底部被裁剪
    height: Math.max(mergedCanvas.height || 0, packed.contentHeight),
  }
  guides.value = layout.guides ?? []
  selectedId.value = null
  clearHistory()
  resetViewport()
  // nextTick 后重置标志: 确保 watch 的 deep 回调(微任务)先跑完再放开
  nextTick(() => {
    isLoading.value = false
    isDirty.value = false
  })
}

/** 后端未返回 layout 时使用的空布局 */
export function emptyLayout(canvas: CanvasState): DashboardLayout {
  return {
    version: '2.0',
    grid: DEFAULT_GRID_CONFIG,
    components: [],
    canvas,
    guides: [],
  }
}
