import type { PropField } from '../props'
import { chartAnnotationSchema } from './annotation'
import { chartAnimationSchema } from './animation'
import { chartConditionalFormatSchema } from './conditional-format'
import { dataRefreshSchema } from '../data-refresh'
import { chartGridSchema } from './grid'
import { chartLegendSchema } from './legend'
import { chartTitleSchema } from './title'
import { chartTooltipSchema } from './tooltip'

import i18n from '@/i18n'

const t = (key: string) => i18n.global.t(key)

/**
 * 🔑 所有图表通用 Schema（标题 / 图例 / 提示框 / 动画 / 画布内边距 / 注释）。
 *   饼图、仪表盘等无坐标轴图表直接复用此 Schema。
 */
export const chartCommonSchema: PropField[] = [
  ...chartTitleSchema,
  ...chartLegendSchema,
  ...chartTooltipSchema,
  ...chartAnimationSchema,
  ...chartGridSchema,
  ...chartAnnotationSchema,
  ...chartConditionalFormatSchema,
  ...dataRefreshSchema,
  {
    key: 'clickAction',
    get label() {
      return t('editorMaterial.ui.clickAction')
    },
    type: 'select',
    default: 'auto',
    options: [
      {
        get label() {
          return t('editorMaterial.ui.linkDrillDownDefault')
        },
        value: 'auto',
      },
      {
        get label() {
          return t('editorMaterial.ui.openDetails')
        },
        value: 'detail',
      },
      {
        get label() {
          return t('editorMaterial.ui.openUrl')
        },
        value: 'url',
      },
      {
        get label() {
          return t('editorMaterial.ui.openDashboard')
        },
        value: 'dashboard',
      },
    ],
    get group() {
      return t('editorMaterial.ui.interaction')
    },
    get tip() {
      return t('editorMaterial.ui.clickActionTip')
    },
  },
  {
    key: 'clickUrl',
    get label() {
      return t('editorMaterial.ui.clickUrl')
    },
    type: 'input',
    default: '',
    placeholder: 'https://example.com/detail?id={value}',
    visibleWhen: { field: 'clickAction', equals: 'url' },
    get group() {
      return t('editorMaterial.ui.interaction')
    },
    get tip() {
      return t('editorMaterial.ui.clickUrlTip')
    },
  },
  {
    key: 'targetDashboardId',
    get label() {
      return t('editorMaterial.ui.targetDashboard')
    },
    type: 'dashboard',
    default: null,
    visibleWhen: { field: 'clickAction', equals: 'dashboard' },
    get group() {
      return t('editorMaterial.ui.interaction')
    },
    get tip() {
      return t('editorMaterial.ui.targetDashboardTip')
    },
  },
  {
    key: 'clickOpenMode',
    get label() {
      return t('editorMaterial.ui.clickOpenMode')
    },
    type: 'select',
    default: '_blank',
    visibleWhen: { field: 'clickAction', in: ['url', 'dashboard'] },
    options: [
      {
        get label() {
          return t('editorMaterial.ui.openModeBlank')
        },
        value: '_blank',
      },
      {
        get label() {
          return t('editorMaterial.ui.openModeSelf')
        },
        value: '_self',
      },
    ],
    get group() {
      return t('editorMaterial.ui.interaction')
    },
  },
  {
    key: 'linkTrigger',
    get label() {
      return t('editorMaterial.ui.linkTrigger')
    },
    type: 'select',
    default: 'click',
    options: [
      {
        get label() {
          return t('editorMaterial.ui.linkTriggerClick')
        },
        value: 'click',
      },
      {
        get label() {
          return t('editorMaterial.ui.linkTriggerDblclick')
        },
        value: 'dblclick',
      },
    ],
    get group() {
      return t('editorMaterial.ui.interaction')
    },
    get tip() {
      return t('editorMaterial.ui.linkTriggerTip')
    },
  },
]
