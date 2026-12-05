<script setup lang="ts">
/**
 * @component InfoTooltip
 * Кнопка-триггер глобальной подсказки (варианты: кружок «i» или пилюля «+N» для списка доп. языков).
 * Используется по всему модулю вместо нативных HTML-атрибутов title.
 */
import { onBeforeUnmount, ref } from 'vue'
import { useTooltip } from '../composables/useTooltip'

const props = withDefaults(
  defineProps<{
    title?: string
    text: string
    badgeText?: string
    variant?: 'circle' | 'pill'
  }>(),
  {
    title: '',
    badgeText: 'i',
    variant: 'circle',
  },
)

const elRef = ref<HTMLElement | null>(null)
const { showTooltip, hideTooltip } = useTooltip()

function handleEnter(e: Event): void {
  const el = e.currentTarget as HTMLElement | null
  if (el) showTooltip(el, props.title, props.text)
}

onBeforeUnmount(() => {
  if (elRef.value) hideTooltip(elRef.value)
})
</script>

<template>
  <span
    ref="elRef"
    tabindex="0"
    class="inline-flex items-center justify-center select-none cursor-help align-middle transition-colors shrink-0"
    :class="
      variant === 'pill'
        ? 'px-1.5 py-0.5 rounded text-[10.5px] font-bold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200'
        : 'w-4 h-4 rounded-full text-[10px] font-bold bg-slate-200/85 text-slate-600 hover:bg-emerald-600 hover:text-white'
    "
    @mouseenter="handleEnter"
    @mouseleave="hideTooltip(elRef)"
    @focus="handleEnter"
    @blur="hideTooltip(elRef)"
    @click.stop
  >
    {{ badgeText }}
  </span>
</template>
