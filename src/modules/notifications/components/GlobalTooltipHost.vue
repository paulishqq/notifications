<script setup lang="ts">
/**
 * @component GlobalTooltipHost
 * Глобальный синглтон-контейнер всплывающих подсказок (монтируется один раз в NotificationAdminView через Teleport в <body>).
 */
import { useTooltip } from '../composables/useTooltip'

const { activeTooltip, tooltipWidth } = useTooltip()
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition duration-150 ease-out"
      enter-from-class="opacity-0 scale-95"
      enter-to-class="opacity-100 scale-100"
      leave-active-class="transition duration-100 ease-in"
      leave-from-class="opacity-100 scale-100"
      leave-to-class="opacity-0 scale-95"
    >
      <div
        v-if="activeTooltip"
        class="fixed z-[9999] pointer-events-none rounded-xl bg-slate-900 text-slate-100 px-3.5 py-2.5 shadow-2xl border border-slate-700/80 text-left leading-relaxed"
        :style="{
          top: activeTooltip.top + 'px',
          left: activeTooltip.left + 'px',
          width: tooltipWidth + 'px',
          transform: activeTooltip.placeBelow ? 'translateY(0)' : 'translateY(-100%)',
        }"
      >
        <div v-if="activeTooltip.title" class="text-xs font-semibold text-emerald-400 mb-1">
          {{ activeTooltip.title }}
        </div>
        <div class="text-[12px] text-slate-200 font-normal">
          {{ activeTooltip.text }}
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
