<template>
  <div
    ref="previewRootRef"
    v-loading="loading"
    class="preview-page"
    :class="{ 'pure-mode': pureMode, 'fullscreen-mode': isFullscreen }"
    @mousemove="handleMouseMove"
    @mouseleave="hideToolbar"
  >
    <!-- 🔑 企业级数据大屏渲染层：铺满整个视口，scale 自适应 -->
    <DashboardScreen v-if="!loading && !loadError" />

    <!-- 浮动工具栏：hover 显示，不占用画布空间 -->
    <transition name="toolbar-slide">
      <PreviewToolbar
        v-show="showToolbar"
        :dashboard-name="store.dashboardName"
        :last-refresh-at="lastRefreshAt"
        :refreshing="refreshing"
        :pure-mode="pureMode"
        :is-fullscreen="isFullscreen"
        :auto-refresh-interval="autoRefreshInterval"
        :exporting="exporting"
        @update:auto-refresh-interval="autoRefreshInterval = $event"
        @back="handleBack"
        @refresh="handleRefresh()"
        @reset-linkage="handleResetLinkage"
        @toggle-pure="togglePureMode"
        @toggle-fullscreen="toggleFullscreen"
        @reset-auto-refresh="resetAutoRefresh"
        @export-png="exportPng"
        @export-pdf="exportPdf"
      />
    </transition>

    <!-- 加载失败提示 -->
    <div v-if="!loading && loadError" class="preview-error">
      <el-empty :description="loadError">
        <el-button @click="handleBack">{{ t('previewPage.backToList') }}</el-button>
      </el-empty>
    </div>

    <!-- 纯静模式下的悬浮指示 -->
    <transition name="fade">
      <div v-if="pureMode && !showToolbar" class="pure-hint">
        <el-icon><Menu /></el-icon>
        <span>{{ t('previewPage.moveMouseShowToolbar') }}</span>
      </div>
    </transition>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Menu } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import DashboardScreen from './components/DashboardScreen.vue'
import PreviewToolbar from './components/PreviewToolbar.vue'
import { usePreviewSession } from './composables/usePreviewSession'
import { usePreviewToolbar } from './composables/usePreviewToolbar'
import { useDashboardExport } from './composables/useDashboardExport'
import { generateTemplateThumbnail } from './composables/useTemplateThumbnail'
import { useLinkageStore } from '@/stores/linkage'

const previewRootRef = ref<HTMLElement | null>(null)
const { t } = useI18n()

const { store, loading, loadError, refreshing, lastRefreshAt, handleRefresh, handleBack } =
  usePreviewSession({ onTemplateLoaded: generateTemplateThumbnail })

const linkageStore = useLinkageStore()

/** 复位联动：清空所有图表点击联动筛选与钻取栈 */
function handleResetLinkage() {
  linkageStore.clearLinkFilters()
  linkageStore.clearAllDrill()
  ElMessage.success(t('previewPage.linkageReset'))
}

const { exporting, exportPng, exportPdf } = useDashboardExport(() => store.dashboardName)

const {
  showToolbar,
  pureMode,
  isFullscreen,
  autoRefreshInterval,
  handleMouseMove,
  hideToolbar,
  toggleFullscreen,
  togglePureMode,
  resetAutoRefresh,
} = usePreviewToolbar({ rootRef: previewRootRef, onRefresh: handleRefresh })
</script>

<style scoped lang="less">
@import './styles/preview.less';
</style>
