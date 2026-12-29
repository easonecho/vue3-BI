# BI 组件插件开发指南

本文说明如何为 BI 编辑器扩展新的可视化组件。提供两种方式：

| 方式 | 适用场景 | 是否需要重新构建 |
| --- | --- | --- |
| 源码内置组件 | 官方组件；需要数据绑定、服务端聚合、图表能力 | 是 |
| 运行时外部插件 | 客户私有组件；免编译、热插拔 | 否（部署 JS 即可） |

---

## 一、核心数据结构：ComponentDefinition

每个组件类型的单一真相源（定义位于 `src/views/bi-editor/component-defs/schema/props.ts`）：

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `type` | ✓ | 唯一类型标识（kebab-case），不可与已有组件重复 |
| `meta.name` | ✓ | 左侧组件库中显示的名称 |
| `meta.category` | ✓ | 分类，仅支持 `basic` / `chart` / `data` / `info` |
| `meta.icon` | ✓ | Element Plus 图标名（如 `Star`），预留字段 |
| `meta.defaultWidth` / `meta.defaultHeight` | ✓ | 拖入画布时的初始尺寸（px） |
| `widget` | ✓ | 渲染组件（SFC 或 `defineComponent` 产物） |
| `propsSchema` | ✓ | 属性面板 Schema，右侧面板据此自动生成表单 |
| `extraDefaults` | | 不适合表单编辑的复杂默认值（如静态 `data` 数组） |
| `defaultStyle` | | 卡片默认样式：`backgroundColor` / `borderRadius` / `borderColor` / `borderWidth` / `borderStyle` |
| `supportsDataBinding` | | 是否在右侧显示「数据」面板 |
| `dataBindingSchema` | | 数据绑定字段槽位（声明需要从数据集映射哪些字段） |

默认 props 由 `getDefaultProps(type)` 自动派生 = `propsSchema[].default` + `extraDefaults`，无需手写。

---

## 二、源码内置组件

### 2.1 目录结构

```
src/views/bi-editor/component-defs/
  hello-card/
    index.ts     # 导出 definition（default 或命名导出均可）
    Widget.vue   # 渲染组件，props 为 { comp: ComponentInstance }
  _shared/       # 仅公共组件（BaseChart 等），不参与自动注册
```

`registry.ts` 使用 `import.meta.glob('./*/index.ts', { eager: true })` 自动扫描注册，**无需修改任何注册表文件**；新增目录后重启 dev server 即生效。

### 2.2 最小示例

`src/views/bi-editor/component-defs/hello-card/index.ts`：

```ts
import type { ComponentDefinition } from '../types'
import Widget from './Widget.vue'

const definition: ComponentDefinition = {
  type: 'hello-card',
  meta: {
    name: '问候卡片',
    category: 'basic',
    icon: 'Star',
    defaultWidth: 240,
    defaultHeight: 120,
  },
  widget: Widget,
  propsSchema: [
    { key: 'text', label: '文本', type: 'input', default: 'Hello BI' },
    { key: 'fontSize', label: '字号', type: 'number', default: 20, min: 12, max: 72 },
  ],
  defaultStyle: {},
}

export default definition
```

`src/views/bi-editor/component-defs/hello-card/Widget.vue`：

```vue
<template>
  <div class="hello-card" :style="{ fontSize: `${comp.props.fontSize}px` }">
    {{ comp.props.text }}
  </div>
</template>

<script setup lang="ts">
import type { ComponentInstance } from '@/views/bi-editor/types'

// 只需声明 props，模板中可直接使用 comp（保持对 props 更新的响应性）
defineProps<{ comp: ComponentInstance }>()
</script>

<style scoped>
.hello-card {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
}
</style>
```

### 2.3 Widget 约定

- props 固定为 `{ comp: ComponentInstance }`；坐标、尺寸、选中态、缩放手柄全部由画布外层处理，Widget 只负责渲染内容区（`width/height: 100%`）。
- 读取配置：`comp.props.xxx`；读取绑定字段：`comp.dataConfig.xxx`；读取数据集：`comp.dataSource.datasetId`。
- 外层卡片已应用 `comp.style`，Widget 内部样式建议由 `comp.props` 控制（如 `bgColor`），避免两层样式互相覆盖。
- 图表类组件请复用 `_shared/BaseChart.vue`，它已内置加载中 / 空数据 / 错误状态，以及图表筛选、联动、下钻能力。

### 2.4 ⚠️ 循环依赖红线（必读）

`component-defs/**` 下的 Widget / index.ts **禁止静态 `import` `@/stores/bi-editor`**。

原因：`store → metadata.ts → component-defs/index.ts → Widget → store` 会形成循环依赖，Vite 下表现为白屏并报错：

```
Cannot access 'componentDefinitions' before initialization
```

需要读写 store 时的两种做法：

1. 在事件回调中动态引入：

```ts
const { useBiEditorStore } = await import('@/stores/bi-editor')
const store = useBiEditorStore()
```

2. 把交互 UI 放进 `right-panel/PropsSinglePanel.vue`（该文件可正常静态依赖 store），Widget 只负责展示。

### 2.5 i18n

- 内置组件的 name / label 用 getter 包一层 `i18n.global.t(...)`，保证切换语言即时生效：

```ts
import i18n from '@/i18n'
const t = (key: string) => i18n.global.t(key)

meta: {
  get name() {
    return t('editorMaterial.meta.helloCard')
  },
  // ...
}
```

- 新增 key 必须同时写入 `src/i18n/locales/fragments/zh-CN/` 与 `en-US/`；`src/i18n/locales.test.ts` 会强校验两语言 key 完全一致。

### 2.6 数据绑定（可选）

- 声明 `supportsDataBinding: true` + `dataBindingSchema` 后，右侧「数据」面板自动生成字段映射 UI。
- 取数推荐组合：`useDatasetBinding`（加载数据集行 / 注册加载状态）→ `useChartAggregation` / `useMetricAggregation`（服务端聚合下推）。
- 相关模块：`src/views/bi-editor/composables/useDatasetBinding.ts`、`useChartAggregation.ts`。

---

## 三、运行时外部插件（免编译）

### 3.1 启动流程

1. `main.ts` 调用 `installPluginSdk()`，暴露全局 `window.BI`
2. `loadExternalPlugins()` 读取插件清单，逐个注入 `<script>`
3. 全部加载完成或等待 3s 超时后执行 `app.mount('#app')`；单个插件失败只告警，不影响应用启动

清单来源（优先级从高到低）：

1. `localStorage['bi_plugin_manifests']`，格式 `[{"name":"示例","url":"/plugins/xxx.js"}]`
2. 静态清单 `/plugins/manifest.json`，格式 `{"plugins":[{"name":"示例","url":"/plugins/xxx.js"}]}`

### 3.2 SDK API

```js
window.BI = {
  version: '1.0.0',
  Vue,                                 // Vue 运行时（h / defineComponent / ref ...）
  registerComponent: (def) => boolean, // 注册组件；type 重复时返回 false
}
```

### 3.3 可运行示例

- `public/plugins/sample-plugin.js`：注册「公告横幅」组件（`info` 分类），演示 `input` / `colorpicker` / `number` / `switch` 四类属性。
- `public/plugins/manifest.json`：已登记该示例，启动后左侧组件库「信息」分组可见「公告横幅（插件示例）」。

最小插件脚本骨架：

```js
;(function () {
  const BI = window.BI
  if (!BI) return
  const { h, defineComponent } = BI.Vue

  const MyWidget = defineComponent({
    props: { comp: { type: Object, required: true } },
    setup(props) {
      return () => h('div', String(props.comp.props.text || ''))
    },
  })

  BI.registerComponent({
    type: 'my-widget',
    meta: { name: '我的组件', category: 'basic', icon: 'Star', defaultWidth: 240, defaultHeight: 120 },
    widget: MyWidget,
    propsSchema: [{ key: 'text', label: '文本', type: 'input', default: 'Hello' }],
  })
})()
```

### 3.4 限制

- `type` 全局唯一，重复注册仅告警并跳过。
- `category` 仅支持 `basic` / `chart` / `data` / `info`，其他值会直接抛错。
- 必须在 `app.mount` 之前完成注册；运行期注册不会刷新左侧分组。
- 不能使用 `.vue` SFC（浏览器无法编译），需用 `BI.Vue.h()` / `defineComponent()` 手写渲染函数。
- 单个脚本加载超时 15 秒。
- 插件脚本以页面权限运行，请只加载可信来源。

---

## 四、propsSchema 字段说明

### 4.1 PropField

| 字段 | 说明 |
| --- | --- |
| `key` | 对应 `comp.props[key]` |
| `label` | 面板中的字段标签 |
| `type` | 控件类型，见下表 |
| `default` | 默认值（`getDefaultProps` 的唯一来源） |
| `group` | 分组标题，同 group 的字段渲染在同一 section |
| `placeholder` / `tip` | 占位提示 / 额外说明 |
| `min` / `max` / `step` | `number` / `slider` 的取值范围 |
| `options` | `select` 的选项：`{ label, value }[]` |
| `readonly` | 是否只读 |
| `visibleWhen` | 条件显隐，见 4.3 |
| `columns` | `table` 类型的列定义 |
| `assetType` / `multiple` | `asset` 类型专用：素材分类、是否多选 |

### 4.2 控件类型（PropFieldType）

`input` / `textarea` / `number` / `slider` / `colorpicker` / `select` / `switch` / `checkbox` / `table` / `json` / `asset`

### 4.3 条件显隐 visibleWhen

```ts
{
  key: 'tabBarHeight',
  label: '页签栏高度',
  type: 'number',
  default: 36,
  // 仅当 props.showTabBar 为 true 时才显示
  visibleWhen: { field: 'showTabBar', truthy: true },
}
```

支持 `equals`（单值相等）/ `in`（多值任一匹配）/ `truthy`（为真）。

### 4.4 table 类型（列配置）

```ts
{
  key: 'columns',
  label: '列配置',
  type: 'table',
  default: [],
  columns: [
    { key: 'field', label: '字段', type: 'input' },
    { key: 'title', label: '标题', type: 'input' },
    { key: 'width', label: '宽度', type: 'number', min: 40, max: 800 },
    { key: 'align', label: '对齐', type: 'select', options: [{ label: '左', value: 'left' }] },
    { key: 'visible', label: '显示', type: 'switch' },
  ],
}
```

---

## 五、调试与常见问题

| 现象 | 原因 / 解决 |
| --- | --- |
| 控制台 `[BI Plugin] window.BI 未初始化` | 插件脚本先于 SDK 注入；应由 plugin-loader 注入，不要手动写进 index.html |
| `[BI Plugin] 组件类型 "x" 已存在, 已跳过注册` | type 与内置组件或已加载插件重复 |
| 白屏并报 `Cannot access 'componentDefinitions' before initialization` | Widget / index.ts 静态 import 了 store，见 2.4 |
| 左侧组件库看不到新组件 | 外部插件在 mount 之后才注册，或 manifest 未登记 / 脚本 404 |
| 属性面板不显示字段 | `propsSchema` 为空，或字段缺少 `key` / `label` / `type` / `default` |
| `[intlify] Not found 'xxx' key` | i18n 两语言文件缺少对应 key |

---

## 六、自检清单

- [ ] `type` 唯一、`category` 合法（basic / chart / data / info）
- [ ] `propsSchema` 每个字段都有 `key` / `label` / `type` / `default`
- [ ] Widget 只依赖 `comp` prop，未静态 import `@/stores/bi-editor`
- [ ] 内置组件新增的 i18n key 已同时补充 zh-CN 与 en-US
- [ ] `npx vue-tsc -b`、`npx eslint <files>`、相关单测通过
