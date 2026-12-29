import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import DashboardScreen from './DashboardScreen.vue'
import { useBiEditorStore } from '@/stores/bi-editor'
import type { ComponentInstance } from '@/views/bi-editor/types'

// 渲染器内部依赖较多，测试只关注布局几何
vi.mock('@/views/bi-editor/components/canvas/ComponentRenderer.vue', () => ({
  default: { name: 'ComponentRenderer', template: '<div class="comp-stub" />' },
}))

class MockResizeObserver {
  static instances: MockResizeObserver[] = []
  private callback: ResizeObserverCallback
  constructor(callback: ResizeObserverCallback) {
    this.callback = callback
    MockResizeObserver.instances.push(this)
  }
  observe() {
    // 测试中手动调用 trigger 模拟尺寸变化
  }
  disconnect() {
    // 无需额外清理
  }
  trigger(width: number) {
    this.callback(
      [{ contentRect: { width } } as ResizeObserverEntry],
      this as unknown as ResizeObserver,
    )
  }
}

function makeComp(partial: Partial<ComponentInstance> & { id: string }): ComponentInstance {
  return {
    type: 'bar-chart',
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

describe('DashboardScreen 12 栅格流式渲染', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    MockResizeObserver.instances = []
    vi.stubGlobal('ResizeObserver', MockResizeObserver)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('桌面宽度下同排组件并排铺开', async () => {
    const store = useBiEditorStore()
    store.components = [
      makeComp({ id: 'a', grid: { col: 0, span: 6, y: 0 } }),
      makeComp({ id: 'b', grid: { col: 6, span: 6, y: 0 } }),
    ]
    const wrapper = mount(DashboardScreen)
    MockResizeObserver.instances[0].trigger(1200)
    await nextTick()

    const items = wrapper.findAll('.dashboard-comp')
    expect(items).toHaveLength(2)
    expect(items[0].attributes('style')).toContain('top: 0px')
    expect(items[1].attributes('style')).toContain('top: 0px')
    expect(items[0].attributes('style')).toContain('width: 592px')
    expect(items[1].attributes('style')).toContain('left: 608px')
  })

  it('390px 窄屏下自动单列铺满并纵向堆叠', async () => {
    const store = useBiEditorStore()
    store.components = [
      makeComp({ id: 'a', grid: { col: 0, span: 6, y: 0 } }),
      makeComp({ id: 'b', grid: { col: 6, span: 6, y: 0 } }),
    ]
    const wrapper = mount(DashboardScreen)
    MockResizeObserver.instances[0].trigger(390)
    await nextTick()

    const items = wrapper.findAll('.dashboard-comp')
    expect(items).toHaveLength(2)
    for (const item of items) {
      expect(item.attributes('style')).toContain('left: 0px')
      expect(item.attributes('style')).toContain('width: 390px')
    }
    expect(items[0].attributes('style')).toContain('top: 0px')
    expect(items[1].attributes('style')).toContain('top: 216px')
  })
})
