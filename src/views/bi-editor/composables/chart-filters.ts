/**
 * 图表级过滤器 —— 纯函数工具
 *
 * 图表可在 dataConfig.filters 配置自己的数据过滤条件（维度值 / 度量条件 / 时间区间），
 * 与全局筛选器、联动、钻取互不干扰，仅作用于当前组件。
 *
 * 应用策略:
 *   - 非聚合模式: 在 useDatasetBinding 的 rows 上客户端过滤（所有条件）。
 *   - 聚合下推模式: 维度条件随聚合请求下发到服务端 (WHERE, 保证 LIMIT 语义正确);
 *     度量条件保留在客户端, 作用于聚合结果行 (等价 HAVING)。
 *   - 字段不存在于数据行时忽略该条件（与 linkage-filter 语义一致）。
 *   - 纯函数, 不依赖 Vue / Pinia, 便于单测。
 */
import type { RowCondition } from '@/api/dataset'

/** 支持的操作符（与服务端 RowCondition 白名单保持一致） */
export const CHART_FILTER_OPERATORS = [
  'eq',
  'ne',
  'gt',
  'gte',
  'lt',
  'lte',
  'in',
  'notIn',
  'like',
  'between',
  'isNull',
  'notNull',
] as const

export type ChartFilterOperator = (typeof CHART_FILTER_OPERATORS)[number]

/** 单条图表过滤条件（组件 dataConfig.filters 数组项） */
export interface ChartFilterDef {
  id: string
  field: string
  operator: ChartFilterOperator
  /** 标量: eq/ne/gt/gte/lt/lte/like; 数组: in/notIn (多选值), between (区间 [start, end]) */
  value?: string | number | (string | number)[]
}

/** 服务端标识符白名单（与 row-permission FIELD_RE 一致, 非法字段不下发） */
const FIELD_RE = /^[A-Za-z0-9_\u4e00-\u9fa5]+$/

/** 无值操作符 */
export function isNullaryOperator(op: string): boolean {
  return op === 'isNull' || op === 'notNull'
}

/** 数组值操作符 */
export function isArrayValueOperator(op: string): boolean {
  return op === 'in' || op === 'notIn' || op === 'between'
}

function normalizeScalar(value: unknown): string | number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string') return value.trim() === '' ? null : value
  return null
}

/**
 * 规范化 filters 配置: 容忍旧数据 / 手改 JSON, 丢弃非法项。
 * 返回新数组, 不修改输入。
 */
export function normalizeChartFilters(value: unknown): ChartFilterDef[] {
  if (!Array.isArray(value)) return []
  const result: ChartFilterDef[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const raw = item as Record<string, unknown>
    const field = typeof raw.field === 'string' ? raw.field.trim() : ''
    const operator = raw.operator as ChartFilterOperator
    if (!field || !CHART_FILTER_OPERATORS.includes(operator)) continue
    if (isNullaryOperator(operator)) {
      result.push({ id: String(raw.id ?? result.length), field, operator })
      continue
    }
    if (isArrayValueOperator(operator)) {
      if (operator === 'between') {
        // 区间: 接受 [start, end] 数组或逗号分隔字符串
        let start: string | number | null = null
        let end: string | number | null = null
        if (Array.isArray(raw.value)) {
          start = normalizeScalar(raw.value[0])
          end = normalizeScalar(raw.value[1])
        } else if (typeof raw.value === 'string' && raw.value.includes(',')) {
          const [s, e] = raw.value.split(',')
          start = normalizeScalar(s)
          end = normalizeScalar(e)
        }
        if (start === null && end === null) continue
        const pair: (string | number)[] = []
        if (start !== null) pair.push(start)
        if (end !== null) pair.push(end)
        result.push({ id: String(raw.id ?? result.length), field, operator, value: pair })
      } else {
        // 多选: 接受数组或逗号分隔字符串
        const list = Array.isArray(raw.value)
          ? raw.value.map(normalizeScalar).filter((v): v is string | number => v !== null)
          : typeof raw.value === 'string' && raw.value.includes(',')
            ? raw.value
                .split(',')
                .map((s) => normalizeScalar(s))
                .filter((v): v is string | number => v !== null)
            : (() => {
                const v = normalizeScalar(raw.value)
                return v === null ? [] : [v]
              })()
        if (list.length === 0) continue
        result.push({ id: String(raw.id ?? result.length), field, operator, value: list })
      }
      continue
    }
    const scalar = normalizeScalar(raw.value)
    if (scalar === null) continue
    result.push({ id: String(raw.id ?? result.length), field, operator, value: scalar })
  }
  return result
}

/** 转为服务端聚合查询的 RowCondition; 字段名不满足标识符白名单时返回 null */
export function chartFilterToRowCondition(filter: ChartFilterDef): RowCondition | null {
  if (!FIELD_RE.test(filter.field)) return null
  const condition: RowCondition = { field: filter.field, operator: filter.operator }
  if (!isNullaryOperator(filter.operator)) condition.value = filter.value
  return condition
}

/**
 * 按度量字段拆分图表过滤条件:
 *   - 维度条件 → 服务端聚合 WHERE 下推（保证 LIMIT/TopN 在过滤后的集合上计算）
 *   - 度量条件 → 客户端作用于聚合结果行（等价 HAVING）
 */
export function splitChartFilters(
  filters: ChartFilterDef[],
  metricFields: string[],
): { pushdown: RowCondition[]; local: ChartFilterDef[] } {
  const metricSet = new Set(metricFields.filter(Boolean))
  const pushdown: RowCondition[] = []
  const local: ChartFilterDef[] = []
  for (const filter of filters) {
    if (metricSet.has(filter.field)) {
      local.push(filter)
      continue
    }
    const condition = chartFilterToRowCondition(filter)
    if (condition) pushdown.push(condition)
  }
  return { pushdown, local }
}

// ==================== 客户端行过滤 ====================

type Row = Record<string, unknown>

function hasField(row: Row, field: string): boolean {
  return Object.prototype.hasOwnProperty.call(row, field)
}

function cellToString(value: unknown): string {
  if (value === null || value === undefined) return ''
  return String(value)
}

/**
 * 数值优先比较: 两端都可转数字时按数值比较, 否则按字符串比较（ISO 日期字符串天然有序）。
 * 空单元格返回 null —— SQL 语义中 NULL 参与排序比较一律不命中。
 */
function compareValues(cell: unknown, target: string | number): number | null {
  if (cell === null || cell === undefined || cell === '') return null
  const cellNum = Number(cell)
  const targetNum = Number(target)
  if (Number.isFinite(cellNum) && Number.isFinite(targetNum)) {
    return cellNum - targetNum
  }
  const a = cellToString(cell)
  const b = String(target)
  return a < b ? -1 : a > b ? 1 : 0
}

/** 单条条件匹配; 字段缺失返回 true (忽略) */
function matchFilter(row: Row, filter: ChartFilterDef): boolean {
  if (!hasField(row, filter.field)) return true
  const cell = row[filter.field]
  const value = filter.value

  switch (filter.operator) {
    case 'isNull':
      return cell === null || cell === undefined || cellToString(cell) === ''
    case 'notNull':
      return !(cell === null || cell === undefined || cellToString(cell) === '')
    case 'in': {
      const list = Array.isArray(value) ? value.map((v) => String(v)) : [String(value)]
      return list.includes(cellToString(cell))
    }
    case 'notIn': {
      const list = Array.isArray(value) ? value.map((v) => String(v)) : [String(value)]
      return !list.includes(cellToString(cell))
    }
    case 'like':
      return cellToString(cell).includes(String(value))
    case 'between': {
      const pair = Array.isArray(value) ? value : [value]
      const start = pair[0]
      const end = pair.length > 1 ? pair[1] : undefined
      const startCmp = start !== undefined ? compareValues(cell, start) : null
      if (start !== undefined && (startCmp === null || startCmp < 0)) return false
      const endCmp = end !== undefined ? compareValues(cell, end) : null
      if (end !== undefined && (endCmp === null || endCmp > 0)) return false
      return true
    }
    case 'eq': {
      const cmp = compareValues(cell, value as string | number)
      if (cmp !== null) return cmp === 0
      return cellToString(cell) === String(value)
    }
    case 'ne':
      return compareValues(cell, value as string | number) !== 0
    case 'gt':
      return (compareValues(cell, value as string | number) ?? Number.NaN) > 0
    case 'gte':
      return (compareValues(cell, value as string | number) ?? Number.NaN) >= 0
    case 'lt':
      return (compareValues(cell, value as string | number) ?? Number.NaN) < 0
    case 'lte':
      return (compareValues(cell, value as string | number) ?? Number.NaN) <= 0
    default:
      return true
  }
}

/** 在行数据上应用图表过滤条件 (多条条件之间 AND; 字段缺失时忽略该条) */
export function applyChartFilters(rows: Row[], filters: ChartFilterDef[]): Row[] {
  if (filters.length === 0) return rows
  return rows.filter((row) => filters.every((filter) => matchFilter(row, filter)))
}
