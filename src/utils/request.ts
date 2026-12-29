/**
 * ============================================================================
 * BI 低代码平台 - Axios 请求封装
 * ============================================================================
 */
import axios, { type AxiosInstance, type AxiosRequestConfig, type AxiosResponse } from 'axios'
import { ElMessage } from 'element-plus'
import i18n from '@/i18n'
import { doneProgress, startProgress } from '@/utils/progress'

/**
 * 🔑 请求可选项：在 axios 配置基础上扩展静默标记。
 *   自动保存等后台任务使用，失败时不弹全局错误提示，避免打扰用户。
 */
export interface RequestOptions extends AxiosRequestConfig {
  /** 静默请求：业务/网络错误均不弹全局 toast（错误仍会 reject） */
  silent?: boolean
}

/**
 * 🔑 拦截器内部使用的重试标记（挂在 axios config 上，跨拦截器传递）。
 *   - __skipAuthRefresh: 该请求本身就是刷新请求，失败时不要再次触发刷新
 *   - __retried: 已经因 401 重放过，避免无限循环
 */
interface RetryMeta {
  __skipAuthRefresh?: boolean
  __retried?: boolean
}

/** 读写 config 上的内部标记：config 来自 axios（可能为 undefined），统一在此收窄一次 */
function retryMeta(config: unknown): RetryMeta {
  return (config ?? {}) as RetryMeta
}

/** 服务端统一响应结构 */
export interface ApiResult<T = unknown> {
  code: number
  message: string
  data: T
}

/** 分页响应数据 */
export interface PaginateData<T = unknown> {
  list: T[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

// ============================================================================
// Token 存储策略 (防 XSS):
// - access token 仅保存在内存, 不写 localStorage, 页面刷新后通过静默刷新恢复
// - refresh token 由服务端写入 HttpOnly Cookie, 前端 JS 完全不可读
// - CSRF 采用双提交: 可读的 bi_csrf Cookie + 请求头 X-CSRF-Token
// ============================================================================
let accessToken = ''

export function getToken(): string {
  return accessToken
}
export function setToken(token: string): void {
  accessToken = token
}
export function removeToken(): void {
  accessToken = ''
}

/** 读取指定 Cookie (仅能读取非 HttpOnly 的 Cookie) */
function readCookie(name: string): string {
  if (typeof document === 'undefined') return ''
  const prefix = `${name}=`
  const hit = document.cookie
    .split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith(prefix))
  return hit ? decodeURIComponent(hit.slice(prefix.length)) : ''
}

/** 会话标记: bi_csrf 存在即表示服务端可能下发了 refresh Cookie */
export function hasSessionCookie(): boolean {
  return !!readCookie('bi_csrf')
}

// 一次性清理旧版本遗留在 localStorage 的 token (安全加固后凭据不再落盘)
if (typeof localStorage !== 'undefined') {
  localStorage.removeItem('bi_token')
  localStorage.removeItem('bi_refresh_token')
}

// ========== 错误提示去重 (防叠加) ==========
// 同一文案 2 秒内只弹一次, 避免批量请求同时失败时 toast 叠满屏幕
const TOAST_INTERVAL = 2000
const toastSeen = new Map<string, ReturnType<typeof setTimeout>>()

/** 业务错误: 携带后端错误码，调用方按码分支而非匹配文案（文案会随语言变化） */
export interface ApiError extends Error {
  code?: number
}

function createApiError(message: string, code: unknown): ApiError {
  const error = new Error(message) as ApiError
  if (typeof code === 'number') error.code = code
  return error
}

/**
 * HTTP 非 2xx 错误: 把响应体中的业务错误码挂到原始错误对象上。
 * 拦截器 reject 的是 AxiosError(本身没有业务 code)，调用方只能匹配文案；
 * 挂载 bizCode 后可继续按码分支，不受当前语言文案影响。
 */
function attachBusinessCode(error: unknown, response: AxiosResponse): void {
  const data = response.data as { code?: unknown } | undefined
  if (typeof data?.code !== 'number') return
  if (typeof error !== 'object' || error === null) return
  ;(error as { bizCode?: number }).bizCode = data.code
}

/** 读取接口错误上的业务错误码（兼容业务拒绝与 HTTP 错误两种来源） */
export function getApiErrorCode(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  const bizCode = (error as { bizCode?: unknown }).bizCode
  if (typeof bizCode === 'number') return bizCode
  const code = (error as { code?: unknown }).code
  return typeof code === 'number' ? code : undefined
}

/**
 * 业务错误码 -> 当前语言文案
 * - 中文环境优先后端原文，保留参数/字段等动态细节
 * - 其他语言优先用错误码映射，未收录时回退后端原文
 */
export function localizedErrorMessage(code: unknown, fallback?: string): string {
  const mapped = typeof code === 'number' && i18n.global.te(`apiErrors.${code}`)
  const backend = fallback?.trim()
  const generic = i18n.global.t('appMessages.request.failed')
  if (i18n.global.locale.value.startsWith('zh')) {
    return backend || (mapped ? i18n.global.t(`apiErrors.${code}`) : generic)
  }
  return mapped ? i18n.global.t(`apiErrors.${code}`) : backend || generic
}

function showToast(message: string): void {
  const key = message || i18n.global.t('appMessages.request.failed')
  if (toastSeen.has(key)) return
  // 到期后清理记录, 允许同一文案再次弹出
  toastSeen.set(
    key,
    setTimeout(() => toastSeen.delete(key), TOAST_INTERVAL),
  )
  ElMessage.error(key)
}

// ========== TraceId 生成 ==========
/** 生成 UUID v4 格式的 traceId */
function generateTraceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

// ========== 重复请求取消 (AbortController) ==========
const pendingMap = new Map<string, AbortController>()

/** 根据请求配置生成唯一 key */
function getRequestKey(config: AxiosRequestConfig): string {
  const { method = 'get', url, params, data } = config
  return [method, url, JSON.stringify(params), JSON.stringify(data)].join('&')
}

/** 添加请求到 pending 队列，若已存在相同请求则取消前一个 */
function addPending(config: AxiosRequestConfig): void {
  const key = getRequestKey(config)
  if (pendingMap.has(key)) {
    pendingMap.get(key)?.abort()
    pendingMap.delete(key)
  }
  const controller = new AbortController()
  config.signal = controller.signal
  pendingMap.set(key, controller)
}

/** 从 pending 队列中移除已完成的请求 */
function removePending(config: AxiosRequestConfig): void {
  const key = getRequestKey(config)
  if (pendingMap.has(key)) {
    pendingMap.delete(key)
  }
}

/** 排队等待 token 刷新的请求回调 */
interface RefreshWaiter {
  resolve: () => void
  reject: (reason: unknown) => void
}

/**
 * access token 静默刷新并发锁:
 * - 多个并发请求同时遇到 401 时, 只发起一次 refresh;
 * - 其余请求等 promise 结束后重试, 避免多发刷新导致服务端错乱。
 */
let isRefreshing = false
let refreshQueue: RefreshWaiter[] = []

/**
 * 结算排队中的请求: 刷新成功时用新 token 重放, 刷新失败时必须显式 reject,
 * 否则这些 Promise 会永久挂起 (组件 loading 无法复位)。
 */
function settleRefreshWaiters(error: unknown | null): void {
  const waiters = refreshQueue
  refreshQueue = []
  waiters.forEach((waiter) => {
    if (error) waiter.reject(error)
    else waiter.resolve()
  })
}

async function handleTokenRefresh(): Promise<boolean> {
  // 没有 CSRF Cookie 说明未登录或 Cookie 会话已失效, 无需发起刷新
  if (!hasSessionCookie()) {
    return false
  }
  try {
    // 直接复用本实例发起刷新：api/auth.ts 反向依赖 request.ts，动态 import 会让
    // 入口 chunk 静态依赖 Vite 的 preload helper（可能被并入 monaco chunk），
    // 导致首屏预加载 Monaco。这里内联请求即可解除该依赖。
    const res = await post<{ accessToken: string }>('/api/auth/refresh', {})
    if (res.code === 0 && res.data) {
      setToken(res.data.accessToken)
      // 通知 store 同步内存中的 access token, 避免路由守卫误判为未登录
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('bi-auth:refreshed'))
      }
      settleRefreshWaiters(null)
      return true
    }
    return false
  } catch {
    return false
  } finally {
    isRefreshing = false
  }
}

const request: AxiosInstance = axios.create({
  baseURL: '/',
  timeout: 15000,
  // 携带 Cookie (refresh 走 HttpOnly Cookie, 需跨请求自动带上)
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
})

request.interceptors.request.use(
  (config) => {
    // 启动进度条（并发请求统一计数）
    startProgress()

    // 生成并注入 traceId
    config.headers['X-Trace-Id'] = generateTraceId()

    // 携带 token
    const token = getToken()
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }

    // CSRF 双提交: 非幂等请求注入 X-CSRF-Token (登录前无 Cookie 时为空, 后端会跳过)
    const method = (config.method || 'get').toUpperCase()
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      const csrf = readCookie('bi_csrf')
      if (csrf) config.headers['X-CSRF-Token'] = csrf
    }

    // 刷新请求自身失败时不再触发二次刷新, 避免死循环
    if (config.url?.includes('/api/auth/refresh')) {
      retryMeta(config).__skipAuthRefresh = true
    }

    // 重复请求取消
    addPending(config)

    return config
  },
  (error) => {
    doneProgress()
    return Promise.reject(error)
  },
)

request.interceptors.response.use(
  (response: AxiosResponse<ApiResult>) => {
    removePending(response.config)
    doneProgress()

    const res = response.data
    if (response.config.responseType === 'blob') {
      return response as unknown as AxiosResponse<ApiResult>
    }
    if (res.code === 0) {
      return res as unknown as AxiosResponse<ApiResult>
    }
    const message = localizedErrorMessage(res.code, res.message)
    // 🔑 静默请求（自动保存等）失败时不打扰用户
    if (!(response.config as RequestOptions).silent) showToast(message)
    return Promise.reject(createApiError(message, res.code))
  },
  async (error) => {
    // 取消的请求不提示错误
    if (axios.isCancel(error)) {
      doneProgress()
      return Promise.reject(error)
    }

    if (error.config) {
      removePending(error.config)
    }
    doneProgress()

    // 刷新请求自身的 401: 交给 handleTokenRefresh 处理, 避免重复弹出登出提示
    if (retryMeta(error.config).__skipAuthRefresh) {
      return Promise.reject(error)
    }

    const { response } = error
    // 🔑 静默请求（自动保存等）失败时不弹任何 toast，仅 reject 交给调用方处理
    const silent = Boolean((error.config as RequestOptions | undefined)?.silent)
    if (response) {
      attachBusinessCode(error, response)
      switch (response.status) {
        case 401: {
          const originalConfig = error.config
          // 防重复刷新死循环: 已重试过 / 刷新请求自身 / 无会话 Cookie 时不刷新
          const alreadyRetried = retryMeta(originalConfig).__retried
          const hasRefresh = hasSessionCookie() && !retryMeta(originalConfig).__skipAuthRefresh

          if (hasRefresh && !alreadyRetried) {
            if (!isRefreshing) {
              isRefreshing = true
              retryMeta(originalConfig).__retried = true
              const ok = await handleTokenRefresh()
              if (ok) {
                // 用新 access token 重放原请求
                originalConfig.headers.Authorization = `Bearer ${getToken()}`
                return request(originalConfig)
              }
              // 刷新失败: 排队请求不能再等, 统一失败避免 Promise 永久挂起
              settleRefreshWaiters(error)
            } else {
              // 已有刷新在进行: 排队等它完成后再重放
              retryMeta(originalConfig).__retried = true
              return new Promise<AxiosResponse<ApiResult>>((resolve, reject) => {
                refreshQueue.push({
                  resolve: () => {
                    originalConfig.headers.Authorization = `Bearer ${getToken()}`
                    resolve(request(originalConfig))
                  },
                  reject,
                })
              })
            }
          }
          // refresh 失败或无 refresh token: 走登出流程
          if (!silent) showToast(i18n.global.t('auth.loginExpired'))
          removeToken()
          // 避免 pinia 循环依赖, 用事件通知应用层跳转登录页
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('bi-auth:expired'))
          }
          break
        }
        case 403:
          if (!silent) showToast(i18n.global.t('appMessages.request.forbidden'))
          break
        case 404:
          if (!silent) showToast(i18n.global.t('appMessages.request.notFound'))
          break
        case 500:
          if (!silent) showToast(i18n.global.t('appMessages.request.serverError'))
          break
        default: {
          const data = response.data as { code?: number; message?: string } | undefined
          if (!silent) {
            showToast(
              data?.message || typeof data?.code === 'number'
                ? localizedErrorMessage(data?.code, data?.message)
                : i18n.global.t('appMessages.request.statusError', { status: response.status }),
            )
          }
        }
      }
    } else if (error.message?.includes('timeout')) {
      if (!silent) showToast(i18n.global.t('appMessages.request.timeout'))
    } else {
      if (!silent) showToast(i18n.global.t('appMessages.request.network'))
    }
    return Promise.reject(error)
  },
)

export function get<T = unknown>(
  url: string,
  params?: Record<string, unknown>,
  config?: RequestOptions,
): Promise<ApiResult<T>> {
  return request.get(url, { params, ...config }) as unknown as Promise<ApiResult<T>>
}

export function post<T = unknown>(
  url: string,
  data?: unknown,
  config?: RequestOptions,
): Promise<ApiResult<T>> {
  return request.post(url, data, config) as unknown as Promise<ApiResult<T>>
}

export function put<T = unknown>(
  url: string,
  data?: unknown,
  config?: RequestOptions,
): Promise<ApiResult<T>> {
  return request.put(url, data, config) as unknown as Promise<ApiResult<T>>
}

export function patch<T = unknown>(
  url: string,
  data?: unknown,
  config?: RequestOptions,
): Promise<ApiResult<T>> {
  return request.patch(url, data, config) as unknown as Promise<ApiResult<T>>
}

export function del<T = unknown>(
  url: string,
  params?: Record<string, unknown>,
  config?: RequestOptions,
): Promise<ApiResult<T>> {
  return request.delete(url, { params, ...config }) as unknown as Promise<ApiResult<T>>
}

/**
 * 导出下载超时: 后端最多导出 5 万行 (xlsx 生成较慢), 且 Nginx 代理超时为 120s,
 * 这里与网关保持一致, 避免大导出在默认 15s 时被前端提前中断。
 */
const EXPORT_TIMEOUT = 120000

/** 下载响应中的导出元信息 (后端通过响应头返回行数与截断状态) */
export interface DownloadResult {
  blob: Blob
  truncated: boolean
  rowCount?: number
  limit?: number
}

function headerNumber(value: unknown): number | undefined {
  const n = Number(value)
  return Number.isFinite(n) ? n : undefined
}

/** 下载并保留后端响应头 (用于提示「已截断，请缩小筛选范围」) */
export function downloadWithMeta(url: string, data?: unknown): Promise<DownloadResult> {
  return request.post(url, data, { responseType: 'blob', timeout: EXPORT_TIMEOUT }).then((res) => {
    const response = res as unknown as AxiosResponse<Blob>
    const headers = (response.headers || {}) as Record<string, unknown>
    return {
      blob: response.data as Blob,
      truncated: headers['x-export-truncated'] === '1',
      rowCount: headerNumber(headers['x-export-row-count']),
      limit: headerNumber(headers['x-export-limit']),
    }
  })
}

export function download(url: string, data?: unknown): Promise<Blob> {
  return downloadWithMeta(url, data).then((r) => r.blob)
}

export default request
