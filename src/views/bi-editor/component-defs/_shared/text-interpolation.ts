/**
 * 文本组件的变量插值（纯前端）
 *
 * 支持在文本里写 `{{字段名}}`，渲染时替换为全局筛选器 / 图表联动的当前值，
 * 例如标题写「销售 · {{城市}}」，看板筛选「城市=杭州」后显示「销售 · 杭州」。
 *
 * 取值优先级：
 *   1. 全局筛选器值（filterValues[字段名]，含 `${字段}_start` / `${字段}_end` 日期区间）
 *   2. 图表联动值（linkFilters 中同名字段，多次点击以后一次为准）
 *   3. 都未命中 → fallback（默认空串，即「未选择筛选」时隐藏该变量）
 *
 * 纯函数，不依赖 Pinia / Vue，便于单测。
 */
import type {
  FilterPrimitive,
  LinkFilter,
} from '@/views/bi-editor/composables/linkage-filter'

export interface TextInterpolationContext {
  /** 全局筛选器当前值 */
  globalFilters?: Record<string, FilterPrimitive>
  /** 图表点击产生的联动筛选 */
  linkFilters?: LinkFilter[]
  /** 未命中变量时的替换文案，默认空串 */
  fallback?: string
}

/** 匹配 {{ field }} 占位符（允许前后空格，字段名内不再嵌套花括号） */
function createPlaceholderPattern(): RegExp {
  return /\{\{\s*([^{}]+?)\s*\}\}/g
}

/**
 * 解析单个占位符字段的当前值
 * @returns 命中的值；未命中返回 null（由调用方决定 fallback）
 */
export function resolvePlaceholderValue(
  field: string,
  ctx: TextInterpolationContext = {},
): string | null {
  const key = field.trim()
  if (!key) return null

  const globalValue = ctx.globalFilters?.[key]
  if (globalValue !== null && globalValue !== undefined && String(globalValue) !== '') {
    return String(globalValue)
  }

  // 🔑 联动值：同一字段存在多条时以最后点击的为准（linkFilters 按点击顺序追加）
  const linkFilters = ctx.linkFilters ?? []
  for (let i = linkFilters.length - 1; i >= 0; i -= 1) {
    if (linkFilters[i].field === key) return linkFilters[i].value
  }

  return null
}

/** 渲染文本模板：替换全部 {{字段}} 占位符 */
export function interpolateText(template: string, ctx: TextInterpolationContext = {}): string {
  if (!template) return ''
  const fallback = ctx.fallback ?? ''
  return template.replace(createPlaceholderPattern(), (_match, rawField: string) => {
    const value = resolvePlaceholderValue(rawField, ctx)
    return value ?? fallback
  })
}
