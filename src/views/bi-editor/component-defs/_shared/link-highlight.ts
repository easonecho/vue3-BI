/**
 * 联动高亮（纯函数）
 *
 * 图表点击产生联动后，命中该维度值的数据项保持原样、未命中的降低透明度，
 * 形成「选中项高亮、其余淡出」的效果；取消联动时用原始 option 重绘即可恢复。
 *
 * 支持的数据形态：
 *   - 类目轴图表（柱/折线）：data 为原始值数组，按下标对应 xAxis/yAxis.data
 *   - 饼图 / 漏斗图等：data 为 { name, value } 对象，按 name 匹配
 *   - 散点图：data 为 [x, y] 数组，按第一个分量匹配
 *
 * 安全策略：若整张图没有任何数据项命中（联动字段不在当前图表可视维度上），
 *          原样返回，避免「全部数据被压暗」的误伤。
 */
import type { ECOption } from './echarts-config'

/** 未命中数据项的透明度 */
export const LINK_DIM_OPACITY = 0.25

type PlainRecord = Record<string, unknown>

function isPlainObject(value: unknown): value is PlainRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 归一化类目标签；对象/数组等复合值无法直接比较，返回 null */
function normalizeLabel(value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'object') return null
  return String(value)
}

/** 取第一个带 data 的坐标轴类目列表（xAxis / yAxis 可能是对象或数组） */
function axisCategories(axis: unknown): unknown[] | null {
  const list = Array.isArray(axis) ? axis : axis ? [axis] : []
  for (const item of list) {
    if (isPlainObject(item) && Array.isArray(item.data)) return item.data
  }
  return null
}

/** 解析单个数据项的类目标签 */
function resolveItemLabel(
  item: unknown,
  categories: unknown[] | null,
  index: number,
): string | null {
  if (categories && index < categories.length) return normalizeLabel(categories[index])
  if (isPlainObject(item)) {
    const name = normalizeLabel(item.name)
    if (name !== null) return name
    // 散点/热力图等坐标数组形式：取第一个分量作为类目
    if (Array.isArray(item.value)) return normalizeLabel(item.value[0])
    return null
  }
  if (Array.isArray(item)) return normalizeLabel(item[0])
  // 纯数值数组且无类目轴：无法判定标签，保持原样
  return null
}

/** 生成降低透明度的数据项（保留已有的 itemStyle，如条件格式颜色） */
function dimItem(item: unknown): unknown {
  if (isPlainObject(item)) {
    const itemStyle = isPlainObject(item.itemStyle) ? item.itemStyle : {}
    return { ...item, itemStyle: { ...itemStyle, opacity: LINK_DIM_OPACITY } }
  }
  // 原始值（number / string / 坐标数组）需包成对象才能附加 itemStyle
  return { value: item, itemStyle: { opacity: LINK_DIM_OPACITY } }
}

interface SeriesHighlightResult {
  series: unknown
  matched: boolean
}

function highlightSeries(
  series: PlainRecord,
  categories: unknown[] | null,
  target: string,
): SeriesHighlightResult {
  const data = Array.isArray(series.data) ? series.data : null
  if (!data || data.length === 0) return { series, matched: false }

  let matched = false
  const nextData = data.map((item, index) => {
    const label = resolveItemLabel(item, categories, index)
    if (label === null) return item
    if (label === target) {
      matched = true
      return item
    }
    return dimItem(item)
  })

  if (!matched) return { series, matched: false }
  return { series: { ...series, data: nextData }, matched: true }
}

/**
 * 按联动值给图表叠加高亮
 *
 * @param option      原始 ECharts option（不会被修改）
 * @param targetValue 联动选中的维度值；为空时原样返回
 */
export function applyLinkHighlight(option: ECOption, targetValue?: string | null): ECOption {
  const target = targetValue === null || targetValue === undefined ? '' : String(targetValue)
  if (!target) return option

  const root = option as unknown as PlainRecord
  const seriesIsArray = Array.isArray(root.series)
  const seriesList: unknown[] = seriesIsArray
    ? (root.series as unknown[])
    : root.series
      ? [root.series]
      : []
  if (seriesList.length === 0) return option

  const categories = axisCategories(root.xAxis) ?? axisCategories(root.yAxis)
  const results = seriesList.map((series) =>
    isPlainObject(series)
      ? highlightSeries(series, categories, target)
      : { series, matched: false },
  )
  if (!results.some((item) => item.matched)) return option

  const nextSeries = results.map((item) => item.series)
  return {
    ...root,
    series: seriesIsArray ? nextSeries : nextSeries[0],
  } as unknown as ECOption
}
