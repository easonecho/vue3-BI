/**
 * ============================================================================
 * 12 栅格流式布局引擎（纯函数）
 * ============================================================================
 * 布局模型 v2:
 *   - 每个组件持久化 { col, span, y }（起始列 / 跨列数 / 期望纵向位置）
 *   - 渲染时按 y、col 排序后做「流式打包」：与已放置组件在列区间重叠时下推，
 *     从而得到从上到下、从左到右的流式布局
 *   - 列宽随容器宽度等比变化（百分比语义），移动端全部铺满 12 列单列堆叠
 *   - 老看板（只有 x/y/width）由 rectToGridPlacement 自动迁移，无需手工迁移数据
 *
 * 该模块不依赖 Vue / Store，编辑器、预览、分享、测试共用。
 * ============================================================================
 */
import type {
  ComponentGridPlacement,
  ComponentInstance,
  DashboardGridConfig,
} from '@/views/bi-editor/types'

/** 默认栅格配置：12 列 / 16px 列间距 / 无内边距 */
export const DEFAULT_GRID_CONFIG: DashboardGridConfig = {
  columns: 12,
  gap: 16,
  padding: 0,
}

/** 移动端断点（与列表页 / 预览页媒体查询保持一致） */
export const MOBILE_GRID_BREAKPOINT = 768

/** 栅格打包输入 */
export interface GridItemInput {
  id: string
  grid: ComponentGridPlacement
  /** 组件高度（px，流式布局下高度不随宽度缩放） */
  height: number
}

/** 栅格打包结果 */
export interface GridRect {
  id: string
  col: number
  span: number
  x: number
  y: number
  width: number
  height: number
}

export interface PackedGrid {
  rects: GridRect[]
  byId: Map<string, GridRect>
  contentHeight: number
}

/** 规范化栅格配置（容错历史/非法数据） */
export function resolveGridConfig(config?: Partial<DashboardGridConfig> | null): DashboardGridConfig {
  const columns = clampInt(config?.columns ?? DEFAULT_GRID_CONFIG.columns, 1, 24)
  const gap = Math.max(0, Number(config?.gap ?? DEFAULT_GRID_CONFIG.gap) || 0)
  const padding = Math.max(0, Number(config?.padding ?? DEFAULT_GRID_CONFIG.padding) || 0)
  return { columns, gap, padding }
}

function clampInt(value: number, min: number, max: number): number {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n)) return min
  return Math.min(max, Math.max(min, n))
}

/** 单列宽度（已扣除内边距与列间距） */
export function computeColumnWidth(containerWidth: number, config: DashboardGridConfig): number {
  const usable =
    containerWidth - config.padding * 2 - config.gap * Math.max(0, config.columns - 1)
  return Math.max(0, usable) / config.columns
}

/** 列步长（列宽 + 列间距） */
export function computeColumnStep(containerWidth: number, config: DashboardGridConfig): number {
  return computeColumnWidth(containerWidth, config) + config.gap
}

/** 规范化单个栅格定位（列/跨列越界修正） */
export function normalizePlacement(
  placement: ComponentGridPlacement,
  config: DashboardGridConfig,
): ComponentGridPlacement {
  const col = clampInt(placement.col, 0, config.columns - 1)
  const span = clampInt(placement.span, 1, config.columns - col)
  return { col, span, y: Math.max(0, Math.round(Number(placement.y) || 0)) }
}

/**
 * 像素矩形 → 栅格定位（老布局迁移 / 编辑器保存时使用）
 */
export function rectToGridPlacement(
  x: number,
  width: number,
  y: number,
  containerWidth: number,
  rawConfig?: Partial<DashboardGridConfig> | null,
): ComponentGridPlacement {
  const config = resolveGridConfig(rawConfig)
  const step = computeColumnStep(containerWidth, config)
  if (step <= 0) return { col: 0, span: config.columns, y: Math.max(0, Math.round(y)) }
  const col = clampInt(Math.round((x - config.padding) / step), 0, config.columns - 1)
  const span = clampInt(Math.round((width + config.gap) / step), 1, config.columns - col)
  return { col, span, y: Math.max(0, Math.round(Number(y) || 0)) }
}

/** 栅格定位 → 像素矩形（高度由调用方提供） */
export function placementToRect(
  placement: ComponentGridPlacement,
  height: number,
  containerWidth: number,
  rawConfig?: Partial<DashboardGridConfig> | null,
): { x: number; y: number; width: number; height: number } {
  const config = resolveGridConfig(rawConfig)
  const normalized = normalizePlacement(placement, config)
  const columnWidth = computeColumnWidth(containerWidth, config)
  const step = columnWidth + config.gap
  return {
    x: Math.round(config.padding + normalized.col * step),
    y: Math.max(0, Math.round(normalized.y)),
    width: Math.max(1, Math.round(normalized.span * columnWidth + (normalized.span - 1) * config.gap)),
    height: Math.max(1, Math.round(height)),
  }
}

/** 两个矩形是否在列/行上同时重叠（0.5px 容差避免浮点误判） */
function isOverlapping(a: GridRect, b: GridRect): boolean {
  const horizontal = a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5
  const vertical = a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5
  return horizontal && vertical
}

/**
 * 流式打包：按期望 y、col 排序，逐个放置；与已放置矩形重叠时下推到其底部。
 * 复杂度 O(n²)，看板组件规模（百级以内）足够。
 */
export function packGrid(
  items: GridItemInput[],
  containerWidth: number,
  rawConfig?: Partial<DashboardGridConfig> | null,
): PackedGrid {
  const config = resolveGridConfig(rawConfig)
  const ordered = items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const ay = a.item.grid?.y ?? 0
      const by = b.item.grid?.y ?? 0
      if (ay !== by) return ay - by
      const ac = a.item.grid?.col ?? 0
      const bc = b.item.grid?.col ?? 0
      if (ac !== bc) return ac - bc
      return a.index - b.index
    })

  const rects: GridRect[] = []
  for (const { item } of ordered) {
    const placement = normalizePlacement(item.grid ?? { col: 0, span: config.columns, y: 0 }, config)
    const rect: GridRect = {
      id: item.id,
      col: placement.col,
      span: placement.span,
      ...placementToRect(placement, item.height, containerWidth, config),
    }
    let y = rect.y
    // 与已放置组件冲突时下推，直到不再重叠（防御性上限避免脏数据死循环）
    const guardLimit = items.length * 2 + 8
    for (let guard = 0; guard < guardLimit; guard++) {
      const probe = { ...rect, y }
      const blocker = rects.find((placed) => isOverlapping(placed, probe))
      if (!blocker) break
      y = blocker.y + blocker.height
    }
    rects.push({ ...rect, y: Math.round(y) })
  }

  const contentHeight =
    rects.reduce((max, rect) => Math.max(max, rect.y + rect.height), 0) + config.padding * 2
  const byId = new Map(rects.map((rect) => [rect.id, rect]))
  return { rects, byId, contentHeight }
}

/** 移动端：忽略列定位，按流式顺序单列铺满 */
export function packMobileGrid(
  items: GridItemInput[],
  containerWidth: number,
  rawConfig?: Partial<DashboardGridConfig> | null,
): PackedGrid {
  const config = resolveGridConfig(rawConfig)
  const ordered = items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const ay = a.item.grid?.y ?? 0
      const by = b.item.grid?.y ?? 0
      if (ay !== by) return ay - by
      const ac = a.item.grid?.col ?? 0
      const bc = b.item.grid?.col ?? 0
      if (ac !== bc) return ac - bc
      return a.index - b.index
    })

  const width = Math.max(1, containerWidth - config.padding * 2)
  const rects: GridRect[] = []
  let cursor = config.padding
  for (const { item } of ordered) {
    const height = Math.max(1, Math.round(item.height))
    rects.push({
      id: item.id,
      col: 0,
      span: config.columns,
      x: config.padding,
      y: cursor,
      width,
      height,
    })
    cursor += height + config.gap
  }
  const contentHeight =
    rects.length > 0 ? cursor - config.gap + config.padding : config.padding * 2
  return { rects, byId: new Map(rects.map((rect) => [rect.id, rect])), contentHeight }
}

/** 判断是否为移动端窄屏（移动端自动单列） */
export function isMobileGridWidth(width: number): boolean {
  return width > 0 && width < MOBILE_GRID_BREAKPOINT
}

/**
 * 把组件数组按栅格打包，并回写像素几何。
 * 返回新数组，不修改入参；写入的 grid.y 为打包后的实际 y，保证再次打包幂等。
 */
export function applyGridToComponents(
  components: ComponentInstance[],
  containerWidth: number,
  rawConfig?: Partial<DashboardGridConfig> | null,
): { components: ComponentInstance[]; contentHeight: number } {
  const config = resolveGridConfig(rawConfig)
  // 🔑 始终以当前像素位置为准反推栅格定位：
  //   编辑器拖拽/缩放只改 x/y/width，若不重新反推会沿用旧 grid 导致位置被回滚
  const items: GridItemInput[] = components.map((comp) => ({
    id: comp.id,
    grid: rectToGridPlacement(comp.x, comp.width, comp.y, containerWidth, config),
    height: comp.height,
  }))
  const packed = packGrid(items, containerWidth, config)
  return {
    components: components.map((comp) => {
      const rect = packed.byId.get(comp.id)
      if (!rect) return comp
      return {
        ...comp,
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        grid: { col: rect.col, span: rect.span, y: rect.y },
      }
    }),
    contentHeight: packed.contentHeight,
  }
}

/** 从组件当前像素位置生成栅格定位（保存时使用，不改动组件） */
export function withGridPlacement(
  comp: ComponentInstance,
  containerWidth: number,
  rawConfig?: Partial<DashboardGridConfig> | null,
): ComponentInstance {
  return {
    ...comp,
    grid: rectToGridPlacement(comp.x, comp.width, comp.y, containerWidth, rawConfig),
  }
}
