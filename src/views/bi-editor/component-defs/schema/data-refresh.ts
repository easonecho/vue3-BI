import type { PropField } from './props'

import i18n from '@/i18n'

const t = (key: string) => i18n.global.t(key)

/**
 * 🔑 组件级自动刷新间隔（秒）。
 *   仅预览 / 大屏场景生效；页面隐藏时暂停，避免后台标签页持续请求。
 *   useDatasetBinding 读取 comp.props.refreshInterval 并独立定时刷新本组件数据。
 */
export const dataRefreshSchema: PropField[] = [
  {
    key: 'refreshInterval',
    get label() {
      return t('editorMaterial.ui.autoRefreshInterval')
    },
    type: 'number',
    default: 0,
    min: 0,
    max: 3600,
    step: 5,
    get group() {
      return t('editorMaterial.ui.dataRefresh')
    },
    get tip() {
      return t('editorMaterial.ui.autoRefreshIntervalTip')
    },
  },
]
