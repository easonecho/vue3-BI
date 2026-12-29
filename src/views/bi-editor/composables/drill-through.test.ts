import { describe, it, expect } from 'vitest'
import { buildDetailFilters, resolveChartClickIntent, summarizeDetailFilters } from './drill-through'

describe('buildDetailFilters', () => {
  it('无任何过滤条件时返回空数组', () => {
    expect(buildDetailFilters({})).toEqual([])
  })

  it('全局筛选: 单值转 eq, 逗号分隔转 in, 日期区间转 between', () => {
    const filters = buildDetailFilters({
      globalFilters: {
        region: '华东',
        city: '上海,北京',
        date_start: '2026-01-01',
        date_end: '2026-03-31',
      },
    })
    expect(filters).toEqual([
      { field: 'region', operator: 'eq', value: '华东' },
      { field: 'city', operator: 'in', value: ['上海', '北京'] },
      { field: 'date', operator: 'between', value: ['2026-01-01', '2026-03-31'] },
    ])
  })

  it('联动筛选保留当前组件作为源的条目 (图表查询会排除, 明细不能排除)', () => {
    const filters = buildDetailFilters({
      linkFilters: [
        { sourceId: 'bar-1', field: 'region', value: '华东' },
        { sourceId: 'pie-1', field: 'city', value: '上海' },
      ],
    })
    expect(filters).toEqual([
      { field: 'region', operator: 'eq', value: '华东' },
      { field: 'city', operator: 'eq', value: '上海' },
    ])
  })

  it('配置联动字段映射后明细使用当前图表的字段名', () => {
    const filters = buildDetailFilters({
      linkFilters: [{ sourceId: 'bar-1', field: 'region', value: '华东' }],
      linkFieldMap: { region: 'area_name' },
    })
    expect(filters).toEqual([{ field: 'area_name', operator: 'eq', value: '华东' }])
  })

  it('钻取栈逐层等值过滤', () => {
    const filters = buildDetailFilters({
      drillFilters: [
        { field: 'region', value: '华东' },
        { field: 'city', value: '上海' },
      ],
    })
    expect(filters).toEqual([
      { field: 'region', operator: 'eq', value: '华东' },
      { field: 'city', operator: 'eq', value: '上海' },
    ])
  })

  it('额外点击项维度值追加 eq 条件', () => {
    const filters = buildDetailFilters({
      field: 'category',
      value: '手机',
      globalFilters: { region: '华东' },
    })
    expect(filters).toEqual([
      { field: 'region', operator: 'eq', value: '华东' },
      { field: 'category', operator: 'eq', value: '手机' },
    ])
  })

  it('空 field / 空 value 不追加点击条件', () => {
    for (const ctx of [
      { field: '', value: '手机' },
      { field: 'category', value: '' },
      { field: 'category', value: null },
      { field: undefined, value: '手机' },
    ]) {
      expect(buildDetailFilters(ctx)).toEqual([])
    }
  })

  it('重复条件去重 (全局筛选与联动同字段同值)', () => {
    const filters = buildDetailFilters({
      globalFilters: { region: '华东' },
      linkFilters: [{ sourceId: 'bar-1', field: 'region', value: '华东' }],
      drillFilters: [{ field: 'region', value: '华东' }],
    })
    expect(filters).toEqual([{ field: 'region', operator: 'eq', value: '华东' }])
  })
})

describe('resolveChartClickIntent', () => {
  it('配置「打开明细」时优先返回 detail，并带点击项维度值', () => {
    expect(
      resolveChartClickIntent({
        clickAction: 'detail',
        field: 'region',
        value: '华东',
        drillFields: ['city'],
      }),
    ).toEqual({ type: 'detail', field: 'region', value: '华东' })
  })

  it('配置下钻字段且未到最后一层时返回 drill', () => {
    expect(
      resolveChartClickIntent({ field: 'region', value: '华东', drillFields: ['city'], drillDepth: 0 }),
    ).toEqual({ type: 'drill', field: 'region', value: '华东' })
  })

  it('下钻已到最后一层时不下钻也不再联动', () => {
    expect(
      resolveChartClickIntent({
        field: 'city',
        value: '上海',
        drillFields: ['city'],
        drillDepth: 1,
      }),
    ).toEqual({ type: 'none' })
  })

  it('默认行为返回联动', () => {
    expect(resolveChartClickIntent({ field: 'region', value: '华东' })).toEqual({
      type: 'link',
      field: 'region',
      value: '华东',
    })
  })

  it('缺维度字段或空值时返回 none', () => {
    expect(resolveChartClickIntent({ value: '华东' })).toEqual({ type: 'none' })
    expect(resolveChartClickIntent({ field: 'region' })).toEqual({ type: 'none' })
    expect(resolveChartClickIntent({ field: 'region', value: '' })).toEqual({ type: 'none' })
    expect(resolveChartClickIntent({ field: 'region', value: null })).toEqual({ type: 'none' })
  })

  it('配置「打开链接」且 URL 非空时返回 url，优先于下钻', () => {
    expect(
      resolveChartClickIntent({
        clickAction: 'url',
        clickUrl: 'https://example.com/detail?id={value}',
        field: 'region',
        value: '华东',
        drillFields: ['city'],
      }),
    ).toEqual({ type: 'url', field: 'region', value: '华东' })
  })

  it('「打开链接」缺少 URL 时返回 none', () => {
    expect(
      resolveChartClickIntent({ clickAction: 'url', clickUrl: '  ', field: 'region', value: '华东' }),
    ).toEqual({ type: 'none' })
  })

  it('配置「打开看板」且目标 ID 合法时返回 dashboard', () => {
    expect(
      resolveChartClickIntent({
        clickAction: 'dashboard',
        targetDashboardId: 12,
        field: 'region',
        value: '华东',
      }),
    ).toEqual({ type: 'dashboard', field: 'region', value: '华东' })
  })

  it('「打开看板」目标 ID 非法时返回 none', () => {
    expect(
      resolveChartClickIntent({
        clickAction: 'dashboard',
        targetDashboardId: 0,
        field: 'region',
        value: '华东',
      }),
    ).toEqual({ type: 'none' })
  })

  it('数字 0 视为有效点击值', () => {
    expect(resolveChartClickIntent({ field: 'month', value: 0 })).toEqual({
      type: 'link',
      field: 'month',
      value: '0',
    })
  })
})

describe('summarizeDetailFilters', () => {
  it('输出等值 / 多选 / 区间可读标签', () => {
    const labels = summarizeDetailFilters([
      { field: 'region', operator: 'eq', value: '华东' },
      { field: 'city', operator: 'in', value: ['上海', '北京'] },
      { field: 'date', operator: 'between', value: ['2026-01-01', '2026-03-31'] },
      { field: 'memo', operator: 'isNull' },
    ])
    expect(labels).toEqual([
      'region = 华东',
      'city 包含 (上海, 北京)',
      'date 区间 2026-01-01 ~ 2026-03-31',
      'memo 为空',
    ])
  })

  it('未知操作符原样输出', () => {
    expect(
      summarizeDetailFilters([
        { field: 'amount', operator: 'unknown' as never, value: 100 },
      ]),
    ).toEqual(['amount unknown 100'])
  })
})
