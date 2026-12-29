<template>
  <div class="widget-text" :style="computedStyle">{{ displayText }}</div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { ComponentInstance } from '@/views/bi-editor/types'
import { useLinkageStore } from '@/stores/linkage'
import { interpolateText } from '../_shared/text-interpolation'

import { useI18n } from 'vue-i18n'

const { t } = useI18n()

const props = defineProps<{ comp: ComponentInstance }>()

const linkageStore = useLinkageStore()

/** 原始文本（未插值），用于编辑态与属性面板保持一致 */
const rawText = computed(() => props.comp.props?.text || t('editorMaterial.ui.textContent'))

/**
 * 🔑 变量插值：{{字段}} 替换为全局筛选 / 图表联动的当前值。
 *   未选择筛选值时替换为空串，避免看板标题出现原始占位符。
 */
const displayText = computed(() =>
  interpolateText(rawText.value, {
    globalFilters: linkageStore.filterValues,
    linkFilters: linkageStore.linkFilters,
  }),
)
const computedStyle = computed(() => ({
  fontSize: `${props.comp.props?.fontSize || 14}px`,
  color: props.comp.props?.color || '#333333',
  fontWeight: props.comp.props?.fontWeight || 'normal',
  textAlign: props.comp.props?.textAlign || 'left',
  lineHeight: props.comp.props?.lineHeight || 1.5,
  letterSpacing: `${props.comp.props?.letterSpacing || 0}px`,
  padding: `${props.comp.props?.padding || '4px 8px'}`,
  fontFamily:
    props.comp.props?.fontFamily ||
    '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  wordBreak: 'break-word' as const,
  whiteSpace: 'pre-wrap' as const,
}))
</script>

<style scoped lang="less">
.widget-text {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  box-sizing: border-box;
  user-select: none;
}
</style>
