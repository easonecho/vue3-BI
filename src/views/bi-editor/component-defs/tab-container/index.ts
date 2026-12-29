import type { ComponentDefinition } from '../types'
import Widget from './Widget.vue'

import i18n from '@/i18n'

const t = (key: string) => i18n.global.t(key)

/** 默认页签配置 (2 页; 组件归属由用户在画布上配置) */
const DEFAULT_PAGES = [
  { id: 'page_1', name: '页签 1', componentIds: [] },
  { id: 'page_2', name: '页签 2', componentIds: [] },
]

export const tabContainerDefinition: ComponentDefinition = {
  type: 'tab-container',
  meta: {
    get name() {
      return t('editorMaterial.meta.tabContainer')
    },
    category: 'basic',
    icon: 'Grid',
    defaultWidth: 640,
    defaultHeight: 400,
  },
  widget: Widget,
  propsSchema: [
    {
      key: 'autoRotate',
      get label() {
        return t('editorMaterial.ui.autoRotate')
      },
      type: 'switch',
      default: false,
      get group() {
        return t('editorMaterial.ui.carousel')
      },
      get tip() {
        return t('editorMaterial.ui.tabAutoRotateTip')
      },
    },
    {
      key: 'interval',
      get label() {
        return t('editorMaterial.ui.switchIntervalMs')
      },
      type: 'slider',
      min: 1000,
      max: 10000,
      step: 500,
      default: 3000,
      get group() {
        return t('editorMaterial.ui.carousel')
      },
    },
    {
      key: 'barHeight',
      get label() {
        return t('editorMaterial.ui.tabBarHeight')
      },
      type: 'number',
      min: 28,
      max: 80,
      default: 40,
      get group() {
        return t('editorMaterial.ui.style')
      },
    },
    {
      key: 'barBg',
      get label() {
        return t('editorMaterial.ui.backgroundColor')
      },
      type: 'colorpicker',
      default: '#1f2937',
      get group() {
        return t('editorMaterial.ui.color')
      },
    },
    {
      key: 'activeColor',
      get label() {
        return t('editorMaterial.ui.tabActiveColor')
      },
      type: 'colorpicker',
      default: '#22d3ee',
      get group() {
        return t('editorMaterial.ui.color')
      },
    },
    {
      key: 'textColor',
      get label() {
        return t('editorMaterial.ui.tabTextColor')
      },
      type: 'colorpicker',
      default: '#e5e7eb',
      get group() {
        return t('editorMaterial.ui.color')
      },
    },
  ],
  extraDefaults: {
    pages: DEFAULT_PAGES,
    activePage: 'page_1',
  },
  defaultStyle: {},
}

export default tabContainerDefinition
