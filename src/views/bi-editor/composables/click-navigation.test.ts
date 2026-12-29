import { describe, it, expect } from 'vitest'
import {
  buildDashboardQuery,
  decodeLinkagePayload,
  encodeLinkagePayload,
  interpolateClickUrl,
  resolveClickNavigation,
} from './click-navigation'

describe('interpolateClickUrl', () => {
  it('替换 value / field / name 并 URI 编码', () => {
    expect(
      interpolateClickUrl('https://example.com/detail?region={value}&field={field}&from={name}', {
        value: '华 东',
        field: 'region',
        componentName: '销售趋势',
      }),
    ).toBe(
      'https://example.com/detail?region=%E5%8D%8E%20%E4%B8%9C&field=region&from=%E9%94%80%E5%94%AE%E8%B6%8B%E5%8A%BF',
    )
  })

  it('缺少对应值时保留占位符，不替换为空串', () => {
    expect(interpolateClickUrl('https://example.com?x={value}', {})).toBe(
      'https://example.com?x={value}',
    )
  })

  it('空模板返回空串', () => {
    expect(interpolateClickUrl('   ', { value: '1' })).toBe('')
  })
})

describe('buildDashboardQuery / decodeLinkagePayload', () => {
  it('点击值与原联动筛选合并，按字段去重且点击值优先', () => {
    const query = buildDashboardQuery({
      field: 'region',
      value: '华东',
      componentName: '销售',
      linkFilters: [
        { sourceId: 'a', sourceName: '旧', field: 'region', value: '华南' },
        { sourceId: 'b', field: 'city', value: '上海' },
      ],
    })
    const decoded = decodeLinkagePayload(query.linkage)
    expect(decoded.map((item) => [item.field, item.value])).toEqual([
      ['region', '华东'],
      ['city', '上海'],
    ])
  })

  it('无筛选时不生成 linkage 参数', () => {
    expect(buildDashboardQuery({})).toEqual({})
  })

  it('非法 / 篡改的载荷返回空数组', () => {
    expect(decodeLinkagePayload('not-base64')).toEqual([])
    expect(decodeLinkagePayload('')).toEqual([])
    expect(decodeLinkagePayload(null)).toEqual([])
    const invalidShape = btoa(JSON.stringify({ v: 2, filters: [] }))
    expect(decodeLinkagePayload(invalidShape)).toEqual([])
  })

  it('过滤结构不完整的条目', () => {
    // 故意构造非法条目（encodeLinkagePayload 不做校验，仅负责编码）
    const raw = encodeLinkagePayload([
      { field: 'region', value: '华东' },
      { field: '', value: 'x' },
      { field: 'city', value: null },
      { field: 'amount', value: 12 },
    ] as never)
    expect(decodeLinkagePayload(raw)).toEqual([
      { sourceId: '__jump__', sourceName: undefined, field: 'region', value: '华东' },
      { sourceId: '__jump__', sourceName: undefined, field: 'amount', value: '12' },
    ])
  })
})

describe('resolveClickNavigation', () => {
  const ctx = { field: 'region', value: '华东', componentName: '销售' }

  it('url 行为返回外链与打开方式', () => {
    expect(
      resolveClickNavigation(
        'url',
        { clickUrl: 'https://example.com?r={value}', clickOpenMode: '_self' },
        ctx,
      ),
    ).toEqual({
      type: 'external',
      url: 'https://example.com?r=%E5%8D%8E%E4%B8%9C',
      openMode: '_self',
    })
  })

  it('url 为空返回 null', () => {
    expect(resolveClickNavigation('url', { clickUrl: '' }, ctx)).toBeNull()
  })

  it('dashboard 行为返回目标看板与联动 query，默认新标签页', () => {
    const nav = resolveClickNavigation('dashboard', { targetDashboardId: '8' }, ctx)
    expect(nav?.type).toBe('dashboard')
    if (nav?.type === 'dashboard') {
      expect(nav.dashboardId).toBe(8)
      expect(nav.openMode).toBe('_blank')
      expect(decodeLinkagePayload(nav.query.linkage)).toHaveLength(1)
    }
  })

  it('dashboard 目标非法返回 null', () => {
    expect(resolveClickNavigation('dashboard', { targetDashboardId: 0 }, ctx)).toBeNull()
    expect(resolveClickNavigation('dashboard', { targetDashboardId: 'abc' }, ctx)).toBeNull()
  })

  it('其他行为返回 null', () => {
    expect(resolveClickNavigation('auto', {}, ctx)).toBeNull()
    expect(resolveClickNavigation('detail', {}, ctx)).toBeNull()
  })
})
