/**
 * 图表点击跳转（超链接 / 打开其他看板）—— 纯函数
 *
 * - URL 模板支持 {value} / {field} / {name} 占位符，替换时自动 URI 编码
 * - 打开看板时把当前点击值与已生效的联动筛选编码进 query.linkage，
 *   目标看板加载时还原为联动筛选，实现跨看板联动。
 */
import type { LinkFilter } from './linkage-filter'

export type ClickOpenMode = '_blank' | '_self'

export interface ClickNavigationContext {
  /** 点击项对应的维度字段 */
  field?: string
  /** 点击项维度值 */
  value?: string
  /** 组件名称（用于占位符与联动来源名） */
  componentName?: string
  /** 当前已生效的联动筛选（跟随跳转带到目标看板） */
  linkFilters?: LinkFilter[]
}

export type ClickNavigation =
  | { type: 'external'; url: string; openMode: ClickOpenMode }
  | {
      type: 'dashboard'
      dashboardId: number
      /** 目标看板路由 query（含跨看板联动参数） */
      query: Record<string, string>
      openMode: ClickOpenMode
    }

export interface ClickNavigationConfig {
  clickUrl?: string
  clickOpenMode?: string
  targetDashboardId?: number | string | null
}

/** 跨看板联动载荷版本，便于后续兼容升级 */
const LINKAGE_PAYLOAD_VERSION = 1

/** 单次跳转最多携带的联动条件，避免 URL 过长 */
const MAX_LINKAGE_FILTERS = 20

function normalizeOpenMode(value: unknown): ClickOpenMode {
  return value === '_self' ? '_self' : '_blank'
}

function safeEncode(value: string): string {
  try {
    return encodeURIComponent(value)
  } catch {
    return value
  }
}

/** 替换 URL 模板占位符；未提供值时不替换，避免模板被替换为空串 */
export function interpolateClickUrl(template: string, ctx: ClickNavigationContext): string {
  const raw = String(template ?? '').trim()
  if (!raw) return ''
  const mapping: Record<string, string> = {
    value: ctx.value ?? '',
    field: ctx.field ?? '',
    name: ctx.componentName ?? '',
  }
  return raw.replace(/\{(value|field|name)\}/g, (match, key: string) => {
    const replacement = mapping[key]
    return replacement ? safeEncode(replacement) : match
  })
}

/** 合并点击值与原联动筛选，按字段去重（点击值优先） */
function buildLinkageFilters(ctx: ClickNavigationContext): LinkFilter[] {
  const filters: LinkFilter[] = []
  const seen = new Set<string>()

  const push = (filter: LinkFilter) => {
    const field = String(filter.field ?? '').trim()
    const value = filter.value
    if (!field || value === undefined || value === null || value === '') return
    if (seen.has(field)) return
    seen.add(field)
    filters.push({ ...filter, field, value: String(value) })
  }

  if (ctx.field && ctx.value !== undefined && ctx.value !== null && ctx.value !== '') {
    push({
      sourceId: '__jump__',
      sourceName: ctx.componentName,
      field: ctx.field,
      value: String(ctx.value),
    })
  }
  for (const filter of ctx.linkFilters ?? []) push(filter)
  return filters.slice(0, MAX_LINKAGE_FILTERS)
}

/** UTF-8 安全的 base64url 编码（浏览器 / Node 18+ 均可用） */
export function encodeLinkagePayload(filters: LinkFilter[]): string {
  const payload = JSON.stringify({ v: LINKAGE_PAYLOAD_VERSION, filters })
  const bytes = new TextEncoder().encode(payload)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/**
 * 解析跨看板联动参数。
 * 非法 JSON / 结构不符 / 非受支持版本时返回空数组，不抛错（URL 可被篡改）。
 */
export function decodeLinkagePayload(raw: unknown): LinkFilter[] {
  if (typeof raw !== 'string' || !raw) return []
  try {
    const padded = raw.replace(/-/g, '+').replace(/_/g, '/')
    const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4))
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as {
      v?: number
      filters?: unknown
    }
    if (parsed.v !== LINKAGE_PAYLOAD_VERSION || !Array.isArray(parsed.filters)) return []
    const result: LinkFilter[] = []
    for (const item of parsed.filters) {
      if (!item || typeof item !== 'object') continue
      const record = item as Record<string, unknown>
      const field = typeof record.field === 'string' ? record.field.trim() : ''
      const value =
        typeof record.value === 'string' || typeof record.value === 'number'
          ? String(record.value)
          : ''
      if (!field || !value) continue
      result.push({
        sourceId: typeof record.sourceId === 'string' ? record.sourceId : '__jump__',
        sourceName: typeof record.sourceName === 'string' ? record.sourceName : undefined,
        field,
        value,
      })
      if (result.length >= MAX_LINKAGE_FILTERS) break
    }
    return result
  } catch {
    return []
  }
}

/** 生成打开看板所需的路由 query（linkage 为空时不写参数） */
export function buildDashboardQuery(ctx: ClickNavigationContext): Record<string, string> {
  const filters = buildLinkageFilters(ctx)
  if (filters.length === 0) return {}
  return { linkage: encodeLinkagePayload(filters) }
}

/** 解析点击行为对应的跳转目标；配置不完整时返回 null（回退为不跳转） */
export function resolveClickNavigation(
  clickAction: string | undefined,
  config: ClickNavigationConfig,
  ctx: ClickNavigationContext,
): ClickNavigation | null {
  const openMode = normalizeOpenMode(config.clickOpenMode)
  if (clickAction === 'url') {
    const url = interpolateClickUrl(String(config.clickUrl ?? ''), ctx)
    if (!url) return null
    return { type: 'external', url, openMode }
  }
  if (clickAction === 'dashboard') {
    const id = Number(config.targetDashboardId)
    if (!Number.isFinite(id) || id <= 0) return null
    return {
      type: 'dashboard',
      dashboardId: Math.floor(id),
      query: buildDashboardQuery(ctx),
      openMode,
    }
  }
  return null
}
