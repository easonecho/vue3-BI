<template>
  <div class="role-manage-page">
    <el-card class="page-card" shadow="never">
      <div class="filter-bar">
        <el-input
          v-model="filters.keyword"
          :placeholder="t('rolePage.searchPlaceholder')"
          clearable
          style="width: 260px"
          :prefix-icon="Search"
          @keyup.enter="handleSearch"
          @clear="handleSearch"
        />
        <el-button type="primary" @click="handleSearch"
          ><el-icon><Search /></el-icon>&nbsp;{{ t('rolePage.query') }}</el-button
        >
        <el-button @click="handleReset"
          ><el-icon><Refresh /></el-icon>&nbsp;{{ t('common.reset') }}</el-button
        >
        <div class="spacer" />
        <el-button v-permission="'system:role:add'" type="success" @click="openCreateDialog"
          ><el-icon><Plus /></el-icon>&nbsp;{{ t('rolePage.create') }}</el-button
        >
      </div>
      <el-table v-loading="loading" :data="list" style="margin-top: 16px" stripe border>
        <el-table-column prop="id" label="ID" width="70" align="center" />
        <el-table-column prop="name" :label="t('rolePage.name')" min-width="120" />
        <el-table-column prop="code" :label="t('rolePage.code')" min-width="120">
          <template #default="{ row }">
            <el-tag size="small" :type="codeTagType(row.code)" effect="light">{{
              row.code
            }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column :label="t('rolePage.dsType')" width="120" align="center">
          <template #default="{ row }">
            <el-tag size="small" :type="dsTypeMap[row.dsType || 'all']?.type">{{
              dsTypeMap[row.dsType || 'all']?.label
            }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column :label="t('rolePage.relatedUsers')" width="100" align="center">
          <template #default="{ row }">{{
            (row._count?.users ?? 0) + (row._count?.userRoles ?? 0)
          }}</template>
        </el-table-column>
        <el-table-column
          prop="description"
          :label="t('rolePage.description')"
          min-width="200"
          show-overflow-tooltip
        />
        <el-table-column
          prop="createdAt"
          :label="t('rolePage.createdAt')"
          width="170"
          align="center"
        />
        <el-table-column :label="t('common.actions')" width="260" fixed="right" align="center">
          <template #default="{ row }">
            <el-button
              v-permission="'system:role:edit'"
              link
              type="primary"
              size="small"
              :disabled="isBuiltin(row.id)"
              @click="openEditDialog(row)"
              >{{ t('common.edit') }}</el-button
            >
            <el-button
              v-permission="'system:role:menu'"
              link
              type="warning"
              size="small"
              @click="openMenuDialog(row)"
              >{{ t('rolePage.assignMenu') }}</el-button
            >
            <el-popconfirm
              v-if="!isBuiltin(row.id)"
              :title="t('rolePage.deleteConfirm')"
              confirm-button-type="danger"
              @confirm="handleDelete(row)"
            >
              <template #reference>
                <el-button v-permission="'system:role:remove'" link type="danger" size="small">{{
                  t('common.delete')
                }}</el-button>
              </template>
            </el-popconfirm>
            <el-tooltip v-else :content="t('rolePage.builtinNoDelete')" placement="top">
              <el-button link type="info" size="small" disabled>{{ t('common.delete') }}</el-button>
            </el-tooltip>
          </template>
        </el-table-column>
      </el-table>
      <div class="pagination-bar">
        <el-pagination
          v-model:current-page="page"
          v-model:page-size="pageSize"
          :total="total"
          :page-sizes="[10, 20, 50]"
          layout="total, sizes, prev, pager, next"
          background
          @size-change="loadList"
          @current-change="loadList"
        />
      </div>
    </el-card>

    <!-- 新增/编辑角色弹窗 -->
    <el-dialog
      v-model="dialogVisible"
      :title="mode === 'create' ? t('rolePage.create') : t('rolePage.editTitle')"
      width="520px"
      destroy-on-close
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-width="90px">
        <el-form-item :label="t('rolePage.roleName')" prop="name">
          <el-input
            v-model="form.name"
            maxlength="50"
            show-word-limit
            :placeholder="t('rolePage.namePlaceholder')"
          />
        </el-form-item>
        <el-form-item :label="t('rolePage.roleCode')" prop="code">
          <el-input
            v-model="form.code"
            :disabled="mode === 'edit'"
            maxlength="50"
            show-word-limit
            :placeholder="t('rolePage.codePlaceholder')"
          />
        </el-form-item>
        <el-form-item :label="t('rolePage.dsType')" prop="dsType">
          <el-select v-model="form.dsType" style="width: 100%">
            <el-option
              v-for="(v, k) in dsTypeMap"
              :key="k"
              :label="`${v.label} - ${v.desc}`"
              :value="k"
            />
          </el-select>
        </el-form-item>
        <el-form-item :label="t('rolePage.description')" prop="description">
          <el-input
            v-model="form.description"
            type="textarea"
            :rows="2"
            maxlength="200"
            show-word-limit
          />
        </el-form-item>
        <el-form-item :label="t('rolePage.permissions')">
          <el-input
            v-model="permissionsText"
            type="textarea"
            :rows="3"
            :placeholder="t('rolePage.permissionsPlaceholder')"
          />
          <div style="color: #9ca3af; font-size: 12px; margin-top: 4px">
            {{ t('rolePage.permissionsHint') }}
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">{{ t('common.cancel') }}</el-button>
        <el-button type="primary" :loading="submitting" @click="submitForm">{{
          t('rolePage.confirm')
        }}</el-button>
      </template>
    </el-dialog>

    <!-- 分配菜单弹窗 -->
    <el-dialog
      v-model="menuDialogVisible"
      :title="t('rolePage.assignMenuTitle')"
      width="480px"
      destroy-on-close
    >
      <div v-loading="menuLoading">
        <p style="color: #6b7280; margin-bottom: 12px; font-size: 13px">
          {{ t('rolePage.currentRole') }} <strong>{{ menuRole?.name }}</strong>
        </p>
        <el-tree
          ref="menuTreeRef"
          :data="menuTreeData"
          show-checkbox
          node-key="id"
          :props="{ label: 'name', children: 'children' }"
          default-expand-all
          check-strictly
        />
      </div>
      <template #footer>
        <el-button @click="menuDialogVisible = false">{{ t('common.cancel') }}</el-button>
        <el-button type="primary" :loading="menuSubmitting" @click="submitMenuAssign">{{
          t('rolePage.confirm')
        }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, type FormInstance, type FormRules } from 'element-plus'
import { Search, Refresh, Plus } from '@element-plus/icons-vue'
import { getRoleList, createRole, updateRole, deleteRole } from '@/api/role'
import { getMenuTreeSelect, getRoleMenuIds, assignRoleMenus, type MenuTreeNode } from '@/api/menu'
import type { Role } from '@/api/types'

const { t } = useI18n()

const BUILTIN = new Set([1, 2, 3])
const isBuiltin = (id: number) => BUILTIN.has(id)

const dsTypeMap = computed<
  Record<string, { label: string; type: 'success' | 'info' | 'warning' | 'primary'; desc: string }>
>(() => ({
  all: { label: t('rolePage.dsAll'), type: 'success', desc: t('rolePage.dsAllDesc') },
  oneself: { label: t('rolePage.dsOneself'), type: 'info', desc: t('rolePage.dsOneselfDesc') },
  subordinate: {
    label: t('rolePage.dsSubordinate'),
    type: 'primary',
    desc: t('rolePage.dsSubordinateDesc'),
  },
  custom: { label: t('rolePage.dsCustom'), type: 'warning', desc: t('rolePage.dsCustomDesc') },
}))

const loading = ref(false)
const list = ref<Role[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(10)
const filters = reactive<{ keyword?: string }>({ keyword: '' })

async function loadList() {
  loading.value = true
  try {
    const res = await getRoleList({
      page: page.value,
      pageSize: pageSize.value,
      keyword: filters.keyword || undefined,
    })
    list.value = res.data.list
    total.value = res.data.total
  } catch {
    // 拦截器已 toast，保持空列表避免 rejection 逃逸到 ErrorBoundary（挂载期防整页接管）
  } finally {
    loading.value = false
  }
}
function handleSearch() {
  page.value = 1
  loadList()
}
function handleReset() {
  filters.keyword = ''
  handleSearch()
}

function codeTagType(code?: string) {
  if (!code) return 'info' as const
  const c = code.toUpperCase()
  if (c.includes('ADMIN')) return 'danger'
  if (c.includes('VIEWER')) return 'info'
  if (c.includes('EDITOR')) return 'success'
  return 'primary'
}

// ----------- 新增/编辑弹窗 -----------
const dialogVisible = ref(false)
const mode = ref<'create' | 'edit'>('create')
const submitting = ref(false)
const formRef = ref<FormInstance>()
const form = reactive<Partial<Role> & { name: string; code: string; dsType: Role['dsType'] }>({
  id: undefined,
  name: '',
  code: '',
  description: '',
  dsType: 'all',
  permissions: [],
})
const permissionsText = ref('')
const rules = computed<FormRules>(() => ({
  name: [{ required: true, message: t('rolePage.nameRequired'), trigger: 'blur' }],
  code: [{ required: true, message: t('rolePage.codeRequired'), trigger: 'blur' }],
  dsType: [{ required: true, message: t('rolePage.dsTypeRequired'), trigger: 'change' }],
}))

function openCreateDialog() {
  mode.value = 'create'
  Object.assign(form, {
    id: undefined,
    name: '',
    code: '',
    description: '',
    dsType: 'all',
    permissions: [],
  })
  permissionsText.value = ''
  dialogVisible.value = true
}
function openEditDialog(row: Role) {
  mode.value = 'edit'
  // permissions 在 DB 是 Json 字段, 可能是数组或 JSON 字符串
  let perms: string[] = []
  if (Array.isArray(row.permissions)) perms = row.permissions as string[]
  else if (typeof row.permissions === 'string') {
    try {
      const p = JSON.parse(row.permissions)
      perms = Array.isArray(p) ? p : []
    } catch {
      perms = (row.permissions as string)
        .split(/[\n,]/)
        .map((s) => s.trim())
        .filter(Boolean)
    }
  }
  Object.assign(form, {
    id: row.id,
    name: row.name,
    code: row.code,
    description: row.description ?? '',
    dsType: row.dsType ?? 'all',
    permissions: perms,
  })
  permissionsText.value = perms.join('\n')
  dialogVisible.value = true
}
function parsePerms(): string[] {
  return (permissionsText.value || '')
    .split(/[\n,，]+/)
    .map((s) => s.trim())
    .filter(Boolean)
}
async function submitForm() {
  if (!formRef.value) return
  const ok = await formRef.value.validate().catch(() => false)
  if (!ok) return
  submitting.value = true
  try {
    const permissions = parsePerms()
    if (mode.value === 'create') {
      await createRole({
        name: form.name,
        code: form.code,
        description: form.description,
        dsType: form.dsType,
        permissions,
      })
      ElMessage.success(t('rolePage.createSuccess'))
    } else if (form.id) {
      await updateRole(form.id, {
        name: form.name,
        description: form.description,
        dsType: form.dsType,
        permissions,
      })
      ElMessage.success(t('rolePage.saveSuccess'))
    }
    dialogVisible.value = false
    loadList()
  } catch {
    // 拦截器已 toast；保存失败保持对话框打开供修正，避免 rejection 逃逸到 ErrorBoundary
  } finally {
    submitting.value = false
  }
}
async function handleDelete(row: Role) {
  try {
    await deleteRole(row.id)
    ElMessage.success(t('rolePage.deleteSuccess'))
    if (list.value.length === 1 && page.value > 1) page.value -= 1
    loadList()
  } catch {
    /* noop */
  }
}

// ----------- 分配菜单弹窗 -----------
const menuDialogVisible = ref(false)
const menuLoading = ref(false)
const menuSubmitting = ref(false)
const menuRole = ref<Role | null>(null)
const menuTreeRef = ref()
const menuTreeData = ref<MenuTreeNode[]>([])

async function openMenuDialog(row: Role) {
  menuRole.value = row
  menuDialogVisible.value = true
  menuLoading.value = true
  try {
    const [treeRes, idsRes] = await Promise.all([getMenuTreeSelect(), getRoleMenuIds(row.id)])
    menuTreeData.value = treeRes.data || []
    const ids: number[] = idsRes.data || []
    // 等待 tree 渲染
    await nextTick()
    menuTreeRef.value?.setCheckedKeys(ids, false)
  } catch {
    /* noop */
  } finally {
    menuLoading.value = false
  }
}

async function submitMenuAssign() {
  if (!menuRole.value) return
  menuSubmitting.value = true
  try {
    const checked = menuTreeRef.value?.getCheckedKeys() || []
    const halfChecked = menuTreeRef.value?.getHalfCheckedKeys() || []
    const allIds = [...checked, ...halfChecked]
    await assignRoleMenus(menuRole.value.id, allIds)
    ElMessage.success(t('rolePage.assignMenuSuccess'))
    menuDialogVisible.value = false
  } catch {
    /* noop */
  } finally {
    menuSubmitting.value = false
  }
}

onMounted(loadList)
</script>

<style scoped lang="less">
.role-manage-page {
  width: 100%;
}
.page-card {
  border-radius: 8px;
  border: 1px solid #e5e7eb;
}
.filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  .spacer {
    flex: 1;
    min-width: 4px;
  }
}
.pagination-bar {
  display: flex;
  justify-content: flex-end;
  padding-top: 16px;
}
</style>
