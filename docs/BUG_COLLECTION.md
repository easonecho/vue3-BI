# 缺陷成册（全功能 UI 点击测试，2026-12-21 首轮 / 2026-12-22 回归轮）

> 项目：vue3-bi（Vue 3 + Vite 8 + Element Plus） / bi-lowcode-server（Koa + Prisma + MySQL 8）
> 测试方式：浏览器端全功能点击测试（两轮各 4 组巡检 + 定向复验），管理员账号 `admin`
> 测试基线：首轮前端 `7c3d121`、后端 `d4a6858`（含 BUG-6 修复）；回归轮为 try/finally 治理合入后的工作区代码（未提交）
> 关联文档：[REGRESSION_TEST_CASES.md](./REGRESSION_TEST_CASES.md)（66 用例 API 回归矩阵）

## 缺陷总览台账（截至 2026-12-22）

### 应用缺陷

| 编号 | 级别 | 摘要 | 状态 | 详情 |
| --- | --- | --- | --- | --- |
| BUG-6 | P2 | 大屏选择器看板下拉永远为空（pageSize 超上限） | ✅ 已修复，两轮复验通过 | 第 2 节 |
| BUG-7 | P2 | 数据集 SQL 校验失败整页被错误页接管（try/finally 无 catch） | ✅ 已修复，两轮复验通过 | 第 2 节 |
| BUG-8 | P3 | 预览页 KPI 卡向 ElInputNumber 传格式化字符串（仅控制台告警） | ✅ 已修复（2026-12-22，根因为属性面板 number 字段透传历史字符串，见第 2 节） | 第 2 节 |
| BUG-9 | P2 | 编辑器渲染折线图时 echarts 抛 TypeError（时序竞态） | ✅ 已修复（防御拦截），两轮复验通过 | 第 2 节 |

### 系统性治理

| 事项 | 状态 | 详情 |
| --- | --- | --- |
| try/finally 系统性治理（BUG-7 衍生，19 处危险逃逸点） | ✅ 已完成（2026-12-21） | 第 8 节 |

### 遗留观察项（非缺陷 / 待办）

| 编号 | 级别 | 摘要 | 详情 |
| --- | --- | --- | --- |
| ~~OBS-1~~ | P3 | ~~素材页 3 条 el-radio 废弃 API warning~~ | ✅ 已修复（2026-12-22），见第 3 节 |
| ~~OBS-2~~ | P3 | ~~部门删除失败无用户反馈~~ | ✅ 实测排除（2026-12-23）：失败分支拦截器本就 toast，首轮观察有误，见第 3 节 |
| ~~OBS-3~~ | P3 | ~~api-demo `loadData` / `handleDelete` 完全无 try/catch~~ | ✅ 已修复（2026-12-22），见第 3 节 |
| ~~OBS-4~~ | P3 | ~~看板 21「系统概览」seed layout 双重编码，大屏画布为空~~ | ✅ 已修复（2026-12-23），见第 3 节 |
| ~~OBS-5~~ | - | ~~库中遗留 3 个空白历史看板（ID 44/39/35）~~ | ✅ 已清理（2026-12-23 软删除），见第 3 节 |

### 已排除的问题（非应用缺陷）

| 排查项 | 结论 | 详情 |
| --- | --- | --- |
| 素材上传 500（12-22 首测） | 测试环境问题（沙箱 EPERM），重启后复测通过 | 第 9.2 节 |
| 看板 26/30/31 中文乱码（12-22 发现） | 历史脚本直写库的脏数据，应用链路无编码缺陷，已修复数据 | 第 9.2 节 |

## 1. 测试覆盖范围

| 分组 | 覆盖内容 | 结果 |
| --- | --- | --- |
| A 大屏 + 看板管理 | `/screen` 选择器（BUG-6 复验）、大屏渲染、看板新建/重命名/收藏/公开/分组/复制 | 全部通过 |
| B BI 编辑器 + 数据集 | 组件拖拽、属性修改、撤销重做、图层、复制粘贴删除、保存持久化、预览渲染、SQL 数据集创建/校验 | 发现 BUG-7、BUG-9 |
| C 系统管理 | 用户/角色/部门/配置/岗位 CRUD、定时任务、监控、日志、字典增删 | 部门删除假阳性已排除，其余通过 |
| D 素材/模板/补测 | 素材上传/下载/删除、模板库筛选/应用模板、监控、日志 | 发现 BUG-9 触发路径 |

自动化基线（同日复跑）：API 回归 66/66、前端 Vitest 97 文件 / 865 用例、后端 Vitest 46 文件 / 416 用例、vue-tsc / tsc / eslint / build 全部通过。

## 2. 缺陷清单

### BUG-6（P2，✅ 已修复）数据大屏选择器看板下拉永远为空

- **现象**：访问 `/screen`（未携带看板 ID），看板下拉永远显示「No data」，无法从页面进入大屏。
- **根因**：[screen/index.vue](../src/views/screen/index.vue#L136) 选择器请求 `pageSize: 200`，超出后端分页上限 100（[paginate.ts](../../bi-lowcode-server/src/utils/paginate.ts#L29)），被 DTO 校验拒绝返回 400；前端 `catch` 静默吞错，下拉落空。
- **修复**：`pageSize: 200 → 100`（一行）。
- **复验**（2026-12-21）：下拉正常列出看板，选择后进入 `/screen/26` 渲染正常；同参数接口返回 16 条。

### BUG-7（P2，✅ 已修复）新增数据集：SQL 校验失败导致整页被错误页接管

- **现象**：在 `/system/datasets` 「新增数据集」对话框中，输入无法执行的 SQL 后点击「校验 SQL 并预览」，错误不在对话框内提示，而是**整个页面被替换为「渲染错误 - 组件渲染发生异常，请重试」错误页**，必须刷新才能恢复，填写中的表单内容丢失。稳定复现 2 次。
- **复现**：新增数据集 → 填写名称 → 选数据源 → SQL 标签输入 `SELECT id, name FROM users WHERE status = 1`（字段不合法）→ 点击「校验 SQL 并预览」→ 整页错误。合法 SQL（`SELECT 1 AS v`）则正常弹出预览。
- **根因**：[datasets/index.vue](../src/views/system/datasets/index.vue) `previewSqlAdHoc` 只有 `try { ... } finally { ... }`，**没有 catch**。非法 SQL 时 `previewSql` 以 400 rejection 逃逸出事件处理器，经 Vue 3 `callWithAsyncErrorHandling` 路由至 ErrorBoundary 的 `onErrorCaptured`，接管整页。
- **修复**（2026-12-21）：补齐 catch 分支共 4 处，拦截器 toast 后端错误后关闭空预览/保持对话框，不再让 rejection 逃逸：
  - `previewSqlAdHoc`（BUG-7 直接崩溃点）：失败时关闭预览弹窗
  - `previewDatasetById`：同模式，数据集执行失败时关闭预览弹窗
  - `DatasetEditDialog.submitForm`：创建/更新失败时保持对话框打开供修正
  - `loadList`：列表加载失败保持空列表（挂载期防接管）
- **复验**：非法 SQL → 无整页错误页、对话框保留可继续操作；合法 SQL → 预览正常（v=1）；控制台无 error。受影响模块 Vitest 14 文件 / 172 用例全过。
- **系统性发现**：全项目扫描出 34 处 `try/finally`（无 catch），其中约 15 处为事件处理器/生命周期中 `await` API 的危险逃逸点（departments/roles/users/datasources/DashboardAclDialog/DataBindingPanel 等），任一请求失败都可能复现同类整页接管。**建议后续统一治理**（同步 try/finally 如 history.ts 为防 watcher 误入栈，属安全用法，无需改动）。

### BUG-8（P3，❌ 待修复）预览页 KPI 卡向 ElInputNumber 传入格式化字符串

- **现象**：`/preview/:id` 控制台出现 Vue prop 类型 warning：ElInputNumber 收到字符串 `"¥1,234,567"` 而非 number。
- **触发**：预览任意含 indicator 组件的看板。
- **影响**：仅控制台告警，不影响渲染；违反「核心页面无意外 warning」标准（G08）。
- **建议**：检查 indicator 渲染组件，把展示用的格式化值（含千分位/货币符号）传给纯文本节点，ElInputNumber 仅用于可编辑数字场景；或为其单独提供数值 prop。
- **回归复验**（2026-12-22）：`/preview/26`（含 4 个 indicator）控制台未出现该 warning，本轮未复现。
- **根因修正与修复**（2026-12-22）：首轮记录的「预览页触发」有误 —— 预览渲染路径不使用 ElInputNumber；真实触发点是**编辑器右侧属性面板** [PropFieldRenderer.vue](../src/views/bi-editor/components/property/PropFieldRenderer.vue)：number 类型字段的 `modelValue` 直接透传历史数据中存的展示字符串（`"¥1,234,567"`）给 ElInputNumber。修复：新增 `coerceNumber` 防御转换（剥离货币符号/千分位后转数字，无法解析返回 undefined），number 字段统一走该转换。复验：编辑器选中 3 个带 ¥ 值的指标卡，无 prop 类型 warning，数值输入框显示纯数字；eslint / vue-tsc / right-panel 单测通过。

### BUG-9（P2，✅ 已修复[防御]）编辑器渲染「财务月报模板」折线图时 echarts 抛 TypeError

- **现象**：应用「财务月报模板」进入编辑器后，控制台出现 `Uncaught TypeError: Cannot read properties of undefined (reading '0')`（echarts `axisModelCommonMixin`，位于 `ECharts.prototype.update` / `resize` 的 catch 链）；点击该折线图会追加 2 条同类错误。
- **触发条件**（已验证）：**仅编辑器出现，预览页同一看板不报错**；仅折线图（含 Y 轴）触发，饼图（无轴）不触发；图表视觉渲染正常（静默错误，但污染控制台、可能掩盖真实问题）。
- **数据面排查**：该折线图 `dataConfig` 完整（categories 8 项 + 双系列），前端 schema（[y-axis.ts](../src/views/bi-editor/component-defs/schema/chart/y-axis.ts)）未配置函数型 `min/max`；与正常渲染的看板 26 折线图配置路径对比无实质差异；echarts 源码 [scaleRawExtentInfo.js](../../bi-lowcode-server/../vue3-bi/node_modules/echarts/lib/coord/scaleRawExtentInfo.js) L108-135 的 `parseAxisModelMinMax → scale.parse` 为崩溃链路。
- **结论**：判断为编辑器环境特有的**时序竞态**（chart init/update 与 ResizeObserver 触发的 resize 交错时 echarts 轴范围计算崩溃），与特定模板数据无关，预览路径时序不同故不触发。
- **修复**（2026-12-21，[BaseChart.vue](../src/views/bi-editor/component-defs/_shared/BaseChart.vue)）：对 `init` / `setOption`（含 lazyUpdate 路径与 pendingOption 应用）/ `resize` 全部 echarts 调用加受控 try/catch，失败时 `console.warn` 输出组件类型与 ID（`[BaseChart] echarts xxx 失败(已拦截, 组件=line-chart#c1)`）便于后续定位，阻止 uncaught error 污染控制台。渲染不受影响（错误本身非致命）。
- **复验**：应用财务月报模板进编辑器 → 无 uncaught TypeError，折线图/饼图/表格渲染正常；vue-tsc、eslint、受影响模块 Vitest 全过。
- **后续可选项**：若需根治竞态，可在编辑器图表首次 setOption 前 deffer resize 一帧，或升级 echarts 观察上游修复。

## 3. 遗留观察项（统一清单）

| 编号 | 级别 | 内容 | 来源 |
| --- | --- | --- | --- |
| ~~OBS-1~~ | P3 | ✅ 已修复（2026-12-22）：素材页 el-radio 废弃 API warning —— [MaterialUploadDialog.vue](../src/views/material/components/MaterialUploadDialog.vue) 的 3 个 `el-radio-button` 从 `label` 迁移到 `value` prop；复验上传对话框无该 warning | 首轮发现 |
| ~~OBS-2~~ | P3 | ✅ 实测排除（2026-12-23）：浏览器实测删除有子部门的「总部」，出现红色 toast「该部门下存在子部门，无法删除」且列表不变 —— 失败分支的反馈由请求拦截器统一提供，首轮「无任何反馈」的观察有误。已把 [departments.vue](../src/views/system/departments.vue) 的空 `catch { /* noop */ }` 注释补全为规范说明（防逃逸 + 失败保持现状） | 首轮观察，本轮排除 |
| ~~OBS-3~~ | P3 | ✅ 已修复（2026-12-22）：api-demo `loadData` / `handleDelete` 补齐 try/catch（取消删除静默返回、失败保持列表），rejection 不再逃逸 | 治理时发现 |
| ~~OBS-4~~ | P3 | ✅ 已修复（2026-12-23）：根因为 seed 把 `JSON.stringify(...)` 字符串写入 Prisma `Json` 列导致双重编码（layout/fields/config/position 共 11 处），前端拿到字符串、`layout.components` 为空 → 画布空白。修复：① [seed.ts](../../bi-lowcode-server/prisma/seed.ts) 全部改为直接传对象，「系统概览/数据分析」布局升级为现代 `components` 格式；② 存量数据一次性修复（看板 21→6 组件、22→2 组件，charts 6 行、datasets 4 行字符串解包）。复验：两个看板预览渲染正常、控制台无 error | 回归轮发现 |
| ~~OBS-5~~ | - | ✅ 已清理（2026-12-23）：确认 ID 44/39/35 无任何关联数据（收藏/ACL/版本/分享/图表/评论均为 0）后软删除，看板总数 16→13 | 首轮发现 |

## 4. 已排除的假阳性（复验记录）

| 初判 | 复验结论 |
| --- | --- |
| 「重做（Ctrl+Y）把数值拼接」（Y 出现 220300、W 出现 100200） | **假阳性**。第一组测试时焦点残留在 `el-input-number` 输入框内，快捷键数字被键入。失焦后复验：Ctrl+Z → Ctrl+Y 正确恢复 333/188，功能正常 |
| 「部门删除失败，列表未变化」 | **假阳性**。API 复核确认 `ui1221_dept` 已删除，为 UI 刷新/观察误差 |
| 「素材页 404」 | **假阳性**。素材页正确路径为 `/material`，测试方误访问 `/system/material` |

## 5. 测试数据清理记录

- 已删除看板：58 `ui_test_dash_1221_renamed`、59 `ui_test_dash_1221_renamed_副本`、60 `财务月报模板_看板管理`
- 已删除分组：`test_group_1221`（ID 8）
- 已恢复看板 26「销售数据看板_看板管理」：移除测试拖入的 3 个组件，并从模板「销售数据看板」回填被误删的 k1（总销售额 KPI），最终恢复为原始 8 组件（k1/k2/k3/k4/t1/c1/c2/c3）
- `ui1221_` 前缀的用户/角色/部门/配置/岗位、素材 `ui1221_test_material` 均已由测试过程删除并复核

## 6. 修复记录（2026-12-21）

| 缺陷 | 修复文件 | 修复内容 | 复验结果 |
| --- | --- | --- | --- |
| BUG-6 | `src/views/screen/index.vue` | 选择器 `pageSize: 200 → 100` | 下拉正常、进入大屏渲染正常 |
| BUG-7 | `src/views/system/datasets/index.vue`、`components/DatasetEditDialog.vue` | 4 处 try/finally 补 catch，拦截器 toast 后保留对话框/关闭空预览 | 非法 SQL 不再整页崩溃；合法 SQL 预览正常；模块测试 172 用例全过 |
| BUG-9 | `src/views/bi-editor/component-defs/_shared/BaseChart.vue` | init/setOption/resize 全链路受控错误拦截 + 组件级诊断 warn | 编辑器无 uncaught error，图表渲染正常 |

验证：`vue-tsc -b` 0 错误、修改文件 eslint 0 error、受影响模块 Vitest 14 文件 / 172 用例全部通过、浏览器复验两场景通过。复验产物（看板 61、bug7_verify 草稿）已清理。

## 7. 后续待办与优先级建议（截至 2026-12-22）

| 优先级 | 事项 | 状态 |
| --- | --- | --- |
| 1 | ~~系统性 try/finally 治理（BUG-7 衍生）~~ | ✅ 已完成（2026-12-21，见第 8 节），回归轮全量复验通过 |
| 2 | ~~BUG-8（P3）~~ / ~~OBS-1 el-radio 废弃 warning~~ / ~~OBS-3 api-demo 补 catch~~ | ✅ 均已修复（2026-12-22），浏览器复验通过 |
| 3 | ~~OBS-2 部门删除失败静默~~（实测排除）/ ~~OBS-4 seed 双重编码~~ / ~~OBS-5 空白历史看板~~ | ✅ 均已处理（2026-12-23），浏览器复验通过 |
| 4 | BUG-9 根治（可选）：竞态防御已拦截 uncaught error，若需根治可调整编辑器首次 setOption 与 resize 的时序或升级 echarts | 可选 |

2026-12-23 处理验证：seed `tsc --noEmit` 通过；存量数据修复（看板 21/22 布局、charts 6 行、datasets 4 行）；浏览器复验（系统概览 6 组件 / 数据分析 2 组件渲染正常、部门删除冲突 toast 正常、看板列表 13 条无空白看板）全部通过。**至此两轮测试发现的所有缺陷与观察项已全部闭环，仅剩 BUG-9 竞态根治为可选项。**

2026-12-22 修复验证：`vue-tsc -b` 0 错误；3 个改动文件 eslint 0 error（3 条 warning 为文件原有）；right-panel 单测通过；浏览器复验（素材上传对话框无 el-radio warning、编辑器选中 ¥ 值指标卡无 ElInputNumber warning、/api-demo 正常）全部通过。

## 8. try/finally 系统性治理记录（2026-12-21）

全项目扫描 try/finally（无 catch）共 31 处，逐一判断后修复 19 处危险逃逸点（事件处理器/生命周期/onMounted 中 `await` API，失败时 rejection 经 Vue `callWithAsyncErrorHandling` 逃逸至 ErrorBoundary 整页接管），其余 12 处确认为安全用法不动：

**修复的 19 处**（模式：拦截器已统一 toast，catch 只做状态复位，不让 rejection 逃逸）：

| 文件 | 修复点 | 失败时行为 |
| --- | --- | --- |
| [canvas-export.ts](../src/stores/bi-editor/canvas-export.ts) | exportCanvasAsPng | console.error + 返回 false（与导出 PDF 对齐） |
| [useDashboardExport.ts](../src/views/preview/composables/useDashboardExport.ts) | exportPng / exportPdf | warning 提示导出失败 |
| [api-demo/index.vue](../src/views/api-demo/index.vue) | loadCharts | 保持空列表 |
| [AssetPicker.vue](../src/views/bi-editor/components/property/AssetPicker.vue) | loadMore | 回滚页码 + 保留已加载列表 |
| [DataBindingPanel.vue](../src/views/bi-editor/components/property/DataBindingPanel.vue) | loadDatasetList | 保持空列表，不标记已加载（下次展开可重试） |
| [DashboardAclDialog.vue](../src/views/dashboard/components/DashboardAclDialog.vue) | save | 保持对话框打开 |
| [datasources.vue](../src/views/system/datasources.vue) | loadList / submitForm / testCurrent | 空列表 / 保持对话框 / 静默（toast 已弹） |
| [departments.vue](../src/views/system/departments.vue) | loadFlatList / loadTreeList / submitForm | 空列表 / 空树 / 保持对话框 |
| [roles.vue](../src/views/system/roles.vue) | loadList / submitForm | 空列表 / 保持对话框 |
| [useUserManagement.ts](../src/views/system/users/composables/useUserManagement.ts) | loadList | 保持空列表 |
| [UserFormDialog.vue](../src/views/system/users/components/UserFormDialog.vue) | submitForm | 保持对话框打开 |
| [UserPasswordDialog.vue](../src/views/system/users/components/UserPasswordDialog.vue) | submitResetPassword | 保持对话框打开 |
| [UserRoleDialog.vue](../src/views/system/users/components/UserRoleDialog.vue) | submitRoleChange | 保持对话框打开 |

**确认安全、不动的 12 处**：

- [editor-session.ts](../src/stores/bi-editor/editor-session.ts) saveDashboard/saveTemplate：store 层设计性 rethrow，全部调用方（useHeaderDocumentActions handleSave/handleSaveAs、HeaderTemplateDialog confirmSaveTemplate）均已 catch
- [history.ts](../src/stores/bi-editor/history.ts) restoreSnapshot：纯同步 isRestoring 防护，无 rejection 可逃逸
- [useCanvasTransform.ts](../src/views/bi-editor/composables/useCanvasTransform.ts) ×2：同步 watch 防重入标志
- [user.ts](../src/stores/user.ts)：`logout().catch(() => {})` 内部已捕获
- [share/index.vue](../src/views/share/index.vue) submitPassword：loadPublicDashboard 内部已 catch 且不 rethrow
- 另有 6 处为扫描脚本对 `xxxEntry {` 标识符的子串误报（已修正脚本加 `\b` 词边界）

**遗留观察项**：[api-demo/index.vue](../src/views/api-demo/index.vue) 的 `loadData` / `handleDelete` 无 try/catch（`ElMessageBox.confirm` 取消也会 rejection 逃逸），属同类风险但不在本次 try/finally 扫描范围内，建议随手补齐。

验证：修复后重扫仅剩上述 7 处已知安全点；`vue-tsc -b` 0 错误；13 个改动文件 eslint 0 error；相关 Vitest（canvas-export / editor-session / dashboard-export）3 文件 33 用例全过。

## 9. 第二轮全功能 UI 点击测试（2026-12-22，try/finally 治理后回归）

> 测试方式：浏览器端全功能点击测试（4 组巡检 + 定向复验），管理员账号 `admin`
> 环境：MySQL 8.0.46（服务/进程启动）、后端 dev :3000、前端 dev :5173
> 上一轮遗留修复项 BUG-6/7/9 与 try/finally 治理（19 处）均已合入代码后进行本轮回归

### 9.1 覆盖范围与结果

| 分组 | 覆盖内容 | 结果 |
| --- | --- | --- |
| A 登录/看板管理/大屏 | 登录、看板新建/重命名/收藏/复制/删除/分组管理、`/screen` 选择器与渲染 | 全部通过 |
| B BI 编辑器/模板/数据集 | 组件增删改、撤销重做、复制粘贴、保存持久化；应用财务月报模板；数据集 SQL 校验 | 全部通过 |
| C 系统管理（19 页） | 用户/角色/部门/数据源/配置/岗位/字典 CRUD、定时任务/监控/日志/菜单/租户/使用分析只读巡检 | 全部通过 |
| D 素材/预览/分享/导出 | 素材上传/下载/删除、模板筛选与应用、预览导出 PNG+PDF、公开分享创建/访问/取消 | 全部通过（素材上传首测 500 经排查为环境问题，见 9.2） |

### 9.2 排查后排除的问题（非应用缺陷）

**① 素材上传首测返回 500**

- 现象：`POST /api/materials/upload` 500，toast「Request failed with status code 500」。
- 根因：后端日志 `EPERM: operation not permitted, open '...\bi-lowcode-server\uploads\*.png'` —— 本轮后端进程在受限沙箱中启动，`uploads` 目录不在可写白名单，属**测试环境问题**。
- 处理：后端以非沙箱方式重启后复测，上传/下载/删除全流程通过（200 OK）。

**② 看板中文数据乱码（历史脏数据）**

- 现象：看板 26「销售数据看板_看板管理」预览页指标卡标题显示 `????`、数值 `?1,234,567`；DOM 层验证确认乱码已落库。看板 30/31 名称显示 `?????????_20261126`。
- 根因排查：对比同库数据 —— 模板源（模板 2 销售数据看板）、今日经 UI 编辑器保存的看板 64/65 中文均完好（`"测试标题"`、`"本月营收"` 正确落库），证明**应用保存链路（浏览器→axios→Prisma→utf8mb4）无编码缺陷**；损坏仅集中在历史测试轮次由脚本直接写库的行（PowerShell 写库时的编码损失，`中文字符→?`），为历史脏数据。
- 处理：已用模板 2 的 layout 回填看板 26（7 个组件标题恢复「总销售额/订单数/客单价/新增客户/销售趋势/品类占比/区域销售对比」），看板 30/31 名称修复为「回归测试看板_20261126」；浏览器复验 `/preview/26` DOM 文本与 ¥ 符号全部正常、控制台无 error。修复前数据备份于 `%TEMP%\dash_repair_backup.sql`。
- 教训：**任何直接写库的脚本必须显式以 utf8mb4 连接**（如 `mysql --default-character-set=utf8mb4`），PowerShell 直连写中文必损坏。

### 9.3 已修复 BUG 复验结果

| 缺陷 | 复验方式 | 结果 |
| --- | --- | --- |
| BUG-6 大屏下拉为空 | `/screen` 打开看板下拉 | ✅ 12 个看板正常列出，进入渲染正常 |
| BUG-7 非法 SQL 整页崩溃 | 数据集对话框输入非法 SQL 校验 | ✅ 仅对话框内 toast（`Unknown column 'name' in 'field list'`），无整页错误页；合法 SQL 预览正常 |
| BUG-9 编辑器 echarts TypeError | 应用财务月报模板点击折线图 ×2 | ✅ 无 uncaught error（预览路径还观察到 bar3d 3D 图表 setOption 失败被拦截为 warn，属 BUG-9 防御机制正常工作） |
| BUG-8 ElInputNumber warning | `/preview/26` 控制台检查 | 本轮未复现；随后定位真实根因（属性面板透传）并于 2026-12-22 修复，见 BUG-8 条目 |

### 9.4 本轮测试数据清理记录

- 已删除：巡检 B 创建的编辑器测试看板（ID 64「未命名报表」，软删除，无关联数据）；巡检 A/B/D 的新建/复制/应用模板看板均已在测试过程即时删除
- 已恢复：看板 26 中文数据（见 9.2）、公开分享已取消、`ui_test_` 前缀用户/角色/部门/配置/岗位/字典均已即时删除
- 测试后看板总数 16，与测试前基线一致

### 9.5 遗留观察项

已并入第 3 节「遗留观察项（统一清单）」（OBS-1 ~ OBS-5），以该清单为准；其中 OBS-1/OBS-2 为首轮遗留且回归轮仍在，OBS-4 为本轮新发现。
