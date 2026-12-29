import { describe, it, expect } from 'vitest'
import type { ComponentInstance } from '@/views/bi-editor/types'
import {
  DEFAULT_GRID_CONFIG,
  applyGridToComponents,
  computeColumnStep,
  isMobileGridWidth,
  normalizePlacement,
  packGrid,
  packMobileGrid,
  placementToRect,
  rectToGridPlacement,
  resolveGridConfig,
} from './grid-layout'

const CANVAS_WIDTH = 1920

function makeComp(partial: Partial<ComponentInstance> & { id: string }): ComponentInstance {
  return {
    type: 'text',
    name: partial.id,
    x: 0,
    y: 0,
    width: 400,
    height: 200,
    zIndex: 1,
    visible: true,
    locked: false,
    props: {},
    style: {},
    dataSource: { datasetId: null },
    dataConfig: {},
    ...partial,
  } as ComponentInstance
}

describe('grid-layout 基础换算', () => {
  it('默认 12 列 / 16px 间距, 非法配置被修正', () => {
    expect(resolveGridConfig(undefined)).toEqual(DEFAULT_GRID_CONFIG)
    expect(resolveGridConfig({ columns: 0, gap: -5, padding: -1 })).toEqual({
      columns: 1,
      gap: 0,
      padding: 0,
    })
    expect(resolveGridConfig({ columns: 100 }).columns).toBe(24)
  })

  it('像素与栅格定位可往返换算', () => {
    const placement = { col: 3, span: 6, y: 120 }
    const rect = placementToRect(placement, 300, CANVAS_WIDTH)
    expect(rectToGridPlacement(rect.x, rect.width, rect.y, CANVAS_WIDTH)).toEqual(placement)
  })

  it('越界列/跨列会被收敛到合法范围', () => {
    expect(normalizePlacement({ col: 10, span: 6, y: -20 }, resolveGridConfig())).toEqual({
      col: 10,
      span: 2,
      y: 0,
    })
  })
})

describe('packGrid 流式打包', () => {
  it('同一行左右并排的组件不会被下推', () => {
    const packed = packGrid(
      [
        { id: 'a', grid: { col: 0, span: 6, y: 0 }, height: 300 },
        { id: 'b', grid: { col: 6, span: 6, y: 0 }, height: 300 },
      ],
      CANVAS_WIDTH,
    )
    expect(packed.byId.get('a')!.y).toBe(0)
    expect(packed.byId.get('b')!.y).toBe(0)
    expect(packed.contentHeight).toBe(300)
  })

  it('列区间重叠时按顺序下推', () => {
    const packed = packGrid(
      [
        { id: 'a', grid: { col: 0, span: 12, y: 0 }, height: 300 },
        { id: 'b', grid: { col: 0, span: 12, y: 100 }, height: 200 },
      ],
      CANVAS_WIDTH,
    )
    expect(packed.byId.get('a')!.y).toBe(0)
    expect(packed.byId.get('b')!.y).toBe(300)
    expect(packed.contentHeight).toBe(500)
  })

  it('不同列的纵向重叠不触发下推', () => {
    const packed = packGrid(
      [
        { id: 'a', grid: { col: 0, span: 6, y: 0 }, height: 300 },
        { id: 'b', grid: { col: 6, span: 6, y: 100 }, height: 200 },
      ],
      CANVAS_WIDTH,
    )
    expect(packed.byId.get('b')!.y).toBe(100)
  })
})

describe('applyGridToComponents 迁移与幂等', () => {
  it('老看板按像素位置自动换算为栅格并写回像素', () => {
    const comps = [
      makeComp({ id: 'a', x: 0, y: 0, width: 800, height: 300 }),
      makeComp({ id: 'b', x: 960, y: 0, width: 960, height: 300 }),
    ]
    const first = applyGridToComponents(comps, CANVAS_WIDTH)
    expect(first.components[0].grid).toBeTruthy()
    expect(first.components[1].grid!.col).toBe(6)
    expect(first.components[1].grid!.y).toBe(0)
    expect(first.contentHeight).toBe(300)

    const second = applyGridToComponents(first.components, CANVAS_WIDTH)
    expect(second.components.map((c) => ({ x: c.x, y: c.y, w: c.width }))).toEqual(
      first.components.map((c) => ({ x: c.x, y: c.y, w: c.width })),
    )
  })

  it('重叠组件被下推后再次打包保持稳定', () => {
    const comps = [
      makeComp({ id: 'a', x: 0, y: 0, width: 1920, height: 300 }),
      makeComp({ id: 'b', x: 0, y: 100, width: 1920, height: 200 }),
    ]
    const first = applyGridToComponents(comps, CANVAS_WIDTH)
    expect(first.components[1].y).toBe(300)
    const second = applyGridToComponents(first.components, CANVAS_WIDTH)
    expect(second.components[1].y).toBe(300)
  })
})

describe('packMobileGrid 移动端单列', () => {
  it('所有组件铺满宽度并按 y 顺序堆叠', () => {
    const packed = packMobileGrid(
      [
        { id: 'b', grid: { col: 6, span: 6, y: 200 }, height: 100 },
        { id: 'a', grid: { col: 0, span: 6, y: 0 }, height: 100 },
      ],
      390,
    )
    expect(packed.rects.map((r) => r.id)).toEqual(['a', 'b'])
    expect(packed.byId.get('a')!.x).toBe(0)
    expect(packed.byId.get('a')!.width).toBe(390)
    expect(packed.byId.get('b')!.y).toBe(116)
    expect(packed.contentHeight).toBe(216)
  })

  it('移动端断点判定', () => {
    expect(isMobileGridWidth(390)).toBe(true)
    expect(isMobileGridWidth(768)).toBe(false)
    expect(isMobileGridWidth(0)).toBe(false)
  })
})

describe('computeColumnStep', () => {
  it('列步长随容器宽度变化', () => {
    const wide = computeColumnStep(1920, DEFAULT_GRID_CONFIG)
    const narrow = computeColumnStep(960, DEFAULT_GRID_CONFIG)
    expect(narrow).toBeLessThan(wide)
    expect(narrow).toBeCloseTo((960 - 11 * 16) / 12 + 16, 5)
  })
})
