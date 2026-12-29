<template>
  <div class="header-left">
    <div class="logo">
      <el-icon :size="24" color="#409EFF"><DataAnalysis /></el-icon>
      <span class="logo-text">{{
        store.isTemplateMode ? t('editorUi.header.templateEditor') : t('editorUi.header.biEditor')
      }}</span>
    </div>
    <el-divider direction="vertical" />
    <el-input
      v-model="dashboardName"
      class="file-name-input"
      size="small"
      :placeholder="t('editorUi.header.untitledReport')"
    />
    <span v-if="store.isDirty" class="dirty-dot" :title="t('editorUi.header.dirtyTitle')"></span>
    <!-- 🔑 编辑锁提示：显示同一看板的其他编辑者（presence 心跳，10s 刷新） -->
    <el-tooltip
      v-if="hasOthers"
      :content="t('editorUi.header.editingOthersTitle', { names: editorNames })"
      placement="bottom"
    >
      <span class="presence-badge">
        <el-icon :size="13"><UserFilled /></el-icon>
        <span>{{
          t('editorUi.header.editingOthers', { count: editors.length })
        }}</span>
      </span>
    </el-tooltip>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { DataAnalysis, UserFilled } from '@element-plus/icons-vue'
import { useBiEditorStore } from '@/stores/bi-editor'
import { useDashboardPresence } from '@/views/bi-editor/composables/useDashboardPresence'

const store = useBiEditorStore()
const { t } = useI18n()

const { editors, hasOthers } = useDashboardPresence()

const editorNames = computed(() =>
  editors.value.map((item) => item.nickname || item.username).join(', '),
)

/**
 * 🔑 看板名称双向绑定：输入即标记未保存，保证自动保存 / 离开提示能覆盖重命名。
 *   不能用 store.setDashboardName：该函数会把空值替换为「未命名报表」，输入时无法清空重填。
 */
const dashboardName = computed({
  get: () => store.dashboardName,
  set: (value: string) => {
    store.dashboardName = value
    store.markDirty()
  },
})
</script>

<style scoped lang="less">
.header-left {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-shrink: 0;
}

.logo {
  display: flex;
  align-items: center;
  gap: 8px;
}

.logo-text {
  font-size: 16px;
  font-weight: 600;
  color: var(--bi-text-primary, #f3f4f6);
}

/* 🔑 文件名输入框：透明背景，聚焦时才显示边框，视觉上接近纯文本 */
.file-name-input {
  width: 180px;
}

.file-name-input :deep(.el-input__wrapper) {
  background: transparent;
  box-shadow: none;
}

.file-name-input :deep(.el-input__wrapper:hover),
.file-name-input :deep(.el-input__wrapper.is-focus) {
  box-shadow: 0 0 0 1px var(--bi-border-color, #4b5563) inset;
}

.file-name-input :deep(.el-input__inner) {
  color: var(--bi-text-primary, #f3f4f6);
  font-size: 14px;
}

/* 🔑 脏状态圆点：有未保存改动时显示 */
.dirty-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--bi-accent, #409eff);
  display: inline-block;
  flex-shrink: 0;
}

/* 🔑 presence 徽标：其他用户正在编辑时显示 */
.presence-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 10px;
  font-size: 12px;
  color: #fbbf24;
  background: rgba(251, 191, 36, 0.12);
  border: 1px solid rgba(251, 191, 36, 0.35);
  white-space: nowrap;
  cursor: default;
}
</style>
