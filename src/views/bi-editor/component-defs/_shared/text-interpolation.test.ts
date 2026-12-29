import { describe, expect, it } from 'vitest'
import { interpolateText, resolvePlaceholderValue } from './text-interpolation'

describe('resolvePlaceholderValue', () => {
  it('优先读取全局筛选器值', () => {
    expect(resolvePlaceholderValue('城市', { globalFilters: { 城市: '杭州' } })).toBe('杭州')
  })

  it('全局筛选器为空串时回退到联动值', () => {
    expect(
      resolvePlaceholderValue('城市', {
        globalFilters: { 城市: '' },
        linkFilters: [{ sourceId: 'c1', field: '城市', value: '上海' }],
      }),
    ).toBe('上海')
  })

  it('同一字段多条联动时以最后点击的为准', () => {
    expect(
      resolvePlaceholderValue('城市', {
        linkFilters: [
          { sourceId: 'c1', field: '城市', value: '杭州' },
          { sourceId: 'c2', field: '城市', value: '成都' },
        ],
      }),
    ).toBe('成都')
  })

  it('未命中返回 null，空字段名返回 null', () => {
    expect(resolvePlaceholderValue('城市', {})).toBeNull()
    expect(resolvePlaceholderValue('   ', {})).toBeNull()
  })
})

describe('interpolateText', () => {
  it('无占位符时原样返回', () => {
    expect(interpolateText('销售看板', {})).toBe('销售看板')
  })

  it('替换单个占位符并容忍前后空格', () => {
    expect(interpolateText('销售 · {{ 城市 }}', { globalFilters: { 城市: '杭州' } })).toBe(
      '销售 · 杭州',
    )
  })

  it('支持多个占位符与数字值', () => {
    expect(
      interpolateText('{{城市}} 销售额 {{销售额}}', {
        globalFilters: { 城市: '杭州', 销售额: 1280 },
      }),
    ).toBe('杭州 销售额 1280')
  })

  it('支持日期区间筛选字段（_start / _end）', () => {
    expect(
      interpolateText('{{日期_start}} ~ {{日期_end}}', {
        globalFilters: { 日期_start: '2026-01-01', 日期_end: '2026-01-31' },
      }),
    ).toBe('2026-01-01 ~ 2026-01-31')
  })

  it('未命中变量默认替换为空串，可自定义 fallback', () => {
    expect(interpolateText('销售 · {{城市}}', {})).toBe('销售 · ')
    expect(interpolateText('销售 · {{城市}}', { fallback: '-' })).toBe('销售 · -')
  })

  it('空模板返回空串，仅匹配成对的最内层花括号', () => {
    expect(interpolateText('', { globalFilters: { 城市: '杭州' } })).toBe('')
    // 外层 {{城市...}} 不是合法占位符，仅内层 {{区}} 被替换（未命中 → 空串）
    expect(interpolateText('{{城市{{区}}}}', { globalFilters: { 城市: '杭州' } })).toBe(
      '{{城市}}',
    )
  })
})
