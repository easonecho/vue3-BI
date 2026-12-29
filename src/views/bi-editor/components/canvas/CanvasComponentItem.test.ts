import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import CanvasComponentItem from './CanvasComponentItem.vue'

/**
 * 🔑 画布组件的可访问性契约：
 *   - 编辑器模式下暴露 listbox option 语义（role/aria-selected/aria-label/tabindex）
 *   - Enter / 空格 等价于点击选中
 *   - 只读模式（预览/大屏）不进入 Tab 焦点链
 */

const comp = {
  id: 'c1',
  name: '柱状图',
  x: 10,
  y: 20,
  width: 320,
  height: 200,
  zIndex: 1,
  visible: true,
  locked: false,
  type: 'bar-chart',
  props: {},
  style: {},
  dataSource: { datasetId: null },
  dataConfig: {},
}

let pinia: ReturnType<typeof createPinia>

function mountItem(props: Record<string, unknown> = {}, innerHtml = '') {
  return mount(CanvasComponentItem, {
    props: {
      comp,
      selectedId: null,
      multiSelected: false,
      resizeHandles: [],
      belongsToSelectedGroup: false,
      ...props,
    } as never,
    global: {
      plugins: [pinia],
      stubs: {
        ComponentRenderer: {
          name: 'ComponentRenderer',
          template: `<div class="renderer-stub">${innerHtml}</div>`,
        },
      },
    },
  })
}

beforeEach(() => {
  pinia = createPinia()
  setActivePinia(pinia)
})

describe('CanvasComponentItem 可访问性', () => {
  it('编辑器模式暴露 option 语义与键盘焦点', () => {
    const wrapper = mountItem()
    const root = wrapper.find('.component-layout-box')
    expect(root.attributes('role')).toBe('option')
    expect(root.attributes('tabindex')).toBe('0')
    expect(root.attributes('aria-label')).toBe('柱状图')
    expect(root.attributes('aria-selected')).toBe('false')
  })

  it('选中状态映射到 aria-selected', () => {
    const wrapper = mountItem({ selectedId: 'c1' })
    expect(wrapper.find('.component-layout-box').attributes('aria-selected')).toBe('true')
  })

  it('Enter / 空格 触发选中事件', async () => {
    const wrapper = mountItem()
    const root = wrapper.find('.component-layout-box')
    await root.trigger('keydown', { key: 'Enter' })
    await root.trigger('keydown', { key: ' ' })
    const events = wrapper.emitted('select')
    expect(events).toHaveLength(2)
    expect(events?.[0]?.[1]).toBe('c1')
  })

  it('内部输入框上的按键不被劫持', async () => {
    const wrapper = mountItem({}, '<input class="inner-input" />')
    await wrapper.find('.inner-input').trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('select')).toBeUndefined()
  })

  it('只读模式不暴露选中语义与 Tab 焦点', () => {
    const wrapper = mountItem({ readonly: true })
    const root = wrapper.find('.component-layout-box')
    expect(root.attributes('role')).toBeUndefined()
    expect(root.attributes('tabindex')).toBeUndefined()
    expect(root.attributes('aria-selected')).toBeUndefined()
  })
})
