<template>
  <!-- 🔑 紧凑模式：组件级隔离（画布内单个 Widget 崩溃时就地降级，不拖垮整页） -->
  <div v-if="hasError && compact" class="error-boundary error-boundary--compact">
    <div class="error-boundary__compact-body">
      <el-icon class="error-boundary__icon"><WarningFilled /></el-icon>
      <span class="error-boundary__text">{{ title || t('componentLibrary.renderErrorTitle') }}</span>
      <el-button link type="primary" size="small" @click="handleRetry">
        {{ t('componentLibrary.retry') }}
      </el-button>
    </div>
    <pre v-if="isDev && errorStack" class="error-boundary__stack">{{ errorStack }}</pre>
  </div>
  <div v-else-if="hasError" class="error-boundary">
    <el-result
      icon="error"
      :title="title || t('componentLibrary.renderErrorTitle')"
      :sub-title="subtitle || t('componentLibrary.renderErrorSubtitle')"
    >
      <template #extra>
        <el-button type="primary" @click="handleRetry">{{ t('componentLibrary.retry') }}</el-button>
      </template>
    </el-result>
    <pre v-if="isDev && errorStack" class="error-boundary__stack">{{ errorStack }}</pre>
  </div>
  <slot v-else />
</template>

<script setup lang="ts">
/**
 * 错误边界组件
 *
 * 使用 onErrorCaptured 捕获子组件渲染错误，
 * 显示错误提示与重试按钮，开发模式下展示错误堆栈。
 *
 * 两种形态:
 *   - 默认（页面级）: el-result 居中展示，路由变化时自动重置，用于 App.vue 顶层兜底
 *   - compact（组件级）: 紧凑错误卡片，按 resetKey（如组件 id/type）变化自动重置，
 *     用于画布内单个 Widget 的隔离降级
 */
import { ref, onErrorCaptured, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { WarningFilled } from '@element-plus/icons-vue'

const props = withDefaults(
  defineProps<{
    /** 紧凑模式：仅显示一行错误提示 + 重试（画布内组件级使用） */
    compact?: boolean
    /** 重置标识：值变化时清除错误状态（如切换组件 / 组件类型变更） */
    resetKey?: string | number
    /** 自定义标题（缺省用通用渲染失败文案） */
    title?: string
    /** 自定义副标题（仅页面级模式展示） */
    subtitle?: string
  }>(),
  { compact: false, resetKey: '', title: '', subtitle: '' },
)

const { t } = useI18n()

/** 独立渲染的组件（如画布内 Widget）可能不在路由上下文中，需容错读取 route */
const route = useRoute() as unknown as { path?: string } | undefined
const routePath = (): string => route?.path ?? ''

const hasError = ref(false)
const errorStack = ref<string>('')
const isDev = import.meta.env.DEV

onErrorCaptured((err: Error) => {
  hasError.value = true
  errorStack.value = err.stack || err.message
  // 阻止错误继续向上传播
  return false
})

// 路由变化时重置错误状态（页面级兜底）
watch(routePath, () => {
  hasError.value = false
  errorStack.value = ''
})

// resetKey 变化时重置（组件级：切换组件/类型变更后重新尝试渲染）
watch(
  () => props.resetKey,
  () => {
    hasError.value = false
    errorStack.value = ''
  },
)

function handleRetry(): void {
  hasError.value = false
  errorStack.value = ''
}
</script>

<style scoped>
.error-boundary {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

/* 组件级紧凑形态：小尺寸容器内也能读清 */
.error-boundary--compact {
  padding: 8px;
  gap: 6px;
  background: rgba(248, 113, 113, 0.08);
  border: 1px dashed rgba(248, 113, 113, 0.45);
  border-radius: 6px;
}

.error-boundary__compact-body {
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 100%;
  font-size: 12px;
  color: var(--bi-text-secondary, #9ca3af);
}

.error-boundary__icon {
  flex: none;
  font-size: 16px;
  color: var(--bi-danger, #f87171);
}

.error-boundary__text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.error-boundary__stack {
  margin-top: 16px;
  padding: 16px;
  max-width: 80%;
  max-height: 40%;
  overflow: auto;
  background: #1e1e1e;
  color: #ff5555;
  border-radius: 4px;
  font-size: 12px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-all;
}

.error-boundary--compact .error-boundary__stack {
  max-width: 100%;
  margin-top: 0;
  padding: 6px 8px;
  font-size: 11px;
}
</style>
