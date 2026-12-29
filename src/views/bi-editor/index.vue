<template>
  <div class="bi-editor">
    <HeaderToolbar />
    <div class="editor-body">
      <LeftPanel @add-component="handleAddComponent" />
      <CanvasArea @select-component="handleSelectComponent" />
      <RightPanel />
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { useRoute, onBeforeRouteLeave } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ElMessageBox, ElMessage } from 'element-plus'
import HeaderToolbar from './components/HeaderToolbar.vue'
import LeftPanel from './components/LeftPanel.vue'
import CanvasArea from './components/canvas/CanvasArea.vue'
import RightPanel from './components/RightPanel.vue'
import { useBiEditorStore } from '@/stores/bi-editor'
import { recordRecentDashboard } from '@/utils/recent-dashboards'
import { formatDateTime } from '@/utils/locale-format'
import { useKeyboardShortcuts } from './composables/useCanvas'
import { useAutoSave } from './composables/useAutoSave'
import type { ComponentMeta } from './types'

const route = useRoute()
const store = useBiEditorStore()
const { t } = useI18n()

useKeyboardShortcuts()
// 🔑 服务端自动保存：已有看板的改动静默定时回写（失败静默、下个周期重试）
useAutoSave()

function handleAddComponent(meta: ComponentMeta) {
  const centerX = store.canvas.width / 2 - meta.defaultWidth / 2
  const centerY = store.canvas.height / 2 - meta.defaultHeight / 2
  store.addComponent(meta.type, centerX, centerY)
}

function handleSelectComponent(id: string | null) {
  store.selectComponent(id)
}

// 🔑 组件内路由离开守卫:有未保存改动时弹 ElMessageBox 确认。
//   用 onBeforeRouteLeave 而非全局 beforeEach,因为地址栏直接输入 URL 导航时,
//   全局守卫的 from 是 START_LOCATION(path 为 '/'),无法识别"从编辑器离开"。
//   组件内守卫在组件卸载前触发,不依赖 from 路由对象,覆盖所有导航来源。
//   仅拦截离开 BiEditor 的导航(to.path 不以 /bi-editor 开头),同编辑器内 id 变化不拦。
onBeforeRouteLeave(async (to) => {
  if (to.path.startsWith('/bi-editor')) return true
  if (!store.isDirty) return true
  try {
    await ElMessageBox.confirm(t('editorUi.doc.unsavedLeaveConfirm'), t('editorUi.doc.tip'), {
      type: 'warning',
      confirmButtonText: t('editorUi.doc.leave'),
      cancelButtonText: t('common.cancel'),
    })
    return true
  } catch {
    return false
  }
})

// 🔑 刷新/关闭页面前提示:有未保存改动时浏览器会弹原生确认框
// beforeunload 必须调用 returnValue 才能触发原生提示
// 🔑 同时落一份本地草稿，用户确认离开后下次进入仍可恢复
function handleBeforeUnload(e: BeforeUnloadEvent) {
  if (store.isDirty) {
    store.saveDraft()
    e.preventDefault()
    e.returnValue = ''
  }
}

/** 🔑 自动草稿保存定时器（30 秒） */
const DRAFT_SAVE_INTERVAL = 30_000
let draftTimer: ReturnType<typeof setInterval> | null = null

/**
 * 🔑 加载完成后检查本地草稿：有则询问是否恢复。
 * 草稿只在「有未保存改动」时写入，因此存在即代表上次是非正常退出/放弃保存。
 */
async function maybeRestoreDraft() {
  const draft = store.loadDraft()
  if (!draft) return
  const savedAt = formatDateTime(draft.savedAt)
  const restore = await ElMessageBox.confirm(
    t('editorUi.doc.draftFoundConfirm', { time: savedAt }),
    t('editorUi.doc.restoreDraftTitle'),
    {
      type: 'info',
      confirmButtonText: t('editorUi.doc.restore'),
      cancelButtonText: t('editorUi.doc.discard'),
    },
  )
    .then(() => true)
    .catch(() => false)
  if (restore) {
    store.restoreDraft(draft)
    ElMessage.success(t('editorUi.doc.draftRestored'))
  } else {
    store.clearDraft()
  }
}

/** 按路由参数决定加载已有看板/模板或新建空白，完成后尝试恢复草稿 */
async function initFromRoute() {
  const id = route.params.id
  const isTemplateMode = route.name === 'BiEditorTemplate'
  try {
    if (isTemplateMode) {
      if (id) await store.loadTemplate(Number(id))
      else store.newTemplate()
    } else if (id) {
      await store.loadDashboard(Number(id))
      recordRecentDashboard({ id: Number(id), name: store.dashboardName })
    } else {
      store.newDashboard()
    }
  } catch (e) {
    console.warn('[bi-editor] load failed', e)
    ElMessage.error(
      isTemplateMode ? t('editorUi.doc.templateLoadFailed') : t('editorUi.doc.dashboardLoadFailed'),
    )
    return
  }
  await maybeRestoreDraft()
}

onMounted(() => {
  void initFromRoute()
  window.addEventListener('beforeunload', handleBeforeUnload)
  draftTimer = setInterval(() => store.saveDraft(), DRAFT_SAVE_INTERVAL)
})

onUnmounted(() => {
  window.removeEventListener('beforeunload', handleBeforeUnload)
  if (draftTimer !== null) {
    clearInterval(draftTimer)
    draftTimer = null
  }
})
</script>

<style scoped lang="less">
.bi-editor {
  width: 100vw;
  height: 100vh;
  display: flex;
  flex-direction: column;
  background: var(--bi-bg, #111827);
  overflow: hidden;
}

.editor-body {
  flex: 1;
  display: flex;
  overflow: hidden;
}
</style>
