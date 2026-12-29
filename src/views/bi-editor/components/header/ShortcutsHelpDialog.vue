<template>
  <el-dialog
    v-model="visible"
    :title="t('editorUi.shortcuts.title')"
    width="560px"
    append-to-body
  >
    <div class="shortcuts-grid">
      <div v-for="group in groups" :key="group.title" class="shortcuts-group">
        <div class="shortcuts-group-title">{{ group.title }}</div>
        <div v-for="item in group.items" :key="item.keys" class="shortcuts-row">
          <span class="shortcuts-label">{{ item.label }}</span>
          <kbd class="shortcuts-keys">{{ item.keys }}</kbd>
        </div>
      </div>
    </div>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

const visible = ref(false)

function open() {
  visible.value = true
}
defineExpose({ open })

/** 快捷键分组（与 useCanvas / useCanvasPan 实际绑定保持一致） */
const groups = computed(() => [
  {
    title: t('editorUi.shortcuts.groupEdit'),
    items: [
      { keys: 'Ctrl+Z', label: t('editorUi.shortcuts.undo') },
      { keys: 'Ctrl+Shift+Z / Ctrl+Y', label: t('editorUi.shortcuts.redo') },
      { keys: 'Ctrl+A', label: t('editorUi.shortcuts.selectAll') },
      { keys: 'Ctrl+X', label: t('editorUi.shortcuts.cut') },
      { keys: 'Ctrl+C', label: t('editorUi.shortcuts.copy') },
      { keys: 'Ctrl+V', label: t('editorUi.shortcuts.paste') },
      { keys: 'Ctrl+D', label: t('editorUi.shortcuts.clone') },
      { keys: 'Delete / Backspace', label: t('editorUi.shortcuts.delete') },
    ],
  },
  {
    title: t('editorUi.shortcuts.groupMove'),
    items: [
      { keys: '↑ ↓ ← →', label: t('editorUi.shortcuts.nudge') },
      { keys: 'Shift + ↑ ↓ ← →', label: t('editorUi.shortcuts.nudge10') },
      { keys: 'Ctrl+G', label: t('editorUi.shortcuts.group') },
      { keys: 'Ctrl+Shift+G', label: t('editorUi.shortcuts.ungroup') },
    ],
  },
  {
    title: t('editorUi.shortcuts.groupCanvas'),
    items: [
      { keys: 'Space + 拖拽', label: t('editorUi.shortcuts.pan') },
      { keys: 'Ctrl+0', label: t('editorUi.shortcuts.fitView') },
      { keys: 'Ctrl+S', label: t('editorUi.shortcuts.save') },
      { keys: 'Ctrl+Shift+S', label: t('editorUi.shortcuts.saveAs') },
    ],
  },
])

/** 按 ? (Shift+/) 打开; 输入控件内不触发 */
function handleKeyDown(e: KeyboardEvent) {
  const target = e.target as HTMLElement | null
  const tag = target?.tagName?.toLowerCase()
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
    return
  }
  if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault()
    visible.value = !visible.value
  }
}

onMounted(() => window.addEventListener('keydown', handleKeyDown))
onBeforeUnmount(() => window.removeEventListener('keydown', handleKeyDown))
</script>

<style scoped lang="less">
.shortcuts-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px 28px;
}

.shortcuts-group-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--bi-text-primary, #f3f4f6);
  margin-bottom: 10px;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--bi-border-color, #374151);
}

.shortcuts-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 4px 0;
  font-size: 12px;
  color: var(--bi-text-secondary, #9ca3af);
}

.shortcuts-keys {
  flex-shrink: 0;
  padding: 2px 8px;
  border-radius: 4px;
  border: 1px solid var(--bi-border-color, #374151);
  background: var(--bi-input-bg, #1f2937);
  color: var(--bi-text-primary, #f3f4f6);
  font-family: inherit;
  font-size: 11px;
}

@media (max-width: 640px) {
  .shortcuts-grid {
    grid-template-columns: 1fr;
  }
}
</style>
