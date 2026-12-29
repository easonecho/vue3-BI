/**
 * 看板发布审批 API
 */
import { get, post } from '@/utils/request'
import type { PageQuery } from './types'
import type { PaginateData } from '@/utils/request'

/** 审批状态: 0=待审批, 1=已通过, 2=已驳回, 3=已撤回 */
export type ApprovalStatus = 0 | 1 | 2 | 3

export interface ApprovalUserBrief {
  id: number
  username: string
  nickname?: string | null
}

export interface DashboardApproval {
  id: number
  dashboardId: number
  status: ApprovalStatus
  dashboardVersion: number
  submitterId: number
  submitRemark?: string | null
  approverId?: number | null
  approveRemark?: string | null
  decidedAt?: string | null
  createdAt?: string
  dashboard?: {
    id: number
    name: string
    thumbnail?: string | null
    status: number
    creatorId: number
  } | null
  submitter?: ApprovalUserBrief | null
  approver?: ApprovalUserBrief | null
}

export interface ApprovalConfig {
  /** 是否启用了发布审批门禁 */
  required: boolean
  /** 当前用户能否审批（可跳过门禁直接发布） */
  canApprove: boolean
  /** 当前用户能否提交/撤回 */
  canSubmit: boolean
}

export interface ApprovalCounts {
  pending: number
  approved: number
  rejected: number
  withdrawn: number
}

export interface ApprovalListQuery extends PageQuery {
  status?: ApprovalStatus
  dashboardId?: number
  onlyMine?: boolean
}

export interface ApprovalListData extends PaginateData<DashboardApproval> {
  counts?: ApprovalCounts
}

/** 审批配置 */
export function getApprovalConfig() {
  return get<ApprovalConfig>('/api/dashboard-approvals/config')
}

/** 审批列表 */
export function getApprovalList(params: ApprovalListQuery) {
  return get<ApprovalListData>('/api/dashboard-approvals', params as Record<string, unknown>)
}

/** 提交审批 */
export function submitDashboardApproval(dashboardId: number, remark?: string) {
  return post<DashboardApproval>('/api/dashboard-approvals/submit', { dashboardId, remark })
}

/** 撤回审批 */
export function withdrawDashboardApproval(id: number) {
  return post<DashboardApproval>(`/api/dashboard-approvals/${id}/withdraw`)
}

/** 审批通过（同时发布看板） */
export function approveDashboardApproval(id: number, remark?: string) {
  return post<DashboardApproval>(`/api/dashboard-approvals/${id}/approve`, { remark })
}

/** 审批驳回 */
export function rejectDashboardApproval(id: number, remark: string) {
  return post<DashboardApproval>(`/api/dashboard-approvals/${id}/reject`, { remark })
}
