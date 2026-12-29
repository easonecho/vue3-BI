<template>
  <div class="tab-container-widget">
    <div class="tab-bar" :style="barStyle">
      <button
        v-for="page in pages"
        :key="page.id"
        type="button"
        class="tab-btn"
        :class="{ active: page.id === activeId }"
        :style="page.id === activeId ? activeBtnStyle : undefined"
        @mousedown.stop
        @click.stop="switchPage(page.id)"
      >
        {{ page.name }}
      </button>
    </div>

    <div v-if="pages.length === 0" class="tab-empty">{{ t('editorMaterial.ui.tabEmptyHint') }}</div>
  </div>
</template>

<script setup lang="ts">
/**
 * Tab 轮播容器 Widget。
 *
 * ⚠️ 依赖约束: 组件定义会被 registry 的 import.meta.glob 急切加载,
 *   本文件禁止静态 import `@/stores/bi-editor` (会与 store → metadata → component-defs
 *   形成循环依赖导致白屏)。store 通过事件处理器内动态 import 获取;
 *   页签归属配置 UI 位于右侧属性面板 PropsSinglePanel (可正常静态依赖 store)。
 */
import { computed, onBeforeUnmount, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ComponentInstance } from '@/views/bi-editor/types'
import { normalizePages, resolveActivePage, type TabPageDef } from '../../composables/tab-container'

const props = defineProps<{ comp: ComponentInstance }>()
const { t } = useI18n()

const pages = computed<TabPageDef[]>(() =>
  normalizePages((props.comp.props as Record<string, unknown>)?.pages),
)
const activeId = computed(() =>
  resolveActivePage(pages.value, (props.comp.props as Record<string, unknown>)?.activePage),
)

/** 动态获取 store (运行时 store 模块必然已初始化完成, 无循环依赖风险) */
async function withStore<T>(fn: (store: ReturnType<typeof import('@/stores/bi-editor')['useBiEditorStore']>) => T): Promise<T | undefined> {
  const { useBiEditorStore } = await import('@/stores/bi-editor')
  return fn(useBiEditorStore())
}

function switchPage(id: string) {
  if (id === activeId.value) return
  void withStore((store) => {
    store.updateComponent(props.comp.id, {
      props: { ...props.comp.props, activePage: id },
    })
  })
}

// ====== 自动轮播 ======

let rotateTimer: number | null = null

function stopRotate() {
  if (rotateTimer !== null) {
    clearInterval(rotateTimer)
    rotateTimer = null
  }
}

function startRotate() {
  stopRotate()
  const merged = props.comp.props as Record<string, unknown>
  if (!merged.autoRotate || pages.value.length <= 1) return
  const interval = Math.max(1000, Number(merged.interval) || 3000)
  rotateTimer = window.setInterval(() => {
    const list = pages.value
    if (list.length <= 1) return
    const idx = list.findIndex((p) => p.id === activeId.value)
    const next = list[(idx + 1) % list.length]
    if (next) switchPage(next.id)
  }, interval)
}

watch(
  () => [
    pages.value.length,
    (props.comp.props as Record<string, unknown>)?.autoRotate,
    (props.comp.props as Record<string, unknown>)?.interval,
  ],
  () => startRotate(),
  { immediate: true },
)

onBeforeUnmount(stopRotate)

// ====== 样式 ======

const mergedProps = computed(() => props.comp.props as Record<string, unknown>)

const barStyle = computed(() => ({
  height: `${Number(mergedProps.value.barHeight) || 40}px`,
  background: String(mergedProps.value.barBg || '#1f2937'),
}))

const activeBtnStyle = computed(() => ({
  color: String(mergedProps.value.textColor || '#e5e7eb'),
  borderBottomColor: String(mergedProps.value.activeColor || '#22d3ee'),
}))
</script>

<style scoped lang="less">
.tab-container-widget {
  position: relative;
  width: 100%;
  height: 100%;
}

.tab-bar {
  display: flex;
  align-items: stretch;
  gap: 4px;
  padding: 0 8px;
  overflow-x: auto;
}

.tab-btn {
  flex: 0 0 auto;
  padding: 0 16px;
  border: none;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--bi-text-secondary, #9ca3af);
  font-size: 13px;
  cursor: pointer;
  transition:
    color 0.15s ease,
    border-color 0.15s ease;

  &:hover {
    color: var(--bi-text-primary, #f3f4f6);
  }

  &.active {
    font-weight: 600;
  }
}

.tab-empty {
  padding: 24px;
  text-align: center;
  font-size: 12px;
  color: var(--bi-text-muted, #6b7280);
}
</style>
