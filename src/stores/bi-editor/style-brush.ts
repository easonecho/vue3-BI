import type { Ref } from 'vue'
import type { ComponentInstance } from '@/views/bi-editor/types'

export interface StyleBrushDeps {
  components: Ref<ComponentInstance[]>
  selectedId: Ref<string | null>
  selectedIds: Ref<string[]>
  pushHistory: () => void
}

export interface StyleBrushApi {
  copyStyle: () => boolean
  applyStyle: () => number
  /** 是否已有可应用的样式快照 */
  hasStyleClipboard: () => boolean
  /** 当前样式刷来源组件类型 (供 UI 提示) */
  brushType: () => string | null
}

interface StyleSnapshot {
  type: string
  props: Record<string, unknown>
  style: Record<string, unknown>
}

/**
 * 🔑 样式刷：复制某组件的外观/属性快照，一键应用到其他组件。
 *
 *   - 复制：取当前选中组件的 props + style 深拷贝快照。
 *   - 应用：
 *     - 同类型组件 → 外观 style + 属性 props 一并应用（等价"格式刷"）。
 *     - 跨类型组件 → 仅应用外观 style（props 结构不同，避免写坏配置）。
 *   - 应用后统一 pushHistory，可 Ctrl+Z 撤销。
 */
export function createStyleBrush(deps: StyleBrushDeps): StyleBrushApi {
  const { components, selectedId, selectedIds, pushHistory } = deps

  let brush: StyleSnapshot | null = null

  function copyStyle(): boolean {
    const id = selectedId.value
    const comp = id ? components.value.find((c) => c.id === id) : undefined
    if (!comp) return false
    brush = {
      type: comp.type,
      props: JSON.parse(JSON.stringify(comp.props ?? {})),
      style: JSON.parse(JSON.stringify(comp.style ?? {})),
    }
    return true
  }

  function applyStyle(): number {
    if (!brush) return 0
    const ids =
      selectedIds.value.length > 0
        ? [...selectedIds.value]
        : selectedId.value
          ? [selectedId.value]
          : []
    if (ids.length === 0) return 0
    let applied = 0
    for (const id of ids) {
      const idx = components.value.findIndex((c) => c.id === id)
      if (idx < 0) continue
      const comp = components.value[idx]
      const sameType = comp.type === brush.type
      components.value[idx] = {
        ...comp,
        // 同类型连属性一起刷; 跨类型仅刷外观, props 结构不同不可混用
        props: sameType
          ? (JSON.parse(JSON.stringify(brush.props)) as Record<string, unknown>)
          : comp.props,
        style: JSON.parse(JSON.stringify(brush.style)) as ComponentInstance['style'],
      }
      applied++
    }
    if (applied > 0) pushHistory()
    return applied
  }

  return {
    copyStyle,
    applyStyle,
    hasStyleClipboard: () => brush !== null,
    brushType: () => brush?.type ?? null,
  }
}
