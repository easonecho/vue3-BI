import { describe, expect, it } from 'vitest'
import {
  applyChartFilters,
  chartFilterToRowCondition,
  normalizeChartFilters,
  splitChartFilters,
} from './chart-filters'

describe('normalizeChartFilters', () => {
  it('丢弃非法项 (缺字段/未知操作符/缺值)', () => {
    expect(
      normalizeChartFilters([
        { id: '1', field: '', operator: 'eq', value: 'x' },
        { id: '2', field: 'a', operator: 'bogus', value: 'x' },
        { id: '3', field: 'a', operator: 'eq' },
        { id: '4', field: 'a', operator: 'isNull' },
      ]),
    ).toEqual([{ id: '4', field: 'a', operator: 'isNull' }])
  })

  it('区间接受 [start,end] 数组或逗号分隔字符串, 全空丢弃', () => {
    expect(
      normalizeChartFilters([
        { id: 'a', field: 'date', operator: 'between', value: ['2024-01-01', '2024-06-30'] },
        { id: 'b', field: 'date', operator: 'between', value: '2024-01-01,2024-06-30' },
        { id: 'c', field: 'date', operator: 'between', value: '' },
      ]),
    ).toEqual([
      { id: 'a', field: 'date', operator: 'between', value: ['2024-01-01', '2024-06-30'] },
      { id: 'b', field: 'date', operator: 'between', value: ['2024-01-01', '2024-06-30'] },
    ])
  })

  it('多选接受数组或逗号分隔字符串', () => {
    expect(
      normalizeChartFilters([{ id: 'x', field: 'region', operator: 'in', value: '华东,华南' }]),
    ).toEqual([{ id: 'x', field: 'region', operator: 'in', value: ['华东', '华南'] }])
    expect(
      normalizeChartFilters([{ id: 'y', field: 'region', operator: 'notIn', value: ['华东'] }]),
    ).toEqual([{ id: 'y', field: 'region', operator: 'notIn', value: ['华东'] }])
  })

  it('非数组输入返回空数组', () => {
    expect(normalizeChartFilters(undefined)).toEqual([])
    expect(normalizeChartFilters('x')).toEqual([])
    expect(normalizeChartFilters({})).toEqual([])
  })
})

describe('splitChartFilters', () => {
  it('维度条件进入 pushdown, 度量条件留在 local', () => {
    const filters = normalizeChartFilters([
      { id: '1', field: 'region', operator: 'eq', value: '华东' },
      { id: '2', field: 'sales', operator: 'gt', value: 100 },
    ])
    const { pushdown, local } = splitChartFilters(filters, ['sales'])
    expect(pushdown).toEqual([{ field: 'region', operator: 'eq', value: '华东' }])
    expect(local).toEqual([{ id: '2', field: 'sales', operator: 'gt', value: 100 }])
  })

  it('非法字段名不下发服务端', () => {
    const filters = normalizeChartFilters([{ id: '1', field: 'a b', operator: 'eq', value: 'x' }])
    const { pushdown } = splitChartFilters(filters, [])
    expect(pushdown).toEqual([])
  })
})

describe('applyChartFilters', () => {
  const rows = [
    { region: '华东', sales: 300, date: '2024-03-01' },
    { region: '华南', sales: 120, date: '2024-05-10' },
    { region: '华北', sales: 80, date: '2024-01-20' },
    { region: '华东', sales: null, date: '2024-02-01' },
  ]

  it('eq/ne 按数值或字符串比较', () => {
    expect(applyChartFilters(rows, [{ id: '1', field: 'region', operator: 'eq', value: '华东' }]))
      .toHaveLength(2)
    expect(applyChartFilters(rows, [{ id: '1', field: 'sales', operator: 'ne', value: 300 }]))
      .toHaveLength(3)
  })

  it('gt/gte/lt/lte 数值比较', () => {
    expect(
      applyChartFilters(rows, [{ id: '1', field: 'sales', operator: 'gt', value: 100 }]),
    ).toHaveLength(2)
    expect(
      applyChartFilters(rows, [{ id: '1', field: 'sales', operator: 'lte', value: 120 }]),
    ).toHaveLength(2)
  })

  it('between 时间区间 (字符串 ISO 日期有序)', () => {
    const filtered = applyChartFilters(rows, [
      { id: '1', field: 'date', operator: 'between', value: ['2024-02-01', '2024-04-30'] },
    ])
    expect(filtered).toHaveLength(2)
  })

  it('between 半开区间: 只有下界/只有上界', () => {
    expect(
      applyChartFilters(rows, [{ id: '1', field: 'date', operator: 'between', value: ['2024-03-01'] }]),
    ).toHaveLength(2)
    expect(
      applyChartFilters(rows, [{ id: '1', field: 'date', operator: 'between', value: ['2024-02-01'] }]),
    ).toHaveLength(3)
  })

  it('in/notIn/like 多值与包含', () => {
    expect(
      applyChartFilters(rows, [
        { id: '1', field: 'region', operator: 'in', value: ['华东', '华南'] },
      ]),
    ).toHaveLength(3)
    expect(
      applyChartFilters(rows, [{ id: '1', field: 'region', operator: 'notIn', value: ['华东'] }]),
    ).toHaveLength(2)
    expect(applyChartFilters(rows, [{ id: '1', field: 'region', operator: 'like', value: '华' }]))
      .toHaveLength(4)
  })

  it('isNull/notNull', () => {
    expect(applyChartFilters(rows, [{ id: '1', field: 'sales', operator: 'isNull' }])).toHaveLength(1)
    expect(applyChartFilters(rows, [{ id: '1', field: 'sales', operator: 'notNull' }])).toHaveLength(3)
  })

  it('字段缺失时忽略该条件', () => {
    expect(
      applyChartFilters(rows, [{ id: '1', field: 'not_exist', operator: 'eq', value: 'x' }]),
    ).toHaveLength(4)
  })

  it('多条条件 AND 组合', () => {
    expect(
      applyChartFilters(rows, [
        { id: '1', field: 'region', operator: 'eq', value: '华东' },
        { id: '2', field: 'sales', operator: 'gt', value: 100 },
      ]),
    ).toHaveLength(1)
  })

  it('chartFilterToRowCondition 无值操作符不带 value', () => {
    const condition = chartFilterToRowCondition({ id: '1', field: 'sales', operator: 'notNull' })
    expect(condition).toEqual({ field: 'sales', operator: 'notNull' })
  })
})
