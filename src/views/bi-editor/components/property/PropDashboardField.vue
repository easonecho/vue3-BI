<template>
  <ElSelect
    :model-value="normalizedValue"
    filterable
    clearable
    :loading="loading"
    :placeholder="t('editorMaterial.ui.selectDashboardPlaceholder')"
    @update:model-value="(v: number | string | null | undefined) => emit('update:modelValue', v ?? null)"
  >
    <ElOption v-for="item in options" :key="item.id" :label="item.name" :value="item.id" />
  </ElSelect>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { getDashboardList } from '@/api/dashboard'

const { t } = useI18n()

const props = defineProps<{ modelValue: unknown }>()
const emit = defineEmits<{ (e: 'update:modelValue', value: unknown): void }>()

const loading = ref(false)
const options = ref<Array<{ id: number; name: string }>>([])

const normalizedValue = computed(() => {
  const n = Number(props.modelValue)
  return Number.isFinite(n) && n > 0 ? n : undefined
})

onMounted(async () => {
  loading.value = true
  try {
    const res = await getDashboardList({ page: 1, pageSize: 200 })
    options.value = (res.data?.list ?? []).map((item) => ({ id: item.id, name: item.name }))
  } catch {
    // 错误提示由全局请求拦截器统一处理，这里仅结束加载态
    options.value = []
  } finally {
    loading.value = false
  }
})
</script>
