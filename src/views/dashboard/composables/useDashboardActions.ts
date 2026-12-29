import { ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { Router } from 'vue-router'
import i18n from '@/i18n'
import { copyDashboard, deleteDashboard, updateDashboard } from '@/api/dashboard'
import {
  getApprovalConfig,
  submitDashboardApproval,
  withdrawDashboardApproval,
  type ApprovalConfig,
} from '@/api/dashboard-approval'
import type { Dashboard } from '@/api/types'
import { removeRecentDashboard, renameRecentDashboard } from '@/utils/recent-dashboards'

export interface DashboardActionsDeps {
  router: Router
  reload: () => void | Promise<void>
  /** 删除成功后由列表层执行页码回退与刷新 */
  onDeleted: () => void | Promise<void>
  loadGroups: () => void | Promise<void>
  /** 最近访问记录变化后通知列表刷新 */
  onRecentChanged?: () => void
}

/**
 * 🔑 看板卡片操作与各类弹窗状态。
 *
 * 从 dashboard/index.vue 抽出：导航、重命名/复制/发布/公开/删除，
 * 分组管理、移动分组、存为模板、分享、定时报表、版本管理弹窗。
 */
export function useDashboardActions(deps: DashboardActionsDeps) {
  const { router, reload, onDeleted, loadGroups, onRecentChanged } = deps

  // 定时报表订阅
  const reportVisible = ref(false)
  const reportTarget = ref<Dashboard | null>(null)

  // 版本管理
  const versionVisible = ref(false)
  const versionTarget = ref<Dashboard | null>(null)

  // 重命名对话框
  const renameVisible = ref(false)
  const renameValue = ref('')
  const renameTarget = ref<Dashboard | null>(null)
  const renaming = ref(false)

  // 新建对话框
  const createVisible = ref(false)

  // 分享对话框
  const shareVisible = ref(false)
  const shareTarget = ref<Dashboard | null>(null)

  // 看板级权限 (ACL)
  const aclVisible = ref(false)
  const aclTarget = ref<Dashboard | null>(null)

  // P2-3: 分组管理
  const groupDialogVisible = ref(false)
  const moveGroupVisible = ref(false)
  const moveGroupTarget = ref<Dashboard | null>(null)

  // P2-3: 存为模板
  const saveTplVisible = ref(false)
  const saveTplTarget = ref<Dashboard | null>(null)

  // P2-3: 数据血缘 (按看板聚焦)
  const lineageVisible = ref(false)
  const lineageTarget = ref<Dashboard | null>(null)

  // 发布审批配置: 决定「发布」按钮走直接发布还是提交审批
  const approvalConfig = ref<ApprovalConfig>({
    required: false,
    canApprove: false,
    canSubmit: false,
  })

  async function loadApprovalConfig() {
    try {
      const res = await getApprovalConfig()
      approvalConfig.value = res.data
    } catch {
      // 配置加载失败时按未启用处理，保持原有发布行为
    }
  }

  function handleEdit(id: number) {
    router.push(`/bi-editor/${id}`)
  }

  function handlePreview(id: number) {
    router.push(`/preview/${id}`)
  }

  function openCreateDialog() {
    createVisible.value = true
  }

  function openGroupDialog() {
    groupDialogVisible.value = true
    void loadGroups()
  }

  function handleCommand(cmd: string, item: Dashboard) {
    if (cmd === 'rename') {
      renameTarget.value = item
      renameValue.value = item.name
      renameVisible.value = true
    } else if (cmd === 'copy') {
      void handleCopy(item)
    } else if (cmd === 'moveGroup') {
      moveGroupTarget.value = item
      moveGroupVisible.value = true
    } else if (cmd === 'saveAsTemplate') {
      saveTplTarget.value = item
      saveTplVisible.value = true
    } else if (cmd === 'share') {
      shareTarget.value = item
      shareVisible.value = true
    } else if (cmd === 'acl') {
      aclTarget.value = item
      aclVisible.value = true
    } else if (cmd === 'report') {
      reportTarget.value = item
      reportVisible.value = true
    } else if (cmd === 'versions') {
      versionTarget.value = item
      versionVisible.value = true
    } else if (cmd === 'lineage') {
      lineageTarget.value = item
      lineageVisible.value = true
    } else if (cmd === 'delete') {
      void handleDelete(item)
    } else if (cmd === 'toggleStatus') {
      void handleToggleStatus(item)
    } else if (cmd === 'togglePublic') {
      void handleTogglePublic(item)
    }
  }

  async function confirmRename() {
    if (!renameTarget.value) return
    const name = renameValue.value.trim()
    if (!name) {
      ElMessage.warning(i18n.global.t('dashboard.nameRequired'))
      return
    }
    renaming.value = true
    try {
      await updateDashboard(renameTarget.value.id, { name })
      renameRecentDashboard(renameTarget.value.id, name)
      onRecentChanged?.()
      ElMessage.success(i18n.global.t('dashboard.renameSuccess'))
      renameVisible.value = false
      void reload()
    } catch {
      // 错误提示由 request 拦截器统一处理
    } finally {
      renaming.value = false
    }
  }

  async function handleCopy(item: Dashboard) {
    try {
      await ElMessageBox.confirm(
        i18n.global.t('dashboard.copyConfirm', { name: item.name }),
        i18n.global.t('dashboard.copyTitle'),
        {
          type: 'info',
          confirmButtonText: i18n.global.t('dashboard.copyBtn'),
          cancelButtonText: i18n.global.t('common.cancel'),
        },
      )
      await copyDashboard(item.id)
      ElMessage.success(i18n.global.t('dashboard.copySuccess'))
      void reload()
    } catch {
      // 用户取消或请求失败
    }
  }

  async function handleToggleStatus(item: Dashboard) {
    const next = item.status === 1 ? 0 : 1
    // 🔑 发布门禁: 审批开启且当前用户不是审批人 → 改为提交审批
    if (next === 1 && approvalConfig.value.required && !approvalConfig.value.canApprove) {
      const pending = item.approvals?.[0]
      // 已有待审批单: 提交人可撤回, 其他人不可重复提交
      if (pending?.status === 0) {
        try {
          await ElMessageBox.confirm(
            i18n.global.t('approval.withdrawConfirm'),
            i18n.global.t('approval.withdraw'),
            {
              type: 'warning',
              confirmButtonText: i18n.global.t('approval.withdraw'),
              cancelButtonText: i18n.global.t('common.cancel'),
            },
          )
          await withdrawDashboardApproval(pending.id)
          ElMessage.success(i18n.global.t('approval.withdrawSuccess'))
          void reload()
        } catch {
          // 用户取消或请求失败（错误提示由拦截器统一处理）
        }
        return
      }
      try {
        const { value } = await ElMessageBox.prompt(
          i18n.global.t('approval.submitPrompt'),
          i18n.global.t('approval.submitTitle'),
          {
            confirmButtonText: i18n.global.t('approval.submit'),
            cancelButtonText: i18n.global.t('common.cancel'),
            inputType: 'textarea',
            inputPlaceholder: i18n.global.t('approval.submitRemark'),
          },
        )
        await submitDashboardApproval(item.id, value?.trim() || undefined)
        ElMessage.success(i18n.global.t('approval.submitSuccess'))
        void reload()
      } catch {
        // 用户取消或请求失败（错误提示由拦截器统一处理）
      }
      return
    }
    try {
      await updateDashboard(item.id, { status: next })
      ElMessage.success(
        i18n.global.t(next === 1 ? 'dashboard.publishedAction' : 'dashboard.draftAction'),
      )
      void reload()
    } catch {
      // 错误提示由 request 拦截器统一处理
    }
  }

  async function handleTogglePublic(item: Dashboard) {
    const next = !item.isPublic
    try {
      await updateDashboard(item.id, { isPublic: next })
      ElMessage.success(
        i18n.global.t(next ? 'dashboard.setPublicDone' : 'dashboard.setPrivateDone'),
      )
      void reload()
    } catch {
      // 错误提示由 request 拦截器统一处理
    }
  }

  async function handleDelete(item: Dashboard) {
    try {
      await ElMessageBox.confirm(
        i18n.global.t('dashboard.deleteConfirm', { name: item.name }),
        i18n.global.t('dashboard.deleteTitle'),
        {
          type: 'warning',
          confirmButtonText: i18n.global.t('dashboard.deleteBtn'),
          cancelButtonText: i18n.global.t('common.cancel'),
        },
      )
      await deleteDashboard(item.id)
      removeRecentDashboard(item.id)
      onRecentChanged?.()
      ElMessage.success(i18n.global.t('dashboard.deleteSuccess'))
      void onDeleted()
    } catch {
      // 用户取消删除,无需处理
    }
  }

  return {
    reportVisible,
    reportTarget,
    versionVisible,
    versionTarget,
    renameVisible,
    renameValue,
    renameTarget,
    renaming,
    createVisible,
    shareVisible,
    shareTarget,
    groupDialogVisible,
    moveGroupVisible,
    moveGroupTarget,
    saveTplVisible,
    saveTplTarget,
    lineageVisible,
    lineageTarget,
    aclVisible,
    aclTarget,
    approvalConfig,
    loadApprovalConfig,
    handleEdit,
    handlePreview,
    openCreateDialog,
    openGroupDialog,
    handleCommand,
    confirmRename,
    handleCopy,
    handleToggleStatus,
    handleTogglePublic,
    handleDelete,
  }
}
