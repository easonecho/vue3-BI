import { nextTick, type Ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import i18n from '@/i18n'
import type {
  ComponentInstance,
  CanvasState,
  DashboardGridConfig,
  GuideLine,
  DashboardLayout,
} from '@/views/bi-editor/types'
import { DEFAULT_GRID_CONFIG } from '@/views/bi-editor/utils/grid-layout'
import { createDashboard, updateDashboard, getDashboardDetail } from '@/api/dashboard'
import {
  getDashboardTemplateDetail,
  createDashboardTemplate,
  updateDashboardTemplate,
  type DashboardTemplate,
} from '@/api/dashboard-template'
import { draftStorageKey, readDraft, removeDraft, writeDraft } from './editor-draft'
import type { EditorDraft } from './editor-draft'
import { applyEditorLayout, emptyLayout, serializeEditorLayout } from './editor-layout'

export type { EditorDraft } from './editor-draft'

/** 看板/模板会话所依赖的共享状态与回调（由 store 组合根注入） */
export interface EditorSessionDeps {
  canvas: Ref<CanvasState>
  components: Ref<ComponentInstance[]>
  guides: Ref<GuideLine[]>
  /** 12 栅格配置（随看板持久化） */
  gridConfig: Ref<DashboardGridConfig>
  selectedId: Ref<string | null>
  isLoading: Ref<boolean>
  isDirty: Ref<boolean>
  isSaving: Ref<boolean>
  currentDashboardId: Ref<number | null>
  dashboardVersion: Ref<number | null>
  dashboardName: Ref<string>
  isTemplateMode: Ref<boolean>
  currentTemplateId: Ref<number | null>
  templateDescription: Ref<string>
  templateCategory: Ref<string | undefined>
  templateIsPublic: Ref<boolean>
  clearHistory: () => void
  resetViewport: () => void
  captureThumbnail: () => Promise<string | null>
}

export interface EditorSessionApi {
  setDashboardId: (id: number | null) => void
  setDashboardName: (name: string) => void
  serializeLayout: () => DashboardLayout
  applyLayout: (layout: DashboardLayout) => void
  loadDashboard: (id: number) => Promise<void>
  saveDashboard: (options?: SaveDashboardOptions) => Promise<boolean>
  saveDraft: () => boolean
  loadDraft: () => EditorDraft | null
  clearDraft: (key?: string) => void
  restoreDraft: (draft: EditorDraft) => void
  newDashboard: () => void
  newTemplate: () => void
  loadTemplate: (id: number) => Promise<void>
  saveTemplate: (input: {
    description?: string
    category?: string
    isPublic?: boolean
  }) => Promise<DashboardTemplate | null>
}

/** 保存看板的可选项 */
export interface SaveDashboardOptions {
  /** 静默保存：不弹成功提示、版本冲突不弹确认框（自动保存使用） */
  silent?: boolean
  /** 是否截取缩略图，默认 true；自动保存跳过以降低开销（后端缺省字段保留原缩略图） */
  withThumbnail?: boolean
}

/**
 * 🔑 看板 / 模板会话组合根。
 *
 *   职责边界：
 *   - 序列化 / 反序列化画布布局（视口状态不持久化）
 *   - 看板的新建、加载、保存（含乐观锁冲突覆盖确认）
 *   - 模板的新建、加载、保存
 *   - 本地草稿的保存 / 读取 / 清除 / 恢复
 *
 *   ⚠️ 所有状态均由外部注入，本模块不创建 store；返回的函数名需与 store 公共 API 保持一致。
 */
export function createEditorSession(deps: EditorSessionDeps): EditorSessionApi {
  const {
    canvas,
    components,
    guides,
    gridConfig,
    selectedId,
    isLoading,
    isDirty,
    isSaving,
    currentDashboardId,
    dashboardVersion,
    dashboardName,
    isTemplateMode,
    currentTemplateId,
    templateDescription,
    templateCategory,
    templateIsPublic,
    clearHistory,
    resetViewport,
    captureThumbnail,
  } = deps

  /** 🔑 另存为/导入后，重设看板 id（下次 saveDashboard 会新建一条后端记录） */
  function setDashboardId(id: number | null) {
    currentDashboardId.value = id
  }

  function setDashboardName(name: string) {
    dashboardName.value = name || i18n.global.t('appMessages.editor.untitledDashboard')
  }

  /**
   * 序列化当前编辑器状态为可持久化的 DashboardLayout。
   * 视口状态(zoom/scrollX/scrollY)不持久化, 加载时由 resetViewport 还原。
   */
  function serializeLayout(): DashboardLayout {
    return serializeEditorLayout(canvas.value, components.value, guides.value, gridConfig.value)
  }

  /**
   * 将 DashboardLayout 应用到当前编辑器状态。
   * 通过 isLoading 标志拦截脏状态检测 watch, 避免恢复过程被误判为用户改动。
   */
  function applyLayout(layout: DashboardLayout) {
    applyEditorLayout(layout, {
      canvas,
      components,
      guides,
      gridConfig,
      selectedId,
      isLoading,
      isDirty,
      clearHistory,
      resetViewport,
    })
  }

  /** 加载已有看板 */
  async function loadDashboard(id: number) {
    try {
      const res = await getDashboardDetail(id)
      currentDashboardId.value = id
      dashboardVersion.value = res.data.version ?? 1
      isTemplateMode.value = false
      currentTemplateId.value = null
      dashboardName.value = res.data.name
      const layout = (res.data.layout ?? emptyLayout(canvas.value)) as unknown as DashboardLayout
      applyLayout(layout)
    } catch (e) {
      // applyLayout 未执行时手动重置 isLoading, 避免标志卡死
      isLoading.value = false
      throw e
    }
  }

  /** 🔑 判断是否为乐观锁冲突（后端返回 HTTP 409 + 业务码 50007） */
  function isVersionConflict(e: unknown) {
    const err = e as { response?: { status?: number; data?: { code?: number } } }
    return err?.response?.status === 409 && err?.response?.data?.code === 50007
  }

  /**
   * 保存看板：新建调 create，已有调 update（带乐观锁）。
   * 版本冲突时询问用户是否覆盖；覆盖保存不携带 version，直接以当前内容为准。
   *
   * @returns 是否真正完成保存（被冲突取消/正在保存时返回 false）
   */
  async function saveDashboard(options: SaveDashboardOptions = {}): Promise<boolean> {
    if (isSaving.value) return false
    isSaving.value = true
    // 🔑 新建保存成功后 currentDashboardId 会变，草稿 key 也会变，先记下原 key
    const draftKey = currentDraftKey()
    try {
      // 🔑 保存前截取画布快照作为缩略图（失败不阻断保存）
      //   自动保存跳过缩略图：html-to-image 全画布截图开销大，且后端缺省该字段会保留原图
      let thumbnail: string | undefined
      if (options.withThumbnail !== false) {
        try {
          thumbnail = (await captureThumbnail()) ?? undefined
        } catch (e) {
          console.warn('[bi-editor] captureThumbnail failed, save without thumbnail', e)
        }
      }
      const buildPayload = (withVersion: boolean) => {
        const layout = serializeLayout() as unknown as Record<string, unknown>
        return {
          name: dashboardName.value,
          layout,
          thumbnail,
          ...(withVersion && dashboardVersion.value !== null
            ? { version: dashboardVersion.value }
            : {}),
        }
      }
      const submit = async (withVersion: boolean) => {
        if (currentDashboardId.value === null) {
          const res = await createDashboard(buildPayload(false))
          currentDashboardId.value = res.data.id
          dashboardVersion.value = res.data.version ?? 1
        } else {
          const res = await updateDashboard(
            currentDashboardId.value,
            buildPayload(withVersion),
            options.silent ? { silent: true } : undefined,
          )
          if (typeof res.data.version === 'number') dashboardVersion.value = res.data.version
        }
      }

      try {
        await submit(true)
      } catch (e) {
        if (!isVersionConflict(e) || currentDashboardId.value === null) throw e
        // 🔑 静默保存（自动保存）遇冲突直接放弃，保持 isDirty，等用户手动保存时再确认覆盖
        if (options.silent) return false
        const overwrite = await ElMessageBox.confirm(
          i18n.global.t('appMessages.editor.saveConflictMessage'),
          i18n.global.t('appMessages.editor.saveConflictTitle'),
          {
            type: 'warning',
            confirmButtonText: i18n.global.t('appMessages.editor.overwrite'),
            cancelButtonText: i18n.global.t('common.cancel'),
          },
        )
          .then(() => true)
          .catch(() => false)
        if (!overwrite) return false
        await submit(false)
      }
      isDirty.value = false
      clearDraft(draftKey)
      if (!options.silent) ElMessage.success(i18n.global.t('appMessages.editor.saveSuccess'))
      return true
    } finally {
      isSaving.value = false
    }
  }

  function currentDraftKey(): string {
    const id = isTemplateMode.value ? currentTemplateId.value : currentDashboardId.value
    return draftStorageKey(isTemplateMode.value, id)
  }

  /** 保存草稿：无改动或正在加载时跳过 */
  function saveDraft(): boolean {
    if (!isDirty.value || isLoading.value) return false
    const draft: EditorDraft = {
      savedAt: Date.now(),
      name: dashboardName.value,
      layout: serializeLayout(),
      version: dashboardVersion.value,
    }
    return writeDraft(currentDraftKey(), draft)
  }

  /** 读取当前会话对应的草稿，不存在或格式非法返回 null */
  function loadDraft(): EditorDraft | null {
    return readDraft(currentDraftKey())
  }

  /** 清除草稿；默认清除当前会话草稿，也可指定保存前的 key（新建成功后 id 会变） */
  function clearDraft(key: string = currentDraftKey()): void {
    removeDraft(key)
  }

  /** 恢复草稿内容到编辑器，并标记为未保存改动 */
  function restoreDraft(draft: EditorDraft) {
    dashboardName.value = draft.name || dashboardName.value
    if (typeof draft.version === 'number') dashboardVersion.value = draft.version
    applyLayout(draft.layout)
    // applyLayout 会在 nextTick 里把 isDirty 复位，这里再标记一次
    nextTick(() => {
      isDirty.value = true
    })
  }

  /** 新建空白看板 */
  function newDashboard() {
    isLoading.value = true
    currentDashboardId.value = null
    dashboardVersion.value = null
    isTemplateMode.value = false
    currentTemplateId.value = null
    dashboardName.value = i18n.global.t('appMessages.editor.untitledDashboard')
    gridConfig.value = { ...DEFAULT_GRID_CONFIG }
    components.value = []
    guides.value = []
    selectedId.value = null
    clearHistory()
    resetViewport()
    nextTick(() => {
      isLoading.value = false
      isDirty.value = false
    })
  }

  /** 🔑 进入「新建模板」模式：清空画布并标记为模板模式 */
  function newTemplate() {
    isLoading.value = true
    isTemplateMode.value = true
    currentTemplateId.value = null
    currentDashboardId.value = null
    dashboardVersion.value = null
    dashboardName.value = i18n.global.t('appMessages.editor.untitledTemplate')
    templateDescription.value = ''
    templateCategory.value = undefined
    templateIsPublic.value = true
    gridConfig.value = { ...DEFAULT_GRID_CONFIG }
    components.value = []
    guides.value = []
    selectedId.value = null
    clearHistory()
    resetViewport()
    nextTick(() => {
      isLoading.value = false
      isDirty.value = false
    })
  }

  /** 🔑 加载模板到画布（模板编辑模式）：用于「编辑模板」入口 */
  async function loadTemplate(id: number) {
    isTemplateMode.value = true
    currentTemplateId.value = id
    currentDashboardId.value = null
    dashboardVersion.value = null
    try {
      const res = await getDashboardTemplateDetail(id)
      dashboardName.value = res.data.name
      templateDescription.value = res.data.description ?? ''
      templateCategory.value = res.data.category ?? undefined
      templateIsPublic.value = res.data.isPublic ?? true
      const layout = (res.data.layout ?? emptyLayout(canvas.value)) as unknown as DashboardLayout
      applyLayout(layout)
    } catch (e) {
      isLoading.value = false
      throw e
    }
  }

  /** 🔑 保存模板（模板编辑模式）：新建调 createDashboardTemplate，已有调 updateDashboardTemplate */
  async function saveTemplate(input: {
    description?: string
    category?: string
    isPublic?: boolean
  }): Promise<DashboardTemplate | null> {
    if (isSaving.value) return null
    isSaving.value = true
    // 🔑 新建成功后会写入 currentTemplateId，草稿 key 随之变化，先记下原 key
    const draftKey = currentDraftKey()
    try {
      templateDescription.value = input.description ?? ''
      templateCategory.value = input.category
      templateIsPublic.value = input.isPublic ?? true
      let thumbnail: string | undefined
      try {
        thumbnail = (await captureThumbnail()) ?? undefined
      } catch (e) {
        console.warn('[bi-editor] captureThumbnail failed', e)
      }
      const layout = serializeLayout() as unknown as Record<string, unknown>
      const name = dashboardName.value
      if (currentTemplateId.value === null) {
        const res = await createDashboardTemplate({
          name,
          layout,
          thumbnail,
          description: input.description,
          category: input.category,
          isPublic: input.isPublic,
          isSystem: false,
        })
        currentTemplateId.value = res.data.id
        isDirty.value = false
        clearDraft(draftKey)
        ElMessage.success(i18n.global.t('appMessages.editor.templateSaveSuccess'))
        return res.data
      } else {
        const res = await updateDashboardTemplate(currentTemplateId.value, {
          name,
          layout,
          thumbnail,
          description: input.description,
          category: input.category,
          isPublic: input.isPublic,
        })
        isDirty.value = false
        clearDraft(draftKey)
        ElMessage.success(i18n.global.t('appMessages.editor.templateSaveSuccess'))
        return res.data
      }
    } finally {
      isSaving.value = false
    }
  }

  return {
    setDashboardId,
    setDashboardName,
    serializeLayout,
    applyLayout,
    loadDashboard,
    saveDashboard,
    saveDraft,
    loadDraft,
    clearDraft,
    restoreDraft,
    newDashboard,
    newTemplate,
    loadTemplate,
    saveTemplate,
  }
}
