import { beforeEach, describe, expect, it, vi } from 'vitest'
import { trackAction } from '@/utils/analytics'
import {
  performAutoSave,
  shouldAutoSave,
  type AutoSaveGuardState,
  type AutoSaveStoreLike,
} from './useAutoSave'

// 埋点只断言调用，不实际入队/上报
vi.mock('@/utils/analytics', () => ({ trackAction: vi.fn() }))

/** 全部条件满足的基准状态 */
function readyState(patch: Partial<AutoSaveGuardState> = {}): AutoSaveGuardState {
  return {
    currentDashboardId: 12,
    isTemplateMode: false,
    isDirty: true,
    isSaving: false,
    isLoading: false,
    isDragging: false,
    isPageHidden: false,
    ...patch,
  }
}

describe('shouldAutoSave', () => {
  it('满足全部条件时执行自动保存', () => {
    expect(shouldAutoSave(readyState())).toBe(true)
  })

  it('新建未保存的看板（无 id）不自动保存，避免刷出空记录', () => {
    expect(shouldAutoSave(readyState({ currentDashboardId: null }))).toBe(false)
  })

  it('模板编辑模式不自动保存（模板需走元数据对话框）', () => {
    expect(shouldAutoSave(readyState({ isTemplateMode: true }))).toBe(false)
  })

  it('无改动时不重复提交', () => {
    expect(shouldAutoSave(readyState({ isDirty: false }))).toBe(false)
  })

  it('加载中 / 保存中跳过，避免脏读与并发保存', () => {
    expect(shouldAutoSave(readyState({ isLoading: true }))).toBe(false)
    expect(shouldAutoSave(readyState({ isSaving: true }))).toBe(false)
  })

  it('拖拽组件过程中跳过，避免持久化临时坐标', () => {
    expect(shouldAutoSave(readyState({ isDragging: true }))).toBe(false)
  })

  it('页面隐藏时跳过，避免后台无意义请求', () => {
    expect(shouldAutoSave(readyState({ isPageHidden: true }))).toBe(false)
  })
})

function createStoreStub(patch: Partial<AutoSaveStoreLike> = {}): AutoSaveStoreLike {
  return {
    currentDashboardId: 5,
    isTemplateMode: false,
    isDirty: true,
    isSaving: false,
    isLoading: false,
    activeDragId: null,
    activeDragGroupId: null,
    components: [{ id: 'c1' }, { id: 'c2' }],
    saveDashboard: vi.fn(async () => true),
    ...patch,
  }
}

describe('performAutoSave', () => {
  beforeEach(() => {
    vi.mocked(trackAction).mockClear()
  })

  it('以静默 + 跳过缩略图的方式保存，并在成功后上报埋点', async () => {
    const store = createStoreStub()

    await expect(performAutoSave(store)).resolves.toBe(true)

    expect(store.saveDashboard).toHaveBeenCalledWith({ silent: true, withThumbnail: false })
    expect(trackAction).toHaveBeenCalledWith('editor_autosave', {
      dashboardId: 5,
      meta: { componentCount: 2 },
    })
  })

  it('保存被跳过（如版本冲突静默放弃）时不埋点', async () => {
    const store = createStoreStub({ saveDashboard: vi.fn(async () => false) })

    await expect(performAutoSave(store)).resolves.toBe(false)
    expect(trackAction).not.toHaveBeenCalled()
  })

  it('保存抛错时静默失败，不向外抛异常', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const store = createStoreStub({
      saveDashboard: vi.fn(async () => {
        throw new Error('network')
      }),
    })

    await expect(performAutoSave(store)).resolves.toBe(false)
    expect(trackAction).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('守卫不满足时完全不发起保存请求', async () => {
    const store = createStoreStub({ currentDashboardId: null, isDirty: true })

    await expect(performAutoSave(store)).resolves.toBe(false)
    expect(store.saveDashboard).not.toHaveBeenCalled()
  })
})
