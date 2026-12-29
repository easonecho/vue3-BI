import { describe, expect, it } from 'vitest'
import {
  collectCandidatesInside,
  hiddenComponentIds,
  normalizePages,
  resolveActivePage,
} from './tab-container'

describe('normalizePages', () => {
  it('丢弃非法项并补全缺省字段', () => {
    const pages = normalizePages([
      { id: 'p1', name: '概览', componentIds: ['a', 'b'] },
      { name: '', componentIds: 'x' },
      null,
    ])
    expect(pages).toEqual([
      { id: 'p1', name: '概览', componentIds: ['a', 'b'] },
      { id: 'page_2', name: '页签 2', componentIds: [] },
    ])
  })

  it('非数组输入返回空', () => {
    expect(normalizePages(undefined)).toEqual([])
    expect(normalizePages({})).toEqual([])
  })
})

describe('resolveActivePage', () => {
  const pages = normalizePages([
    { id: 'p1', name: 'A', componentIds: [] },
    { id: 'p2', name: 'B', componentIds: [] },
  ])

  it('合法 id 原样返回', () => {
    expect(resolveActivePage(pages, 'p2')).toBe('p2')
  })

  it('非法/缺失回退到第一页', () => {
    expect(resolveActivePage(pages, 'bad')).toBe('p1')
    expect(resolveActivePage(pages, undefined)).toBe('p1')
  })

  it('无页签返回 null', () => {
    expect(resolveActivePage([], 'p1')).toBeNull()
  })
})

describe('hiddenComponentIds', () => {
  const container = {
    id: 'tab1',
    type: 'tab-container',
    x: 0,
    y: 0,
    width: 800,
    height: 600,
    props: {
      pages: [
        { id: 'p1', name: 'A', componentIds: ['c1'] },
        { id: 'p2', name: 'B', componentIds: ['c2'] },
      ],
      activePage: 'p2',
    },
  }
  const c1 = { id: 'c1', type: 'bar-chart', x: 10, y: 10, width: 100, height: 100 }
  const c2 = { id: 'c2', type: 'line-chart', x: 10, y: 10, width: 100, height: 100 }
  const free = { id: 'free', type: 'text', x: 900, y: 700, width: 50, height: 50 }

  it('非当前页的归属组件被隐藏, 当前页与未归属组件不受影响', () => {
    const hidden = hiddenComponentIds([container, c1, c2, free])
    expect(hidden.has('c1')).toBe(true)
    expect(hidden.has('c2')).toBe(false)
    expect(hidden.has('free')).toBe(false)
  })

  it('无页签的容器不影响任何组件', () => {
    const empty = { ...container, props: { pages: [], activePage: '' } }
    expect(hiddenComponentIds([empty, c1, c2]).size).toBe(0)
  })
})

describe('collectCandidatesInside', () => {
  const container = { id: 'tab1', type: 'tab-container', x: 0, y: 0, width: 800, height: 600 }
  const inside = { id: 'c1', type: 'bar-chart', x: 10, y: 10, width: 100, height: 100 }
  const partiallyOutside = { id: 'c2', type: 'bar-chart', x: 750, y: 10, width: 100, height: 100 }
  const otherContainer = { id: 'tab2', type: 'tab-container', x: 10, y: 10, width: 100, height: 100 }

  it('只收集完全落在容器内的非容器组件', () => {
    expect(collectCandidatesInside(container, [container, inside, partiallyOutside, otherContainer])).toEqual([
      'c1',
    ])
  })
})
