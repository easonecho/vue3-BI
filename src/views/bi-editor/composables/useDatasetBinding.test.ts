import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, computed, h } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const requestDatasetExecute = vi.fn()

vi.mock('./dataset-batch', () => ({
  requestDatasetExecute: (...args: unknown[]) => requestDatasetExecute(...args),
  requestDatasetQuery: vi.fn(),
}))
vi.mock('@/utils/public-dashboard-context', () => ({
  getPublicDashboardContext: () => null,
}))
vi.mock('@/api/share', () => ({
  executePublicDataset: vi.fn(),
  queryPublicDataset: vi.fn(),
}))

import { useDatasetBinding, clearAllDatasetCache } from './useDatasetBinding'

const TestComponent = defineComponent({
  props: {
    comp: { type: Object, required: true },
  },
  setup(props) {
    // 模拟组件上下文：useDatasetBinding 从 getCurrentInstance().props.comp 读取配置
    useDatasetBinding(
      computed(
        () => (props.comp as { dataSource: { datasetId: number | null } }).dataSource,
      ),
    )
    return () => h('div')
  },
})

function createComp(refreshInterval: number) {
  return {
    id: 'refresh-test-comp',
    props: { refreshInterval },
    dataSource: { datasetId: 98765 },
  }
}

describe('useDatasetBinding 组件级自动刷新', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    clearAllDatasetCache()
    requestDatasetExecute.mockReset()
    requestDatasetExecute.mockResolvedValue({
      columns: ['name', 'value'],
      rows: [{ name: 'A', value: 1 }],
      rowCount: 1,
    })
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('refreshInterval 秒数到达后失效缓存并重新取数', async () => {
    const wrapper = mount(TestComponent, {
      props: { comp: createComp(5) },
    })
    await flushPromises()
    expect(requestDatasetExecute).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(5000)
    await flushPromises()
    expect(requestDatasetExecute).toHaveBeenCalledTimes(2)

    wrapper.unmount()
  })

  it('refreshInterval=0 时不启动定时刷新', async () => {
    const wrapper = mount(TestComponent, {
      props: { comp: createComp(0) },
    })
    await flushPromises()
    expect(requestDatasetExecute).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(30000)
    await flushPromises()
    expect(requestDatasetExecute).toHaveBeenCalledTimes(1)

    wrapper.unmount()
  })
})
