/**
 * BI 低代码平台 - 接口数据类型定义
 */

/** 用户 */
export interface User {
  id: number
  username: string
  email?: string | null
  phone?: string | null
  nickname?: string | null
  avatar?: string | null
  status: number
  roleId?: number
  departmentId?: number | null
  role?: { id: number; name: string; code: string } | null
  department?: { id: number; name: string } | null
  createdAt: string
  updatedAt: string
}

/** 角色 */
export interface Role {
  id: number
  name: string
  code: string
  description?: string
  permissions?: string[] | string | null
  dsType?: 'all' | 'oneself' | 'subordinate' | 'custom'
  _count?: { users?: number; userRoles?: number }
  createdAt?: string
  updatedAt?: string
}

/** 部门 */
export interface Department {
  id: number
  name: string
  code?: string
  parentId?: number | null
  sort?: number
  leaderId?: number | null
  status: number
  parent?: { id: number; name: string } | null
  leader?: { id: number; username: string; nickname?: string } | null
  children?: Department[]
  _count?: { children?: number; users?: number }
  createdAt?: string
  updatedAt?: string
}

/** 双 token 结构 */
export interface TokenPair {
  accessToken: string
  refreshToken: string
  accessExpiresIn: number
}

/** 登录响应 (仅 token + 用户信息; 路由/权限由 /api/menus/me/* 独立获取) */
export interface LoginResult extends TokenPair {
  user: User & { roleName?: string; roleIds?: number[] }
}

/** 刷新 token 响应 (仅 token + 用户信息) */
export interface RefreshResult extends TokenPair {
  user: User & { roleName?: string; roleIds?: number[] }
}

/** 数据源 */
export interface DataSource {
  id: number
  name: string
  type: string
  host: string
  port: number
  username: string
  database: string
  status: number
  description?: string
}

/** 数据集 */
export interface Dataset {
  id: number
  name: string
  description?: string
  /** 类型: sql=SQL查询, file=文件上传(Excel/CSV) */
  type?: 'sql' | 'file'
  /** 关联数据源 (file 类型数据集为 null) */
  datasourceId?: number | null
  datasource?: { id: number; name: string; type: string } | null
  sql: string
  fields?: Record<string, unknown>
  params?: Record<string, unknown>
  cacheEnabled?: boolean
  cacheTtl?: number
  /** 文件数据集的上传文件摘要 */
  fileData?: {
    fileName: string
    fileSize: number
    rowCount: number
    updatedAt: string
  } | null
  /** 抽取模式快照摘要 (SQL 数据集可选) */
  extract?: {
    rowCount: number
    lastExtractAt: string
  } | null
  creator?: { id: number; username: string; nickname?: string }
  chartCount?: number
  createdAt?: string
  updatedAt?: string
}

/** 仪表板分组 (P2-3) */
export interface DashboardGroup {
  id: number
  name: string
  description?: string | null
  sort: number
  creatorId: number
  creator?: { id: number; username: string; nickname?: string | null } | null
  _count?: { dashboards: number }
  createdAt: string
  updatedAt: string
}

/** 仪表板模板 (P2-3) */
export interface DashboardTemplate {
  id: number
  name: string
  description?: string | null
  layout?: Record<string, unknown> | null
  thumbnail?: string | null
  category?: string | null
  isPublic: boolean
  /** 是否系统预置模板 (true=预置, false=用户创建) */
  isSystem: boolean
  creatorId: number
  creator?: { id: number; username: string; nickname?: string | null } | null
  createdAt: string
  updatedAt: string
}

/** 仪表板 */
export interface Dashboard {
  id: number
  name: string
  description?: string
  layout?: Record<string, unknown>
  thumbnail?: string | null
  status: number
  isPublic: boolean
  /** 乐观锁版本号：保存时回传，后端 version 不匹配则返回 409 冲突 */
  version?: number
  groupId?: number | null                  // P2-3: 所属分组
  group?: { id: number; name: string } | null  // P2-3: 分组信息
  creatorId?: number
  creator?: { id: number; username: string; nickname?: string | null } | null
  _count?: { charts?: number }
  charts?: Array<{ id: number; name: string; type: string }>
  /** 最新一条发布审批单摘要（列表接口返回，0=待审批 1=已通过 2=已驳回 3=已撤回） */
  approvals?: Array<{
    id: number
    status: number
    submitterId: number
    submitRemark?: string | null
    approveRemark?: string | null
    createdAt?: string
  }> | null
  favorites?: Array<{ id: number }> | null  // 当前用户是否收藏 (有值=已收藏)
  createdAt?: string
  updatedAt?: string
}

/** 图表 */
export interface Chart {
  id: number
  name: string
  type: 'bar' | 'line' | 'pie' | 'table' | 'gauge' | 'map' | 'scatter' | 'area'
  description?: string
  config: Record<string, unknown>
  datasetId: number
  dashboardId?: number
  position?: Record<string, unknown>
}

/** 分页查询参数 */
export interface PageQuery {
  page?: number
  pageSize?: number
  keyword?: string
  [key: string]: unknown
}
