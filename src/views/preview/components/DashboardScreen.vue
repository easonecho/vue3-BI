<template>
  <div ref="wrapperRef" class="dashboard-screen-wrapper">
    <!-- 12 栅格流式画布：宽度随容器等比变化，高度由打包结果决定 -->
    <div class="dashboard-grid-canvas" :style="canvasStyle">
      <div
        v-for="comp in visibleSortedComponents"
        :key="comp.id"
        class="dashboard-comp"
        :style="getCompStyle(comp)"
      >
        <ComponentRenderer :component="comp" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useBiEditorStore } from '@/stores/bi-editor'
import ComponentRenderer from '@/views/bi-editor/components/canvas/ComponentRenderer.vue'
import { hiddenComponentIds } from '@/views/bi-editor/composables/tab-container'
import type { ComponentInstance } from '@/views/bi-editor/types'
import {
  isMobileGridWidth,
  packGrid,
  packMobileGrid,
  rectToGridPlacement,
  type GridItemInput,
} from '@/views/bi-editor/utils/grid-layout'

const store = useBiEditorStore()
const wrapperRef = ref<HTMLElement | null>(null)

// 容器宽度：流式栅格按实际宽度计算列宽；移动端自动单列
const containerWidth = ref(0)
let resizeObserver: ResizeObserver | null = null

/** 参与渲染的可见组件（Tab 轮播容器非当前页组件隐藏），按 zIndex 升序 */
const visibleSortedComponents = computed<ComponentInstance[]>(() =>
  store.components
    .filter((c) => c.visible && !hiddenComponentIds(store.components as never).has(c.id))
    .sort((a, b) => a.zIndex - b.zIndex),
)

/** 打包输入：优先使用持久化的栅格定位，缺失时按设计稿像素迁移 */
const gridItems = computed<GridItemInput[]>(() =>
  visibleSortedComponents.value.map((comp) => ({
    id: comp.id,
    grid:
      comp.grid ??
      rectToGridPlacement(
        comp.x,
        comp.width,
        comp.y,
        store.canvas.width || 1920,
        store.gridConfig,
      ),
    height: comp.height,
  })),
)

/** 流式打包结果：桌面/平板按 12 列，移动端单列堆叠 */
const packed = computed(() => {
  const width = Math.max(1, containerWidth.value || store.canvas.width || 1920)
  return isMobileGridWidth(width)
    ? packMobileGrid(gridItems.value, width, store.gridConfig)
    : packGrid(gridItems.value, width, store.gridConfig)
})

/** 画布高度 = 内容高度（无组件时保留最小高度避免塌陷） */
const canvasHeight = computed(() => Math.max(1, packed.value.contentHeight))

const canvasStyle = computed(() => {
  const s: Record<string, string> = {
    width: '100%',
    height: `${canvasHeight.value}px`,
    backgroundColor: store.canvas.backgroundColor || '#0d0d0f',
  }
  if (store.canvas.backgroundImage) {
    s.backgroundImage = `url(${store.canvas.backgroundImage})`
    s.backgroundSize = 'cover'
    s.backgroundPosition = 'center'
  }
  return s
})

function getCompStyle(comp: ComponentInstance) {
  const rect = packed.value.byId.get(comp.id)
  if (!rect) return { display: 'none' }
  return {
    position: 'absolute' as const,
    left: `${rect.x}px`,
    top: `${rect.y}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    zIndex: comp.zIndex,
  }
}

onMounted(() => {
  if (wrapperRef.value) {
    resizeObserver = new ResizeObserver((entries) => {
      const e = entries[0]
      containerWidth.value = e.contentRect.width
    })
    resizeObserver.observe(wrapperRef.value)
  }
})

onUnmounted(() => {
  resizeObserver?.disconnect()
})
</script>

<style scoped lang="less">
/* 大屏容器：占满父级，内容高于视口时纵向滚动 */
.dashboard-screen-wrapper {
  width: 100%;
  height: 100%;
  flex: 1 1 auto;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  background: var(--bi-bg);
  position: relative;
}

/* 流式栅格画布：宽度随容器变化，组件由打包结果绝对定位 */
.dashboard-grid-canvas {
  position: relative;
  width: 100%;
  box-sizing: border-box;
}

.dashboard-comp {
  position: absolute;
}

/* 移动端：预留少量边距，避免图表/表格贴边 */
@media (max-width: 768px) {
  .dashboard-screen-wrapper {
    padding: 8px;
    box-sizing: border-box;
  }
}
</style>
