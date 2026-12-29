import { describe, expect, it } from 'vitest'
import { collectConfigFieldNames, remapDataConfig } from './dataset-remap'

describe('collectConfigFieldNames', () => {
  it('收集单值/数组/过滤器字段', () => {
    const names = collectConfigFieldNames({
      categoryField: 'region',
      valueFields: ['sales', 'profit'],
      filters: [{ id: '1', field: 'date', operator: 'between', value: [] }],
      aggregate: 'sum',
    })
    expect(names).toEqual(['region', 'sales', 'profit', 'date'])
  })
})

describe('remapDataConfig', () => {
  const config = {
    categoryField: 'region',
    valueFields: ['sales', 'profit'],
    valueField: 'sales',
    filters: [
      { id: '1', field: 'date', operator: 'between', value: ['2024-01-01'] },
      { id: '2', field: 'gone', operator: 'eq', value: 'x' },
    ],
    aggregate: 'sum',
  }

  it('新数据集同名字段保留, 其余丢弃', () => {
    const next = remapDataConfig(config, ['region', 'sales', 'date'])
    expect(next.categoryField).toBe('region')
    expect(next.valueFields).toEqual(['sales'])
    expect(next.valueField).toBe('sales')
    expect(next.aggregate).toBe('sum')
    expect(next.filters).toEqual([config.filters[0]])
  })

  it('全部不匹配时清空字段映射但保留非字段配置', () => {
    const next = remapDataConfig(config, ['other_a', 'other_b'])
    expect(next.categoryField).toBeUndefined()
    expect(next.valueFields).toEqual([])
    expect(next.valueField).toBeUndefined()
    expect(next.filters).toEqual([])
    expect(next.aggregate).toBe('sum')
  })
})
