<template>
  <div class="approval-page">
    <div class="approval-header">
      <div class="header-text">
        <h2>{{ t('approval.centerTitle') }}</h2>
        <p>{{ t('approval.centerSubtitle') }}</p>
      </div>
      <div class="header-actions">
        <el-switch
          v-if="config.canApprove"
          v-model="onlyMine"
          :active-text="t('approval.onlyMine')"
          @change="handleFilterChange"
        />
        <el-button :loading="loading" @click="loadList">
          <el-icon><Refresh /></el-icon>
          <span>{{ t('approval.refresh') }}</span>
        </el-button>
      </div>
    </div>

    <el-alert
      v-if="!config.required"
      type="info"
      :closable="false"
      :title="t('approval.disabledTip')"
      class="approval-alert"
    />

    <div class="approval-filter">
      <el-radio-group v-model="statusFilter" @change="handleFilterChange">
        <el-radio-button :value="-1">{{ t('approval.all') }}</el-radio-button>
        <el-radio-button :value="0">
          {{ t('approval.pending') }} ({{ counts.pending }})
        </el-radio-button>
        <el-radio-button :value="1">
          {{ t('approval.approved') }} ({{ counts.approved }})
        </el-radio-button>
        <el-radio-button :value="2">
          {{ t('approval.rejected') }} ({{ counts.rejected }})
        </el-radio-button>
        <el-radio-button :value="3">
          {{ t('approval.withdrawn') }} ({{ counts.withdrawn }})
        </el-radio-button>
      </el-radio-group>
      <el-input
        v-model="keyword"
        class="keyword-input"
        clearable
        :placeholder="t('approval.dashboard')"
        @keyup.enter="handleFilterChange"
        @clear="handleFilterChange"
      >
        <template #append>
          <el-button :aria-label="t('common.search')" @click="handleFilterChange">
            <el-icon><Search /></el-icon>
          </el-button>
        </template>
      </el-input>
    </div>

    <el-table
      v-loading="loading"
      :data="list"
      row-key="id"
      :empty-text="t('approval.empty')"
      class="approval-table"
    >
      <el-table-column :label="t('approval.dashboard')" min-width="220">
        <template #default="{ row }">
          <button type="button" class="dashboard-link" @click="openPreview(row)">
            {{ row.dashboard?.name || t('approval.missingDashboard') }}
          </button>
        </template>
      </el-table-column>
      <el-table-column :label="t('approval.submitter')" width="140">
        <template #default="{ row }">{{ displayUser(row.submitter) }}</template>
      </el-table-column>
      <el-table-column :label="t('approval.submittedAt')" width="170">
        <template #default="{ row }">{{ formatDateTime(row.createdAt) }}</template>
      </el-table-column>
      <el-table-column :label="t('approval.status')" width="110">
        <template #default="{ row }">
          <el-tag size="small" :type="statusTagType(row.status)">
            {{ statusLabel(row.status) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column :label="t('approval.approver')" width="140">
        <template #default="{ row }">
          {{ row.approver ? displayUser(row.approver) : '-' }}
        </template>
      </el-table-column>
      <el-table-column :label="t('approval.decidedAt')" width="170">
        <template #default="{ row }">
          {{ row.decidedAt ? formatDateTime(row.decidedAt) : '-' }}
        </template>
      </el-table-column>
      <el-table-column
        :label="t('approval.remark')"
        min-width="160"
        show-overflow-tooltip
      >
        <template #default="{ row }">{{ row.approveRemark || '-' }}</template>
      </el-table-column>
      <el-table-column :label="t('approval.actions')" width="220" fixed="right">
        <template #default="{ row }">
          <template v-if="row.status === 0">
            <el-button
              v-if="config.canApprove"
              link
              type="success"
              size="small"
              @click="openDecide(row, 'approve')"
            >
              {{ t('approval.approve') }}
            </el-button>
            <el-button
              v-if="config.canApprove"
              link
              type="danger"
              size="small"
              @click="openDecide(row, 'reject')"
            >
              {{ t('approval.reject') }}
            </el-button>
            <el-button
              v-if="isMySubmission(row)"
              link
              size="small"
              @click="handleWithdraw(row)"
            >
              {{ t('approval.withdraw') }}
            </el-button>
          </template>
          <el-button link size="small" @click="openPreview(row)">
            {{ t('approval.preview') }}
          </el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-pagination
      v-if="total > pageSize"
      v-model:current-page="page"
      :page-size="pageSize"
      :total="total"
      layout="prev, pager, next"
      class="approval-pagination"
      @current-change="loadList"
    />

    <el-dialog
      v-model="dialogVisible"
      :title="dialogMode === 'approve' ? t('approval.approveTitle') : t('approval.rejectTitle')"
      width="480px"
    >
      <p class="dialog-dashboard">{{ dialogTarget?.dashboard?.name }}</p>
      <el-input
        v-model="dialogRemark"
        type="textarea"
        :rows="3"
        maxlength="500"
        show-word-limit
        :placeholder="
          dialogMode === 'approve' ? t('approval.approvePrompt') : t('approval.rejectPrompt')
        "
      />
      <template #footer>
        <el-button @click="dialogVisible = false">{{ t('common.cancel') }}</el-button>
        <el-button
          :type="dialogMode === 'approve' ? 'success' : 'danger'"
          :loading="dialogSubmitting"
          @click="confirmDecide"
        >
          {{ dialogMode === 'approve' ? t('approval.approve') : t('approval.reject') }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Refresh, Search } from '@element-plus/icons-vue'
import {
  approveDashboardApproval,
  getApprovalConfig,
  getApprovalList,
  rejectDashboardApproval,
  withdrawDashboardApproval,
  type ApprovalConfig,
  type ApprovalCounts,
  type ApprovalStatus,
  type DashboardApproval,
} from '@/api/dashboard-approval'
import { useUserStore } from '@/stores/user'
import { formatDateTime } from '@/utils/locale-format'

const router = useRouter()
const { t } = useI18n()
const userStore = useUserStore()

const loading = ref(false)
const list = ref<DashboardApproval[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(10)
const statusFilter = ref<number>(-1)
const onlyMine = ref(false)
const keyword = ref('')
const config = reactive<ApprovalConfig>({ required: false, canApprove: false, canSubmit: false })
const counts = reactive<ApprovalCounts>({
  pending: 0,
  approved: 0,
  rejected: 0,
  withdrawn: 0,
})

/** 快速切换筛选时丢弃过期响应 */
let requestSeq = 0

const dialogVisible = ref(false)
const dialogMode = ref<'approve' | 'reject'>('approve')
const dialogTarget = ref<DashboardApproval | null>(null)
const dialogRemark = ref('')
const dialogSubmitting = ref(false)

function displayUser(user?: { username: string; nickname?: string | null } | null) {
  if (!user) return '-'
  return user.nickname || user.username
}

function isMySubmission(row: DashboardApproval) {
  return row.submitterId === userStore.userInfo?.id
}

function statusLabel(status: number) {
  if (status === 0) return t('approval.pending')
  if (status === 1) return t('approval.approved')
  if (status === 2) return t('approval.rejected')
  return t('approval.withdrawn')
}

function statusTagType(status: number) {
  if (status === 0) return 'warning'
  if (status === 1) return 'success'
  if (status === 2) return 'danger'
  return 'info'
}

async function loadConfig() {
  try {
    const res = await getApprovalConfig()
    Object.assign(config, res.data)
  } catch {
    // 配置加载失败时按未启用处理，列表仍可展示历史记录
  }
}

async function loadList() {
  const seq = ++requestSeq
  loading.value = true
  try {
    const res = await getApprovalList({
      page: page.value,
      pageSize: pageSize.value,
      ...(statusFilter.value >= 0 ? { status: statusFilter.value as ApprovalStatus } : {}),
      ...(onlyMine.value ? { onlyMine: true } : {}),
      ...(keyword.value.trim() ? { keyword: keyword.value.trim() } : {}),
    })
    if (seq !== requestSeq) return
    list.value = res.data.list
    total.value = res.data.total
    if (res.data.counts) Object.assign(counts, res.data.counts)
  } catch {
    if (seq === requestSeq) {
      ElMessage.error(t('approval.loadFailed'))
      list.value = []
      total.value = 0
    }
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

function handleFilterChange() {
  page.value = 1
  void loadList()
}

function openPreview(row: DashboardApproval) {
  if (!row.dashboard?.id) {
    ElMessage.warning(t('approval.missingDashboard'))
    return
  }
  router.push(`/preview/${row.dashboard.id}`)
}

function openDecide(row: DashboardApproval, mode: 'approve' | 'reject') {
  dialogTarget.value = row
  dialogMode.value = mode
  dialogRemark.value = ''
  dialogVisible.value = true
}

async function confirmDecide() {
  const target = dialogTarget.value
  if (!target) return
  const remark = dialogRemark.value.trim()
  if (dialogMode.value === 'reject' && !remark) {
    ElMessage.warning(t('approval.rejectRequired'))
    return
  }
  dialogSubmitting.value = true
  try {
    if (dialogMode.value === 'approve') {
      await approveDashboardApproval(target.id, remark || undefined)
      ElMessage.success(t('approval.approveSuccess'))
    } else {
      await rejectDashboardApproval(target.id, remark)
      ElMessage.success(t('approval.rejectSuccess'))
    }
    dialogVisible.value = false
    void loadList()
  } catch {
    // 错误提示由 request 拦截器统一处理
  } finally {
    dialogSubmitting.value = false
  }
}

async function handleWithdraw(row: DashboardApproval) {
  try {
    await ElMessageBox.confirm(
      t('approval.withdrawConfirm'),
      t('approval.withdraw'),
      {
        type: 'warning',
        confirmButtonText: t('approval.withdraw'),
        cancelButtonText: t('common.cancel'),
      },
    )
  } catch {
    return
  }
  try {
    await withdrawDashboardApproval(row.id)
    ElMessage.success(t('approval.withdrawSuccess'))
    void loadList()
  } catch {
    // 错误提示由 request 拦截器统一处理
  }
}

onMounted(async () => {
  await loadConfig()
  await loadList()
})
</script>

<style scoped lang="less">
.approval-page {
  padding: 16px;
}

.approval-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;

  h2 {
    margin: 0;
    font-size: 20px;
    color: var(--bi-text-primary);
  }

  p {
    margin: 6px 0 0;
    font-size: 13px;
    color: var(--bi-text-secondary);
  }
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-shrink: 0;
}

.approval-alert {
  margin-bottom: 12px;
}

.approval-filter {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.keyword-input {
  width: 260px;
}

.approval-table {
  width: 100%;
}

.dashboard-link {
  padding: 0;
  border: none;
  background: transparent;
  color: var(--bi-accent);
  font-size: 13px;
  cursor: pointer;
  text-align: left;

  &:hover {
    text-decoration: underline;
  }
}

.approval-pagination {
  margin-top: 16px;
  justify-content: flex-end;
}

.dialog-dashboard {
  margin: 0 0 10px;
  font-size: 13px;
  color: var(--bi-text-secondary);
}

@media (max-width: 768px) {
  .approval-page {
    padding: 12px;
  }

  .approval-header {
    flex-direction: column;
  }

  .keyword-input {
    width: 100%;
  }
}
</style>
