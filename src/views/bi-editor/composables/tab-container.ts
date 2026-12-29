/**
 * Tab 轮播容器 —— 页签/归属/隐藏判定纯函数
 *
 * 模型:
 *   - tab-container 组件的 props.pages = [{ id, name, componentIds: string[] }]
 *   - props.activePage = 当前页 id; props.autoRotate/interval 控制自动轮播
 *   - 渲染层 (编辑器 CanvasArea / 预览 DashboardScreen) 把「非当前页」的归属组件过滤掉,
 *     归属组件本身仍是画布顶级组件, 坐标不受容器影响 (无需嵌套渲染改造)
 *   - 纯函数, 不依赖 Vue / Pinia, 便于单测
 */

/** 单个页签定义 */
export interface TabPageDef {
  id: string
  name: string
  componentIds: string[]
}

interface CompRect {
  id: string
  type: string
}

interface CompWithRect extends CompRect {
  x: number
  y: number
  width: number
  height: number
}

export const TAB_CONTAINER_TYPE = 'tab-container'

/** 规范化页签配置: 容忍旧数据/手改 JSON, 丢弃非法项, 空 componentIds 归一为数组 */
export function normalizePages(value: unknown): TabPageDef[] {
  if (!Array.isArray(value)) return []
  const result: TabPageDef[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const raw = item as Record<string, unknown>
    const id = typeof raw.id === 'string' && raw.id ? raw.id : `page_${result.length + 1}`
    const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : `页签 ${result.length + 1}`
    const componentIds = Array.isArray(raw.componentIds)
      ? raw.componentIds.filter((v): v is string => typeof v === 'string' && !!v)
      : []
    result.push({ id, name, componentIds })
  }
  return result
}

/** 当前生效页签 id (非法/缺失时回退到第一页) */
export function resolveActivePage(pages: TabPageDef[], activePage: unknown): string | null {
  if (pages.length === 0) return null
  const id = typeof activePage === 'string' ? activePage : ''
  return pages.some((p) => p.id === id) ? id : pages[0].id
}

/** 组件矩形是否完全落在容器矩形内 (几何收纳判定, 留 2px 容差) */
export function isInsideRect(
  comp: { x: number; y: number; width: number; height: number },
  container: { x: number; y: number; width: number; height: number },
): boolean {
  const TOL = 2
  return (
    comp.x >= container.x - TOL &&
    comp.y >= container.y - TOL &&
    comp.x + comp.width <= container.x + container.width + TOL &&
    comp.y + comp.height <= container.y + container.height + TOL
  )
}

/**
 * 计算「非当前页的归属组件」id 集合 (渲染层据此隐藏):
 *   - 遍历所有 tab-container, 页签 componentIds 中不属于 activePage 的组件 → 隐藏
 *   - 被多个容器同时引用时以「任一容器要求隐藏」为准
 */
export function hiddenComponentIds(components: CompWithRect[]): Set<string> {
  const hidden = new Set<string>()
  const byId = new Map(components.map((c) => [c.id, c]))
  for (const comp of components) {
    if (comp.type !== TAB_CONTAINER_TYPE) continue
    const pages = normalizePages((comp as { props?: { pages?: unknown } }).props?.pages)
    if (pages.length === 0) continue
    const activeId = resolveActivePage(pages, (comp as { props?: { activePage?: unknown } }).props?.activePage)
    for (const page of pages) {
      if (page.id === activeId) continue
      for (const childId of page.componentIds) {
        // 归属组件须存在且未指向容器自身/其他容器
        const child = byId.get(childId)
        if (!child || child.type === TAB_CONTAINER_TYPE) continue
        hidden.add(childId)
      }
    }
  }
  return hidden
}

/** 容器几何收纳候选: 完全落在容器矩形内的非容器组件 id 列表 */
export function collectCandidatesInside(
  container: CompWithRect,
  components: CompWithRect[],
): string[] {
  return components
    .filter(
      (c) =>
        c.id !== container.id &&
        c.type !== TAB_CONTAINER_TYPE &&
        isInsideRect(c, container),
    )
    .map((c) => c.id)
}
