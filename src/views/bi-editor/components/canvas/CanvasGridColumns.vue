<template>
  <div class="grid-columns" aria-hidden="true">
    <div
      v-for="index in columns"
      :key="index"
      class="grid-column"
      :style="columnStyle(index - 1)"
    />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useBiEditorStore } from '@/stores/bi-editor'
import { DEFAULT_GRID_CONFIG, computeColumnStep } from '@/views/bi-editor/utils/grid-layout'

/**
 * 12 栅格参考线：仅编辑器使用（readonly 预览不渲染），
 * 与流式打包共用同一套列宽计算，保证所见即所得。
 * 常驻显示（颜色很淡），让作者始终知道组件落在哪些列上。
 */
const store = useBiEditorStore()
const columns = DEFAULT_GRID_CONFIG.columns
const step = computed(() => computeColumnStep(store.canvas.width, DEFAULT_GRID_CONFIG))
const columnWidth = computed(() => Math.max(0, step.value - DEFAULT_GRID_CONFIG.gap))

function columnStyle(index: number) {
  return {
    left: `${DEFAULT_GRID_CONFIG.padding + index * step.value}px`,
    width: `${columnWidth.value}px`,
  }
}
</script>

<style scoped lang="less">
.grid-columns {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 0;
}

.grid-column {
  position: absolute;
  top: 0;
  bottom: 0;
  border-left: 1px dashed rgba(64, 158, 255, 0.16);
  border-right: 1px dashed rgba(64, 158, 255, 0.08);
  background: rgba(64, 158, 255, 0.025);
}
</style>
