<script setup lang="ts">
/**
 * @component TemplatesTable
 * Главный реестр уведомлений активной ветки (DEV / DEMO / PROD) и выбранного микросервиса.
 *
 * Особенности реализации:
 * - Кастомная виртуализация строк (ROW_HEIGHT = 76px, OVERSCAN = 8, ResizeObserver) держит DOM лёгким на 1000+ шаблонах.
 * - Панель фильтров: ряд 1 — 3 ветки + галочка «Изменения» (сохраняется при смене ветки) + поиск; ряд 2 — 4 статуса (включая deleted).
 * - На мобильных экранах (<md) таблица автоматически переключается на компактные карточки.
 */
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { useNotificationsStore } from '../composables/useNotificationsStore'
import { ENVIRONMENTS, resolveStateColor } from '../constants'
import type { NotificationTemplate, StateColorKey, TemplateStatus } from '../types'
import { getCustomIcon } from '../utils/richParser'
import InfoTooltip from './InfoTooltip.vue'

const emit = defineEmits<{
  open: [id: string, stateKey?: string]
  create: []
  duplicate: [id: string]
  compareBranches: [eventKey: string]
}>()

const store = useNotificationsStore()
const scrollEl = useTemplateRef<HTMLElement>('scrollContainerEl')
const copiedId = ref<string | null>(null)

// Фиксированная высота строки для O(1)-расчёта видимого окна виртуализации без внешних библиотек.
const ROW_HEIGHT = 76
const OVERSCAN = 8
const scrollTop = ref(0)
const viewportHeight = ref(680)
let ro: ResizeObserver | null = null
let copyTimer: ReturnType<typeof setTimeout> | null = null

onMounted(() => {
  const el = scrollEl.value
  if (!el) return
  if (el.clientHeight > 0) viewportHeight.value = el.clientHeight
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver((entries) => {
      const h = entries[0]?.contentRect.height
      if (h && h > 0) viewportHeight.value = h
    })
    ro.observe(el)
  }
})

onBeforeUnmount(() => {
  ro?.disconnect()
  if (copyTimer) clearTimeout(copyTimer)
})

const STATUS_TABS: Array<{ key: TemplateStatus; label: string }> = [
  { key: 'active', label: 'Активна' },
  { key: 'draft', label: 'Черновик' },
  { key: 'disabled', label: 'Отключена' },
  { key: 'deleted', label: 'Удалена' },
]

const STATE_BADGE_CLS: Record<StateColorKey, string> = {
  blue: 'bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100',
  amber: 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100',
  indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100',
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100',
  rose: 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100',
  slate: 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200',
}

const totalFiltered = computed(() => store.filteredTemplates.value.length)

const visibleWindow = computed(() => {
  const total = totalFiltered.value
  if (total === 0) return { startIdx: 0, endIdx: 0, topPad: 0, bottomPad: 0, rows: [] }

  const startIdx = Math.max(0, Math.floor(scrollTop.value / ROW_HEIGHT) - OVERSCAN)
  const count = Math.ceil(viewportHeight.value / ROW_HEIGHT) + OVERSCAN * 2
  const endIdx = Math.min(total, startIdx + count)
  const env = store.activeEnv.value

  const rows = store.filteredTemplates.value.slice(startIdx, endIdx).map((tpl) => {
    const firstIcon = getCustomIcon(tpl.states[0]?.iconSlot)
    const svc = store.serviceMap.value.get(tpl.serviceId)
    const cat = store.categoryMap.value.get(tpl.categoryId)
    const idxMeta = store.getTemplateIndex(tpl.id)
    const summary = store.branchSummaryByEventKey.value.get(tpl.eventKey)

    let branchBadgeLabel = '✓ Все 3 ветки'
    let branchBadgeCls = 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
    if (summary) {
      const curSlot = summary.envs[env]
      if (env !== 'prod' && curSlot.isNewComparedToProd) {
        branchBadgeLabel = '✨ Новый в ' + env.toUpperCase()
        branchBadgeCls = 'bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100'
      } else if (env !== 'prod' && curSlot.differsFromProd) {
        branchBadgeLabel = '⇄ ' + env.toUpperCase() + ' ≠ PROD'
        branchBadgeCls = 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
      } else if (summary.pendingBranches.length > 0) {
        branchBadgeLabel = '⇄ ' + summary.pendingBranches.map((b) => b.toUpperCase()).join(', ')
        branchBadgeCls = 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
      } else if (summary.hasAnyBranchDiff) {
        branchBadgeLabel = '⇄ Есть отличия'
        branchBadgeCls = 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
      }
    }

    return {
      tpl,
      iconBadge: firstIcon?.shortBadge ?? '🔔',
      iconColor: firstIcon?.color ?? '#10b981',
      serviceName: svc?.name ?? tpl.serviceId,
      categoryName: cat?.name ?? 'Раздел',
      idxMeta,
      branchBadgeLabel,
      branchBadgeCls,
    }
  })

  return {
    startIdx,
    endIdx,
    topPad: startIdx * ROW_HEIGHT,
    bottomPad: Math.max(0, (total - endIdx) * ROW_HEIGHT),
    rows,
  }
})

function onScroll(e: Event): void {
  const el = e.target as HTMLElement
  scrollTop.value = el.scrollTop
}

watch(
  [
    () => store.activeEnv.value,
    () => store.activeServiceId.value,
    () => store.activeCategoryId.value,
    () => store.statusFilter.value,
    () => store.onlyChangedBranches.value,
    () => store.debouncedSearch.value,
  ],
  () => {
    scrollTop.value = 0
    if (scrollEl.value) scrollEl.value.scrollTop = 0
  },
)

async function copyKey(tpl: NotificationTemplate): Promise<void> {
  await store.copyToClipboard(tpl.eventKey, 'event_key ' + tpl.eventKey)
  copiedId.value = tpl.id
  if (copyTimer) clearTimeout(copyTimer)
  copyTimer = setTimeout(() => {
    if (copiedId.value === tpl.id) copiedId.value = null
  }, 1400)
}
</script>

<template>
  <section class="flex-1 flex flex-col min-w-0 bg-slate-50/60 overflow-hidden">
    <!-- Заголовок раздела -->
    <div class="px-4 sm:px-7 pt-4 pb-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
      <div>
        <div class="flex items-center gap-2 flex-wrap">
          <span
            class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border"
            :style="{
              backgroundColor: store.activeService.value.color + '14',
              color: store.activeService.value.color,
              borderColor: store.activeService.value.color + '40',
            }"
          >
            <span class="w-1.5 h-1.5 rounded-full" :style="{ backgroundColor: store.activeService.value.color }" />
            {{ store.activeService.value.name }}
          </span>

          <h1 class="text-lg sm:text-xl font-bold text-slate-900">
            {{ store.activeCategory.value ? store.activeCategory.value.name : 'Все уведомления' }}
          </h1>
          <span v-if="store.activeCategory.value" class="px-2 py-0.5 rounded-md bg-slate-200/70 text-slate-600 font-mono text-xs">
            {{ store.activeCategory.value.prefix }}*
          </span>
        </div>
        <p class="text-xs text-slate-500 mt-0.5">
          Переключайте ветки DEV / DEMO / PROD или нажмите на статус в колонке «Ветки» для сравнения изменений
        </p>
      </div>

      <button
        type="button"
        class="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold shadow-xs transition cursor-pointer"
        @click="emit('create')"
      >
        + Создать уведомление
      </button>
    </div>

    <!-- Панель фильтров: Строка 1 (Ветки DEV/DEMO/PROD + галочка «Изменения» + Поиск), Строка 2 (Статусы под ветками) -->
    <div class="px-4 sm:px-7 pb-3 shrink-0">
      <div class="bg-white rounded-2xl border border-slate-200 px-3.5 py-2.5 space-y-2.5">
        <!-- Ряд 1: Ветки + галочка Изменения + Поиск -->
        <div class="flex flex-wrap items-center justify-between gap-2.5">
          <div class="flex items-center gap-2.5 flex-wrap">
            <div class="inline-flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200/80 gap-0.5">
              <button
                v-for="env in ENVIRONMENTS"
                :key="env.key"
                type="button"
                class="px-3 py-1 rounded-lg text-xs font-bold transition inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                :class="
                  store.activeEnv.value === env.key
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                "
                @click="store.activeEnv.value = env.key"
              >
                <span class="w-1.5 h-1.5 rounded-full" :class="env.dotClass" />
                <span>{{ env.short }}</span>
                <span
                  v-if="env.key !== 'prod' && (store.pendingCountsByEnv.value[env.key] ?? 0) > 0"
                  class="px-1.5 py-0.5 rounded-full text-[10px] leading-none font-extrabold bg-amber-100 text-amber-900"
                >
                  {{ store.pendingCountsByEnv.value[env.key] }}
                </span>
              </button>
            </div>

            <!-- Галочка «Изменения» (сохраняет состояние при переключении веток) -->
            <label
              class="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer select-none transition"
              :class="
                store.onlyChangedBranches.value
                  ? 'bg-amber-50 border-amber-300 text-amber-950 shadow-2xs'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              "
            >
              <input
                v-model="store.onlyChangedBranches.value"
                type="checkbox"
                class="w-3.5 h-3.5 rounded accent-amber-600 cursor-pointer"
              />
              <span>Изменения</span>
              <span
                class="text-[10px] px-1.5 py-0.5 rounded-full font-bold leading-none"
                :class="store.onlyChangedBranches.value ? 'bg-amber-600 text-white' : 'bg-slate-200/80 text-slate-700'"
              >
                {{ store.changedCountInScope.value }}
              </span>
            </label>
          </div>

          <div class="flex items-center gap-2.5 flex-1 min-w-[220px] sm:max-w-sm justify-end">
            <div class="relative flex-1">
              <input
                v-model="store.searchQuery.value"
                type="text"
                placeholder="Поиск по event_key, state, тексту..."
                class="w-full pl-3 pr-7 py-1.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white text-xs text-slate-800 focus:outline-none focus:border-emerald-500"
              />
              <button
                v-if="store.searchQuery.value"
                type="button"
                class="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs cursor-pointer"
                @click="store.searchQuery.value = ''"
              >
                ✕
              </button>
            </div>
            <span class="text-xs text-slate-500 whitespace-nowrap">
              Найдено: <strong class="text-slate-900">{{ totalFiltered }}</strong>
            </span>
          </div>
        </div>

        <!-- Ряд 2: Фильтры статусов ниже под ветками (без пункта «Все») -->
        <div class="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
          <div class="inline-flex items-center bg-slate-100 p-1 rounded-xl gap-0.5">
            <button
              v-for="tab in STATUS_TABS"
              :key="tab.key"
              type="button"
              class="px-3 py-1 rounded-lg text-xs font-semibold transition inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              :class="store.statusFilter.value === tab.key ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-800'"
              @click="store.statusFilter.value = tab.key"
            >
              <span>{{ tab.label }}</span>
              <span class="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-200/70 text-slate-600">
                {{ store.statusCounts.value[tab.key] }}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Контейнер списка -->
    <div class="px-4 sm:px-7 pb-4 flex-1 min-h-0 flex flex-col">
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xs flex-1 min-h-0 flex flex-col overflow-hidden">
        <div ref="scrollContainerEl" class="flex-1 overflow-y-auto" @scroll.passive="onScroll">
          <!-- МОБИЛЬНЫЕ КАРТОЧКИ (< md) -->
          <div class="md:hidden divide-y divide-slate-100">
            <div v-if="visibleWindow.topPad > 0" :style="{ height: visibleWindow.topPad + 'px' }" />
            <div
              v-for="row in visibleWindow.rows"
              :key="row.tpl.id"
              class="p-3.5 space-y-2 active:bg-emerald-50/50"
              @click="emit('open', row.tpl.id)"
            >
              <div class="flex items-start justify-between gap-2">
                <div class="flex items-center gap-2 min-w-0">
                  <span
                    class="w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 border"
                    :style="{ backgroundColor: row.iconColor + '15', color: row.iconColor, borderColor: row.iconColor + '35' }"
                  >
                    {{ row.iconBadge }}
                  </span>
                  <div class="min-w-0">
                    <div class="text-xs font-bold text-slate-900 truncate">{{ row.tpl.name }}</div>
                    <div class="text-[11px] text-slate-500 truncate">{{ row.serviceName }} • {{ row.categoryName }}</div>
                  </div>
                </div>
                <button
                  type="button"
                  class="px-2 py-0.5 rounded-lg border text-[10.5px] font-semibold shrink-0"
                  :class="row.branchBadgeCls"
                  @click.stop="emit('compareBranches', row.tpl.eventKey)"
                >
                  {{ row.branchBadgeLabel }}
                </button>
              </div>

              <div class="flex items-center gap-1 flex-wrap">
                <button
                  v-for="st in row.tpl.states"
                  :key="st.state"
                  type="button"
                  class="px-2 py-0.5 rounded-md text-[10.5px] font-semibold border"
                  :class="STATE_BADGE_CLS[resolveStateColor(st.state, st.color)]"
                  @click.stop="emit('open', row.tpl.id, st.state)"
                >
                  {{ st.label }} <span class="font-mono opacity-75">{{ st.state }}</span>
                </button>
              </div>

              <div class="flex items-center justify-between gap-2 pt-0.5">
                <button
                  type="button"
                  class="px-2 py-0.5 rounded bg-slate-100 font-mono text-[11px] text-slate-800 truncate"
                  @click.stop="copyKey(row.tpl)"
                >
                  {{ row.tpl.eventKey }} {{ copiedId === row.tpl.id ? '✓' : '❐' }}
                </button>
                <div class="flex items-center gap-1 shrink-0">
                  <span
                    class="px-1.5 py-0.5 rounded text-[10px] font-bold border"
                    :class="row.idxMeta.hasRu ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-50 text-slate-400 border-slate-200'"
                  >RU</span>
                  <span
                    class="px-1.5 py-0.5 rounded text-[10px] font-bold border"
                    :class="row.idxMeta.hasEng ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-50 text-slate-400 border-slate-200'"
                  >ENG</span>
                  <InfoTooltip
                    v-if="row.idxMeta.extraLocalesCount > 0"
                    variant="pill"
                    :badge-text="'+' + row.idxMeta.extraLocalesCount"
                    title="Дополнительные языки"
                    :text="row.idxMeta.extraLocalesTooltip"
                  />
                </div>
              </div>
            </div>
            <div v-if="visibleWindow.bottomPad > 0" :style="{ height: visibleWindow.bottomPad + 'px' }" />
          </div>

          <!-- ДЕСКТОПНАЯ 7-КОЛОНОЧНАЯ ВИРТУАЛЬНАЯ ТАБЛИЦА (>= md) -->
          <table class="hidden md:table w-full text-left border-collapse table-fixed">
            <colgroup>
              <col />
              <col />
              <col class="w-36" />
              <col class="w-48" />
              <col class="w-28" />
              <col class="w-32" />
              <col class="w-14" />
            </colgroup>
            <thead class="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th class="py-3 pl-5 pr-3">Уведомление</th>
                <th class="py-3 px-3">
                  <span class="inline-flex items-center gap-1.5">
                    <span>Состояния (state)</span>
                    <InfoTooltip
                      title="Динамический параметр state"
                      text="К одному event_key привязываются все фазы жизни уведомления (new, pending, processing, success, error). Нажмите на пилюлю, чтобы открыть редактор сразу на этой фазе."
                    />
                  </span>
                </th>
                <th class="py-3 px-3">
                  <span class="inline-flex items-center gap-1.5">
                    <span>Ветки</span>
                    <InfoTooltip
                      title="Сравнение веток (DEV / DEMO / PROD)"
                      text="Показывает, одинаков ли шаблон во всех 3 ветках или есть отличия. Нажмите на плашку, чтобы сравнить изменения бок о бок."
                    />
                  </span>
                </th>
                <th class="py-3 px-3">
                  <span class="inline-flex items-center gap-1.5">
                    <span>Ключ события</span>
                    <InfoTooltip
                      title="event_key"
                      text="Базовый идентификатор события микросервиса. Кликните по ключу, чтобы скопировать."
                    />
                  </span>
                </th>
                <th class="py-3 px-3">Языки</th>
                <th class="py-3 px-3">Версия</th>
                <th class="py-3 pl-2 pr-4 text-right">Дубль</th>
              </tr>
            </thead>

            <tbody class="divide-y divide-slate-100 text-sm">
              <tr v-if="visibleWindow.topPad > 0" :style="{ height: visibleWindow.topPad + 'px' }">
                <td colspan="7" class="p-0 border-0" />
              </tr>

              <tr
                v-for="row in visibleWindow.rows"
                :key="row.tpl.id"
                class="h-[76px] group hover:bg-emerald-50/40 cursor-pointer transition-colors"
                :class="store.highlightedTemplateId.value === row.tpl.id ? 'bg-amber-50/80 ring-2 ring-inset ring-amber-300' : ''"
                @click="emit('open', row.tpl.id)"
              >
                <!-- 1. Уведомление -->
                <td class="pl-5 pr-3 py-2 align-middle">
                  <div class="flex items-center gap-2.5 min-w-0">
                    <span
                      class="w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 border"
                      :style="{ backgroundColor: row.iconColor + '15', color: row.iconColor, borderColor: row.iconColor + '35' }"
                    >
                      {{ row.iconBadge }}
                    </span>
                    <div class="min-w-0 flex-1">
                      <div class="font-semibold text-slate-900 group-hover:text-emerald-800 truncate">{{ row.tpl.name }}</div>
                      <div class="text-[11px] text-slate-400 truncate mt-0.5">
                        {{ row.serviceName }} • {{ row.categoryName }}
                      </div>
                    </div>
                  </div>
                </td>

                <!-- 2. Состояния (state) -->
                <td class="px-3 py-2 align-middle">
                  <div class="flex items-center gap-1 flex-wrap">
                    <button
                      v-for="st in row.tpl.states"
                      :key="st.state"
                      type="button"
                      class="px-2 py-0.5 rounded-md text-[10.5px] font-semibold border transition cursor-pointer shrink-0"
                      :class="[STATE_BADGE_CLS[resolveStateColor(st.state, st.color)], !st.enabled ? 'opacity-45 line-through' : '']"
                      @click.stop="emit('open', row.tpl.id, st.state)"
                    >
                      {{ st.label }} <span class="font-mono text-[9.5px] opacity-75">{{ st.state }}</span>
                    </button>
                  </div>
                </td>

                <!-- 3. Ветки -->
                <td class="px-3 py-2 align-middle">
                  <button
                    type="button"
                    class="max-w-full px-2 py-1 rounded-lg border text-[11px] font-semibold transition cursor-pointer inline-flex items-center gap-1 truncate"
                    :class="row.branchBadgeCls"
                    @click.stop="emit('compareBranches', row.tpl.eventKey)"
                  >
                    <span class="truncate">{{ row.branchBadgeLabel }}</span>
                  </button>
                </td>

                <!-- 4. Ключ события -->
                <td class="px-3 py-2 align-middle">
                  <button
                    type="button"
                    class="max-w-full inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200/80 text-slate-800 font-mono text-xs border border-slate-200/80 cursor-pointer"
                    @click.stop="copyKey(row.tpl)"
                  >
                    <span class="truncate">{{ row.tpl.eventKey }}</span>
                    <span class="text-[11px] shrink-0" :class="copiedId === row.tpl.id ? 'text-emerald-600 font-bold' : 'text-slate-400'">
                      {{ copiedId === row.tpl.id ? '✓' : '❐' }}
                    </span>
                  </button>
                </td>

                <!-- 5. Языки -->
                <td class="px-3 py-2 align-middle">
                  <div class="flex items-center gap-1">
                    <span
                      class="px-1.5 py-0.5 rounded text-[10.5px] font-bold border"
                      :class="row.idxMeta.hasRu ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-50 text-slate-400 border-slate-200'"
                    >
                      RU
                    </span>
                    <span
                      class="px-1.5 py-0.5 rounded text-[10.5px] font-bold border"
                      :class="row.idxMeta.hasEng ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-50 text-slate-400 border-slate-200'"
                    >
                      ENG
                    </span>
                    <InfoTooltip
                      v-if="row.idxMeta.extraLocalesCount > 0"
                      variant="pill"
                      :badge-text="'+' + row.idxMeta.extraLocalesCount"
                      :title="'Дополнительные переводы (' + row.idxMeta.extraLocalesCount + ' из 13)'"
                      :text="row.idxMeta.extraLocalesTooltip"
                    />
                  </div>
                </td>

                <!-- 6. Версия и автор -->
                <td class="px-3 py-2 align-middle text-xs">
                  <div class="font-medium text-slate-700 truncate">
                    v{{ row.tpl.version }} • <span class="text-blue-600">{{ row.tpl.author }}</span>
                  </div>
                  <div class="text-slate-400 text-[11px] truncate">{{ row.tpl.updatedAt }}</div>
                </td>

                <!-- 7. Умное дублирование -->
                <td class="pl-2 pr-4 py-2 align-middle text-right">
                  <button
                    type="button"
                    class="px-2 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-emerald-50 hover:border-emerald-300 text-slate-600 hover:text-emerald-800 text-xs font-semibold transition cursor-pointer"
                    @click.stop="emit('duplicate', row.tpl.id)"
                  >
                    ❐
                  </button>
                </td>
              </tr>

              <tr v-if="visibleWindow.bottomPad > 0" :style="{ height: visibleWindow.bottomPad + 'px' }">
                <td colspan="7" class="p-0 border-0" />
              </tr>

              <tr v-if="totalFiltered === 0">
                <td colspan="7" class="py-12 text-center text-sm text-slate-400">
                  По выбранным фильтрам уведомления не найдены.
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="px-5 py-2 bg-slate-50/90 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500 shrink-0">
          <span>
            Ветка: <strong class="text-slate-800 uppercase">{{ store.activeEnv.value }}</strong> • Показано
            <strong>{{ totalFiltered ? visibleWindow.startIdx + 1 : 0 }}–{{ visibleWindow.endIdx }}</strong> из
            <strong>{{ totalFiltered }}</strong>
          </span>
          <span class="hidden sm:inline text-[11px] text-slate-400">В DOM смонтировано: {{ visibleWindow.rows.length }} строк</span>
        </div>
      </div>
    </div>
  </section>
</template>
