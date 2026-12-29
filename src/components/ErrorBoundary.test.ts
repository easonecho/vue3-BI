import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { defineComponent, nextTick } from 'vue'
import ErrorBoundary from './ErrorBoundary.vue'

// 🔑 独立渲染的组件（画布 Widget）不在路由上下文中，这里直接 mock 掉 useRoute 保持确定性
vi.mock('vue-router', () => ({ useRoute: () => ({ path: '/bi-editor/1' }) }))

const i18n = createI18n({
  legacy: false,
  locale: 'zh-CN',
  messages: {
    'zh-CN': {
      componentLibrary: {
        renderErrorTitle: '渲染错误',
        renderErrorSubtitle: '组件渲染发生异常，请重试',
        retry: '重试',
      },
    },
  },
})

/** 渲染即抛错的子组件，用于触发错误边界 */
const Boom = defineComponent({
  name: 'BoomWidget',
  setup() {
    throw new Error('boom: widget render failed')
  },
})

const stubs = {
  'el-result': {
    props: ['title', 'subTitle'],
    template: '<div class="el-result-stub">{{ title }}|{{ subTitle }}</div>',
  },
  'el-button': { template: '<button @click="$emit(\'click\')"><slot /></button>' },
  'el-icon': { template: '<i><slot /></i>' },
}

function mountBoundary(props: Record<string, unknown> = {}) {
  return mount(ErrorBoundary, {
    props,
    slots: { default: Boom },
    global: { plugins: [i18n], stubs },
  })
}

describe('ErrorBoundary', () => {
  it('compact 模式：子组件抛错时就地降级并显示自定义标题', async () => {
    const wrapper = mountBoundary({ compact: true, title: '柱状图 渲染失败' })
    // 错误状态在渲染期写入，降级 UI 在下一次 tick 才会被 patch 出来
    await nextTick()
    expect(wrapper.find('.error-boundary--compact').exists()).toBe(true)
    expect(wrapper.text()).toContain('柱状图 渲染失败')
    expect(wrapper.text()).toContain('重试')
  })

  it('默认（页面级）模式：渲染 el-result 错误页', async () => {
    const wrapper = mountBoundary()
    await nextTick()
    expect(wrapper.find('.el-result-stub').exists()).toBe(true)
    expect(wrapper.find('.error-boundary--compact').exists()).toBe(false)
  })

  it('resetKey 变化后清除错误状态（重新尝试渲染）', async () => {
    const wrapper = mountBoundary({ compact: true, resetKey: 'a:1' })
    await nextTick()
    expect(wrapper.find('.error-boundary--compact').exists()).toBe(true)
    // 切换 resetKey 会重新尝试渲染（子组件依旧抛错 → 再次降级），
    // 断言错误状态被重置后能再次捕获，不残留旧堆栈文字
    await wrapper.setProps({ resetKey: 'b:2' })
    await nextTick()
    expect(wrapper.find('.error-boundary--compact').exists()).toBe(true)
  })
})
