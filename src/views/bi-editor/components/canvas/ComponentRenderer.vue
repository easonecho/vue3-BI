<template>
  <!-- 🔑 组件级错误隔离：单个 Widget 渲染失败时就地降级为错误卡片，画布其余组件不受影响 -->
  <ErrorBoundary
    v-if="widgetComponent"
    compact
    :reset-key="`${component.id}:${component.type}`"
    :title="t('editorUi.canvas.componentRenderFailed', { name: component.name })"
  >
    <component :is="widgetComponent" :comp="component" />
  </ErrorBoundary>
  <!-- 未注册的组件类型：显式占位，避免整块空白看不出原因 -->
  <div v-else class="renderer-unknown">
    <el-icon><WarningFilled /></el-icon>
    <span>{{ t('editorUi.canvas.unknownComponentType', { type: component.type }) }}</span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { WarningFilled } from '@element-plus/icons-vue'
import type { ComponentInstance, ComponentType } from '@/views/bi-editor/types'
import { getWidgetComponent } from '../widget-registry'
import ErrorBoundary from '@/components/ErrorBoundary.vue'

const props = defineProps<{
  component: ComponentInstance
}>()

const { t } = useI18n()

const widgetComponent = computed(() => getWidgetComponent(props.component.type as ComponentType))
</script>

<style scoped lang="less">
.renderer-unknown {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  height: 100%;
  font-size: 12px;
  color: var(--bi-text-muted, #9ca3af);
  background: rgba(148, 163, 184, 0.06);
  border: 1px dashed var(--bi-border-color, #374151);
  border-radius: 6px;
}
</style>
