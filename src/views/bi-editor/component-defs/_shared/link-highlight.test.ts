import { describe, expect, it } from 'vitest'
import type { ECOption } from './echarts-config'
import { applyLinkHighlight, LINK_DIM_OPACITY } from './link-highlight'

function makeBarOption(): ECOption {
  return {
    xAxis: { type: 'category', data: ['一月', '二月', '三月'] },
    series: [
      { name: '销售额', type: 'bar', data: [10, 20, 30] },
      { name: '利润', type: 'bar', data: [1, 2, 3] },
    ],
  } as unknown as ECOption
}

function seriesOf(option: ECOption): Array<Record<string, unknown>> {
  return option.series as unknown as Array<Record<string, unknown>>
}

describe('applyLinkHighlight', () => {
  it('类目轴图表：命中项保持原值，其余数据项降低透明度', () => {
    const option = makeBarOption()

    const result = applyLinkHighlight(option, '二月')

    const [sales, profit] = seriesOf(result)
    expect(sales.data).toEqual([
      { value: 10, itemStyle: { opacity: LINK_DIM_OPACITY } },
      20,
      { value: 30, itemStyle: { opacity: LINK_DIM_OPACITY } },
    ])
    expect(profit.data).toEqual([
      { value: 1, itemStyle: { opacity: LINK_DIM_OPACITY } },
      2,
      { value: 3, itemStyle: { opacity: LINK_DIM_OPACITY } },
    ])
  })

  it('没有任何数据项命中时原样返回，避免整图被压暗', () => {
    const option = makeBarOption()
    expect(applyLinkHighlight(option, '不存在')).toBe(option)
  })

  it('联动值为空时原样返回', () => {
    const option = makeBarOption()
    expect(applyLinkHighlight(option, null)).toBe(option)
    expect(applyLinkHighlight(option, '')).toBe(option)
  })

  it('不修改传入的原始 option（便于取消联动后恢复）', () => {
    const option = makeBarOption()
    const originalData = seriesOf(option)[0].data as number[]

    applyLinkHighlight(option, '二月')

    expect(originalData).toEqual([10, 20, 30])
  })

  it('饼图等对象数据项按 name 匹配，并保留已有的 itemStyle', () => {
    const option = {
      series: [
        {
          type: 'pie',
          data: [
            { name: '华东', value: 30, itemStyle: { color: '#ff0000' } },
            { name: '华南', value: 20 },
          ],
        },
      ],
    } as unknown as ECOption

    const result = applyLinkHighlight(option, '华南')

    expect(seriesOf(result)[0].data).toEqual([
      {
        name: '华东',
        value: 30,
        itemStyle: { color: '#ff0000', opacity: LINK_DIM_OPACITY },
      },
      { name: '华南', value: 20 },
    ])
  })

  it('散点图按坐标数组的第一个分量匹配', () => {
    const option = {
      xAxis: {},
      series: [{ type: 'scatter', data: [[1, 2], [3, 4]] }],
    } as unknown as ECOption

    const result = applyLinkHighlight(option, '1')

    expect(seriesOf(result)[0].data).toEqual([
      [1, 2],
      { value: [3, 4], itemStyle: { opacity: LINK_DIM_OPACITY } },
    ])
  })

  it('series 为单个对象而非数组时保持原结构', () => {
    const option = {
      xAxis: { data: ['一月', '二月'] },
      series: { type: 'bar', data: [10, 20] },
    } as unknown as ECOption

    const result = applyLinkHighlight(option, '二月')

    expect(Array.isArray(result.series)).toBe(false)
    expect((result.series as unknown as Record<string, unknown>).data).toEqual([
      { value: 10, itemStyle: { opacity: LINK_DIM_OPACITY } },
      20,
    ])
  })

  it('横向柱状图使用 yAxis 类目', () => {
    const option = {
      yAxis: { type: 'category', data: ['甲', '乙'] },
      series: [{ type: 'bar', data: [5, 6] }],
    } as unknown as ECOption

    const result = applyLinkHighlight(option, '乙')

    expect(seriesOf(result)[0].data).toEqual([
      { value: 5, itemStyle: { opacity: LINK_DIM_OPACITY } },
      6,
    ])
  })
})
