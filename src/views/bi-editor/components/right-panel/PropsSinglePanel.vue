<template>
  <div v-if="store.selectedComponent" class="props-section">
    <!-- 🔑 折叠面板：将「基础 / 位置 & 尺寸 / 层级 / 状态」与各 Schema group 都做成可折叠项 -->
    <el-collapse v-model="activePropSections">
      <!-- 基础属性 -->
      <el-collapse-item name="basic">
        <template #title>
          <span class="collapse-title">{{ t('editorUi.props.basic') }}</span>
        </template>
        <div class="form-item">
          <label>{{ t('editorUi.props.name') }}</label>
          <el-input
            :model-value="store.selectedComponent.name"
            @update:model-value="(v: string) => updateField('name', v)"
          />
        </div>
      </el-collapse-item>

      <!-- 位置和尺寸 -->
      <el-collapse-item name="layout">
        <template #title>
          <span class="collapse-title">{{ t('editorUi.props.layout') }}</span>
        </template>
        <div class="form-row">
          <div class="form-item">
            <label>X</label>
            <el-input-number
              :model-value="store.selectedComponent.x"
              size="small"
              controls-position="right"
              @update:model-value="(v: number) => updateField('x', v)"
            />
          </div>
          <div class="form-item">
            <label>Y</label>
            <el-input-number
              :model-value="store.selectedComponent.y"
              size="small"
              controls-position="right"
              @update:model-value="(v: number) => updateField('y', v)"
            />
          </div>
        </div>
        <div class="form-row">
          <div class="form-item">
            <label>{{ t('editorUi.props.width') }}</label>
            <el-input-number
              :model-value="store.selectedComponent.width"
              size="small"
              controls-position="right"
              :min="1"
              @update:model-value="(v: number) => updateField('width', v)"
            />
          </div>
          <div class="form-item">
            <label>{{ t('editorUi.props.height') }}</label>
            <el-input-number
              :model-value="store.selectedComponent.height"
              size="small"
              controls-position="right"
              :min="1"
              @update:model-value="(v: number) => updateField('height', v)"
            />
          </div>
        </div>
      </el-collapse-item>

      <!-- 🔑 代码配置：展开后显示编辑/导入/导出按钮，点击编辑弹出 Monaco Editor -->
      <el-collapse-item name="code">
        <template #title>
          <span class="collapse-title">{{ t('editorUi.props.code') }}</span>
        </template>
        <ComponentCodeConfig />
      </el-collapse-item>

      <!-- 层级控制 -->
      <el-collapse-item name="zindex">
        <template #title>
          <span class="collapse-title">{{ t('editorUi.props.zIndex') }}</span>
        </template>
        <div class="layer-actions">
          <el-button
            size="small"
            :disabled="!store.canBringToFront"
            @click="store.bringToFront(store.selectedComponent!.id)"
            >{{ t('editorUi.props.bringToFront') }}</el-button
          >
          <el-button
            size="small"
            :disabled="!store.canMoveUp"
            @click="store.moveUp(store.selectedComponent!.id)"
            >{{ t('editorUi.props.moveUp') }}</el-button
          >
          <el-button
            size="small"
            :disabled="!store.canMoveDown"
            @click="store.moveDown(store.selectedComponent!.id)"
            >{{ t('editorUi.props.moveDown') }}</el-button
          >
          <el-button
            size="small"
            :disabled="!store.canSendToBack"
            @click="store.sendToBack(store.selectedComponent!.id)"
            >{{ t('editorUi.props.sendToBack') }}</el-button
          >
        </div>
      </el-collapse-item>

      <!-- 🔑 分组 / 取消分组 -->
      <el-collapse-item name="group">
        <template #title>
          <span class="collapse-title">{{ t('editorUi.props.group') }}</span>
        </template>
        <GroupActions show-hint />
      </el-collapse-item>

      <!-- 🔑 对齐 / 分布 -->
      <el-collapse-item name="align">
        <template #title>
          <span class="collapse-title">{{ t('editorUi.props.align') }}</span>
        </template>
        <AlignActions />
      </el-collapse-item>

      <!-- 状态控制 -->
      <el-collapse-item name="state">
        <template #title>
          <span class="collapse-title">{{ t('editorUi.props.state') }}</span>
        </template>
        <div class="form-item">
          <div class="form-check">
            <el-checkbox
              :model-value="store.selectedComponent.visible"
              @update:model-value="(v: boolean) => updateField('visible', v)"
              >{{ t('editorUi.props.visible') }}</el-checkbox
            >
          </div>
          <div class="form-check">
            <el-checkbox
              :model-value="store.selectedComponent.locked"
              @update:model-value="(v: boolean) => updateField('locked', v)"
              >{{ t('editorUi.props.locked') }}</el-checkbox
            >
          </div>
        </div>
      </el-collapse-item>

      <!-- 🔑 Tab 轮播容器: 页签归属配置 (仅 tab-container 类型显示) -->
      <el-collapse-item v-if="isTabContainer" name="tab-pages">
        <template #title>
          <span class="collapse-title">{{ t('editorMaterial.ui.tabConfigTitle') }}</span>
        </template>
        <div class="tab-pages">
          <div v-for="(page, idx) in draftPages" :key="page.id" class="tab-page-row">
            <el-input
              v-model="page.name"
              size="small"
              :placeholder="t('editorMaterial.ui.tabName')"
              class="tab-page-row__name"
              @change="commitPages"
            />
            <el-select
              v-model="page.componentIds"
              size="small"
              multiple
              collapse-tags
              collapse-tags-tooltip
              filterable
              :placeholder="t('editorMaterial.ui.tabAssignComponents')"
              class="tab-page-row__assign"
              @change="commitPages"
            >
              <el-option v-for="cid in candidateIds" :key="cid" :label="nameOf(cid)" :value="cid" />
            </el-select>
            <el-button
              link
              type="danger"
              size="small"
              :disabled="draftPages.length <= 1"
              @click="removePage(idx)"
              >{{ t('editorUi.data.delete') }}</el-button
            >
          </div>
          <el-button size="small" @click="addPage">{{
            t('editorMaterial.ui.tabAddPage')
          }}</el-button>
          <div class="tab-pages__hint">{{ t('editorMaterial.ui.tabConfigHint') }}</div>
        </div>
      </el-collapse-item>

      <!-- 🔑 Schema 驱动：按 group 分组渲染组件特有属性（每个 group 也做成一个可折叠项） -->
      <template v-if="currentDefinition">
        <el-collapse-item
          v-for="group in fieldGroups"
          :key="`schema-${group}`"
          :name="`schema-${group}`"
        >
          <template #title>
            <span class="collapse-title">{{ group }}</span>
          </template>
          <PropFieldRenderer
            v-for="field in getGroupFields(group)"
            :key="field.key"
            :field="field"
            :model-value="getProp(field.key)"
            :all-props="store.selectedComponent!.props"
            @update:model-value="(v) => updateProp(field.key, v)"
          />
        </el-collapse-item>
      </template>
    </el-collapse>

    <div v-if="!currentDefinition" class="section section--plain">
      <div class="section-title">{{ t('editorUi.props.componentProps') }}</div>
      <div class="placeholder-text">{{ t('editorUi.props.noProps') }}</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { PropField } from '@/views/bi-editor/component-defs/types'
import { useBiEditorStore } from '@/stores/bi-editor'
import { getDefinition } from '@/views/bi-editor/component-defs'
import {
  collectCandidatesInside,
  normalizePages,
  type TabPageDef,
} from '@/views/bi-editor/composables/tab-container'
import PropFieldRenderer from '../property/PropFieldRenderer.vue'
import ComponentCodeConfig from './ComponentCodeConfig.vue'
import AlignActions from './AlignActions.vue'
import GroupActions from './GroupActions.vue'

const store = useBiEditorStore()
const { t } = useI18n()

/** 默认展开的折叠项（内置固定分类 + 所有 Schema group 全展开） */
const activePropSections = ref<string[]>([])

const currentDefinition = computed(() => {
  const type = store.selectedComponent?.type
  return type ? getDefinition(type) : undefined
})

/** 按 group 分组的字段列表（无 group 的归入"组件属性"默认组） */
const fieldGroups = computed(() => {
  if (!currentDefinition.value) return []
  const groups = new Set<string>()
  for (const field of currentDefinition.value.propsSchema) {
    groups.add(field.group || t('editorUi.props.componentProps'))
  }
  return Array.from(groups)
})

function getGroupFields(group: string): PropField[] {
  if (!currentDefinition.value) return []
  return currentDefinition.value.propsSchema.filter(
    (f) => (f.group || t('editorUi.props.componentProps')) === group,
  )
}

function getProp(key: string): any {
  return store.selectedComponent?.props?.[key]
}

function updateField(field: string, value: any) {
  if (store.selectedId) {
    store.updateComponent(store.selectedId, { [field]: value })
  }
}

function updateProp(key: string, value: any) {
  if (store.selectedId) {
    const comp = store.selectedComponent
    if (comp) {
      store.updateComponent(store.selectedId, {
        props: { ...comp.props, [key]: value },
      })
    }
  }
}

// ====== Tab 轮播容器: 页签配置 (归属组件 + 页签名) ======

const isTabContainer = computed(() => store.selectedComponent?.type === 'tab-container')

const draftPages = ref<TabPageDef[]>([])

/** 几何收纳候选: 完全落在容器矩形内的组件 */
const candidateIds = computed<string[]>(() => {
  const comp = store.selectedComponent
  if (!comp) return []
  return collectCandidatesInside(comp, store.components)
})

function nameOf(id: string): string {
  return store.components.find((c) => c.id === id)?.name ?? id
}

watch(
  () => store.selectedComponent?.props?.pages,
  (next) => {
    draftPages.value = normalizePages(next).map((p) => ({
      ...p,
      componentIds: [...p.componentIds],
    }))
  },
  { immediate: true, deep: true },
)

function commitPages() {
  if (!store.selectedId) return
  store.updateComponent(store.selectedId, {
    props: {
      ...store.selectedComponent?.props,
      pages: draftPages.value.map((p) => ({
        id: p.id,
        name: p.name.trim() || `页签 ${p.id}`,
        componentIds: [...p.componentIds],
      })),
    },
  })
}

function addPage() {
  draftPages.value.push({ id: `page_${Date.now()}`, name: '', componentIds: [] })
  commitPages()
}

function removePage(idx: number) {
  draftPages.value.splice(idx, 1)
  commitPages()
}
</script>

<style scoped lang="less">
@import './shared.less';

/* 🔑 Tab 页签配置 */
.tab-pages {
  display: flex;
  flex-direction: column;
  gap: 8px;

  .tab-page-row {
    display: flex;
    align-items: center;
    gap: 6px;

    &__name {
      flex: 0 0 110px;
    }

    &__assign {
      flex: 1;
      min-width: 0;
    }
  }

  &__hint {
    font-size: 11px;
    line-height: 1.5;
    color: var(--bi-text-muted, #6b7280);
  }
}

/* 🔑 属性面板的折叠样式（保持和 LeftPanel 视觉一致） */
.props-section :deep(.el-collapse) {
  border-top: none;
  border-bottom: none;
  background: transparent;
}

.props-section :deep(.el-collapse-item) {
  border-bottom: 1px solid var(--bi-border-color, #374151);
  background: transparent;
  margin-bottom: 4px;
}

.props-section :deep(.el-collapse-item__header) {
  height: 30px;
  line-height: 30px;
  padding: 0 4px;
  background: transparent;
  border-bottom: none;
  color: var(--bi-text-muted, #6b7280);
  font-weight: 600;
}

.props-section :deep(.el-collapse-item__wrap) {
  border-bottom: none;
  background: transparent;
  will-change: auto;
}

.props-section :deep(.el-collapse-item__content) {
  padding: 8px 4px 14px;
  background: transparent;
  color: inherit;
}

.layer-actions {
  display: flex;
  gap: 6px;
}

:deep(.layer-actions .el-button) {
  flex: 1;
  min-width: 50px;
}
</style>
