/**
 * 数据集替换 —— dataConfig 字段重映射纯函数
 *
 * 组件切换数据集（单个或批量）时, 旧字段映射中与新数据集同名的字段保留,
 * 其余丢弃; 图表级过滤器同理按字段名重映射。纯函数, 便于单测。
 */

/** 已知的数据字段槽位 (与各 Widget 的 dataConfig 消费字段保持一致) */
const FIELD_SLOTS = [
  'categoryField',
  'nameField',
  'valueField',
  'xField',
  'yField',
  'labelField',
  'treeField',
  'dateField',
  'seriesField',
  'sourceField',
  'targetField',
  'categoryFieldSecondary',
] as const

const FIELD_ARRAY_SLOTS = ['valueFields', 'drillFields'] as const

/** dataConfig 中可迁移的字段名集合 (单值槽 + 数组槽 + 过滤器字段) */
export function collectConfigFieldNames(dataConfig: Record<string, unknown>): string[] {
  const names = new Set<string>()
  for (const key of FIELD_SLOTS) {
    const value = dataConfig[key]
    if (typeof value === 'string' && value) names.add(value)
  }
  for (const key of FIELD_ARRAY_SLOTS) {
    const value = dataConfig[key]
    if (Array.isArray(value)) {
      for (const item of value) {
        if (typeof item === 'string' && item) names.add(item)
      }
    }
  }
  const filters = dataConfig.filters
  if (Array.isArray(filters)) {
    for (const item of filters) {
      const field = (item as { field?: unknown })?.field
      if (typeof field === 'string' && field) names.add(field)
    }
  }
  return [...names]
}

/**
 * 重映射 dataConfig:
 *   - 单值槽/数组槽/过滤器字段与新数据集同名的保留, 否则丢弃 (槽位置空)
 *   - 不属于字段槽位的配置项原样保留
 */
export function remapDataConfig(
  dataConfig: Record<string, unknown>,
  newFields: string[],
): Record<string, unknown> {
  const valid = new Set(newFields)
  const next: Record<string, unknown> = { ...dataConfig }
  for (const key of FIELD_SLOTS) {
    const value = next[key]
    if (typeof value === 'string' && value && !valid.has(value)) next[key] = undefined
  }
  for (const key of FIELD_ARRAY_SLOTS) {
    const value = next[key]
    if (Array.isArray(value)) {
      next[key] = value.filter((item) => typeof item === 'string' && valid.has(item))
    }
  }
  const filters = next.filters
  if (Array.isArray(filters)) {
    next.filters = filters.filter((item) => {
      const field = (item as { field?: unknown })?.field
      return typeof field === 'string' && valid.has(field)
    })
  }
  return next
}
