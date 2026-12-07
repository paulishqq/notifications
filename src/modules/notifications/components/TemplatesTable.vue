<script setup lang="ts">
/**
 * @component TemplatesTable
 * Главный реестр уведомлений выбранного микросервиса и раздела.
 *
 * Особенности реализации:
 * - Кастомная виртуализация строк (ROW_HEIGHT = 76px, OVERSCAN = 8, ResizeObserver) держит DOM лёгким на 1000+ шаблонах.
 * - Компактная однорядная панель фильтров: 4 вкладки статусов (включая мягкое удаление deleted) + живой поиск.
 * - На мобильных экранах (<md) таблица автоматически переключается на карточки.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useNotificationsStore, type TemplateIndexEntry } from '../composables/useNotificationsStore'
import { resolveStateColor } from '../constants'
import type { ConsistencyGroup, NotificationTemplate, StateColorKey, TemplateStatus } from '../types'
import InfoTooltip from './InfoTooltip.vue'

const emit = defineEmits<{
  create: []
  open: [id: string, stateKey?: string]
  duplicate: [tpl: NotificationTemplate]
}>()

const store = useNotificationsStore()

const STATUS_TABS: Array<{ key: TemplateStatus; label: string; dot: string }> = [
  { key: 'active', label: 'Активна', dot: 'bg-emerald-500' },
  { key: 'draft', label: 'Черновик', dot: 'bg-amber-500' },
  { key: 'disabled', label: 'Отключена', dot: 'bg-slate-400' },
  { key: 'deleted', label: 'Удалена', dot: 'bg-rose-500' },
]

const STATUS_BADGE: Record<TemplateStatus, { label: string; cls: string }> = {
  active: { label: 'Активна', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  draft: { label: 'Черновик', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  disabled: { label: 'Отключена', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
  deleted: { label: 'Удалена', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
}

const STATE_BADGE_CLS: Record<StateColorKey, string> = {
  emerald: 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100',
  amber: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100',
  rose: 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100',
  blue: 'bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100',
  indigo: 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100',
  slate: 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200',
}

// Фиксированная высота строки для O(1)-расчёта видимого окна виртуализации без внешних библиотек.
const ROW_HEIGHT = 76
const OVERSCAN = 8
const scrollContainer = ref<HTMLElement | null>(null)
const scrollTop = ref(0)
const viewportHeight = ref(640)
const copiedId = ref<string | null>(null)
let ro: ResizeObserver | null = null
let copyTimer: ReturnType<typeof setTimeout> | null = null

function onScroll(e: Event): void {
  const el = e.target as HTMLElement | null
  if (el) scrollTop.value = el.scrollTop
}

onMounted(() => {
  if (scrollContainer.value) {
    viewportHeight.value = scrollContainer.value.clientHeight || 640
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver((entries) => {
        const h = entries[0]?.contentRect.height
        if (h && h > 0) viewportHeight.value = h
      })
      ro.observe(scrollContainer.value)
    }
  }
})

onBeforeUnmount(() => {
  ro?.disconnect()
  if (copyTimer) clearTimeout(copyTimer)
})

watch(
  [
    () => store.activeServiceId.value,
    () => store.activeCategoryId.value,
    () => store.statusFilter.value,
    () => store.debouncedSearch.value,
  ],
  () => {
    scrollTop.value = 0
    if (scrollContainer.value) scrollContainer.value.scrollTop = 0
  },
)

interface EnrichedRow {
  tpl: NotificationTemplate
  idx: TemplateIndexEntry
  catName: string
  groups: ConsistencyGroup[]
}

const virtualWindow = computed(() => {
  const all = store.filteredTemplates.value
  const total = all.length
  const startIdx = Math.max(0, Math.floor(scrollTop.value / ROW_HEIGHT) - OVERSCAN)
  const count = Math.ceil(viewportHeight.value / ROW_HEIGHT) + OVERSCAN * 2
  const endIdx = Math.min(total, startIdx + count)

  const rows: EnrichedRow[] = all.slice(startIdx, endIdx).map((tpl) => ({
    tpl,
    idx: store.getTemplateIndex(tpl.id),
    catName: store.categoryMap.value.get(tpl.categoryId)?.name ?? 'Раздел',
    groups: store.getGroupsForTemplate(tpl.id),
  }))

  return {
    rows,
    topPad: startIdx * ROW_HEIGHT,
    bottomPad: Math.max(0, (total - endIdx) * ROW_HEIGHT),
    total,
  }
})

const mobileRows = computed<EnrichedRow[]>(() =>
  store.filteredTemplates.value.map((tpl) => ({
    tpl,
    idx: store.getTemplateIndex(tpl.id),
    catName: store.categoryMap.value.get(tpl.categoryId)?.name ?? 'Раздел',
    groups: store.getGroupsForTemplate(tpl.id),
  })),
)

const headerTitle = computed(() =>
  store.activeCategory.value ? store.activeCategory.value.name : 'Все уведомления',
)

async function copyKey(tpl: NotificationTemplate): Promise<void> {
  await store.copyToClipboard(tpl.eventKey, 'event_key ' + tpl.eventKey)
  copiedId.value = tpl.id
  if (copyTimer) clearTimeout(copyTimer)
  copyTimer = setTimeout(() => {
    if (copiedId.value === tpl.id) copiedId.value = null
  }, 1400)
}

function jumpToGroup(groupId: string): void {
  store.activeGroupId.value = groupId
  store.sidebarMode.value = 'groups'
}
</script>

<template>
  <section class="flex-1 flex flex-col min-w-0 bg-slate-50/70 overflow-hidden">
    <!-- Верхняя шапка раздела + кнопка создания -->
    <div class="px-4 sm:px-6 pt-4 pb-3.5 bg-white border-b border-slate-200 space-y-3 shrink-0">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <span
              class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border"
              :style="{
                backgroundColor: store.activeService.value.color + '14',
                color: store.activeService.value.color,
                borderColor: store.activeService.value.color + '40',
              }"
            >
              <span class="w-1.5 h-1.5 rounded-full" :style="{ backgroundColor: store.activeService.value.color }" />
              <span>{{ store.activeService.value.name }}</span>
            </span>
            <h1 class="text-lg sm:text-xl font-bold text-slate-900 truncate">{{ headerTitle }}</h1>
            <code
              v-if="store.activeCategory.value"
              class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-mono text-xs"
            >
              {{ store.activeCategory.value.prefix }}*
            </code>
          </div>
          <p class="text-xs text-slate-500 mt-0.5">
            Управляйте шаблонами уведомлений, состояниями state и локализациями
          </p>
        </div>

        <button
          type="button"
          class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold shadow-2xs transition cursor-pointer shrink-0"
          @click="emit('create')"
        >
          + Создать уведомление
        </button>
      </div>

      <!-- Однорядная панель фильтров: 4 статуса слева + живой поиск справа -->
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <div class="inline-flex flex-wrap items-center bg-slate-100 p-1 rounded-xl gap-0.5">
          <button
            v-for="tab in STATUS_TABS"
            :key="tab.key"
            type="button"
            class="px-2.5 py-1.5 rounded-lg text-xs font-semibold transition inline-flex items-center gap-1.5 cursor-pointer"
            :class="
              store.statusFilter.value === tab.key
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            "
            @click="store.statusFilter.value = tab.key"
          >
            <span class="w-1.5 h-1.5 rounded-full" :class="tab.dot" />
            <span>{{ tab.label }}</span>
            <span
              class="px-1.5 py-0.2 rounded-md text-[10.5px] font-bold"
              :class="
                store.statusFilter.value === tab.key
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-200/80 text-slate-600'
              "
            >
              {{ store.statusCounts.value[tab.key] }}
            </span>
          </button>
        </div>

        <div class="relative flex-1 min-w-[220px] max-w-md ml-auto">
          <input
            v-model="store.searchQuery.value"
            type="search"
            placeholder="Поиск по названию, event_key, тексту или {переменной}..."
            class="w-full pl-3.5 pr-8 py-1.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-emerald-500 text-xs"
          />
          <button
            v-if="store.searchQuery.value"
            type="button"
            class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 text-xs cursor-pointer"
            @click="store.searchQuery.value = ''"
          >
            ✕
          </button>
        </div>
      </div>
    </div>

    <!-- ДЕСКТОПНАЯ ВИРТУАЛЬНАЯ ТАБЛИЦА (>= md) -->
    <div
      ref="scrollContainer"
      class="hidden md:block flex-1 overflow-y-auto px-6 py-4"
      @scroll.passive="onScroll"
    >
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <table class="w-full text-left border-collapse table-fixed">
          <thead>
            <tr class="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <th class="py-2.5 pl-4 pr-3 w-[28%]">Уведомление</th>
              <th class="py-2.5 px-3 w-[19%]">Ключ (event_key)</th>
              <th class="py-2.5 px-3 w-[26%]">Состояния (state)</th>
              <th class="py-2.5 px-3 w-[11%]">Языки</th>
              <th class="py-2.5 px-3 w-[9%]">Статус</th>
              <th class="py-2.5 pl-2 pr-4 w-[7%] text-right">Действия</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 text-xs">
            <tr v-if="virtualWindow.total === 0">
              <td colspan="6" class="py-12 text-center text-slate-500 space-y-2">
                <div class="text-sm font-bold text-slate-700">Ничего не найдено</div>
                <div class="text-xs text-slate-400">Попробуйте изменить вкладку статуса или очистить поисковый запрос</div>
                <button
                  v-if="store.searchQuery.value"
                  type="button"
                  class="mt-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
                  @click="store.searchQuery.value = ''"
                >
                  Сбросить поиск
                </button>
              </td>
            </tr>

            <tr v-if="virtualWindow.topPad > 0" aria-hidden="true">
              <td colspan="6" :style="{ height: virtualWindow.topPad + 'px', padding: 0, border: 0 }" />
            </tr>

            <tr
              v-for="row in virtualWindow.rows"
              :key="row.tpl.id"
              class="group hover:bg-emerald-50/30 transition cursor-pointer"
              :class="store.highlightedTemplateId.value === row.tpl.id ? 'bg-amber-50/70' : ''"
              :style="{ height: ROW_HEIGHT + 'px' }"
              @click="emit('open', row.tpl.id)"
            >
              <!-- 1. Название + раздел + группы сверки -->
              <td class="py-2.5 pl-4 pr-3 align-middle">
                <div class="font-bold text-slate-900 truncate group-hover:text-emerald-800 transition">
                  {{ row.tpl.name }}
                </div>
                <div class="flex items-center gap-1.5 mt-1 flex-wrap">
                  <span v-if="!store.activeCategory.value" class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[10.5px] font-medium">
                    {{ row.catName }}
                  </span>
                  <span class="text-[10.5px] text-slate-400 font-mono">v{{ row.tpl.version }}</span>
                  <button
                    v-for="grp in row.groups"
                    :key="grp.id"
                    type="button"
                    class="px-1.5 py-0.5 rounded text-[10px] font-bold border cursor-pointer hover:opacity-80"
                    :style="{ backgroundColor: grp.color + '15', color: grp.color, borderColor: grp.color + '40' }"
                    @click.stop="jumpToGroup(grp.id)"
                  >
                    🧩 {{ grp.name }}
                  </button>
                </div>
              </td>

              <!-- 2. Ключ event_key с копированием -->
              <td class="py-2.5 px-3 align-middle">
                <button
                  type="button"
                  class="max-w-full inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border font-mono text-[11px] font-semibold transition cursor-pointer"
                  :class="
                    copiedId === row.tpl.id
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-emerald-50/60 text-emerald-900 border-emerald-200/80 hover:bg-emerald-100/70'
                  "
                  @click.stop="copyKey(row.tpl)"
                >
                  <span class="truncate">{{ row.tpl.eventKey }}</span>
                  <span class="text-[10px] opacity-70 shrink-0">{{ copiedId === row.tpl.id ? '✓' : '❐' }}</span>
                </button>
              </td>

              <!-- 3. Фазы state (клик сразу открывает нужную фазу в студии) -->
              <td class="py-2.5 px-3 align-middle">
                <div class="flex flex-wrap gap-1">
                  <button
                    v-for="st in row.tpl.states"
                    :key="st.state"
                    type="button"
                    class="px-2 py-0.5 rounded-md border text-[10.5px] font-semibold transition cursor-pointer"
                    :class="[
                      STATE_BADGE_CLS[resolveStateColor(st.state, st.color)],
                      !st.enabled ? 'opacity-45 line-through' : '',
                    ]"
                    @click.stop="emit('open', row.tpl.id, st.state)"
                  >
                    {{ st.label }}
                  </button>
                </div>
              </td>

              <!-- 4. Локали -->
              <td class="py-2.5 px-3 align-middle" @click.stop>
                <div class="inline-flex items-center gap-1 flex-wrap">
                  <span
                    class="px-1.5 py-0.5 rounded text-[10px] font-bold border"
                    :class="row.idx.hasRu ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-50 text-slate-300 border-slate-200'"
                  >
                    RU
                  </span>
                  <span
                    class="px-1.5 py-0.5 rounded text-[10px] font-bold border"
                    :class="row.idx.hasEng ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-50 text-slate-300 border-slate-200'"
                  >
                    ENG
                  </span>
                  <InfoTooltip
                    v-if="row.idx.extraLocalesCount > 0"
                    :pill="'+' + row.idx.extraLocalesCount"
                    title="Дополнительные переводы"
                    :text="row.idx.extraLocalesTooltip"
                  />
                </div>
              </td>

              <!-- 5. Статус -->
              <td class="py-2.5 px-3 align-middle">
                <span class="px-2 py-0.5 rounded-full border text-[10.5px] font-bold whitespace-nowrap" :class="STATUS_BADGE[row.tpl.status].cls">
                  {{ STATUS_BADGE[row.tpl.status].label }}
                </span>
              </td>

              <!-- 6. Действия -->
              <td class="py-2.5 pl-2 pr-4 align-middle text-right" @click.stop>
                <div class="inline-flex items-center justify-end gap-1">
                  <button
                    type="button"
                    class="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 text-xs cursor-pointer"
                    @click="emit('duplicate', row.tpl)"
                  >
                    ❐
                  </button>
                  <button
                    type="button"
                    class="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-emerald-50 hover:border-emerald-300 text-slate-700 text-xs cursor-pointer"
                    @click="emit('open', row.tpl.id)"
                  >
                    ↗
                  </button>
                </div>
              </td>
            </tr>

            <tr v-if="virtualWindow.bottomPad > 0" aria-hidden="true">
              <td colspan="6" :style="{ height: virtualWindow.bottomPad + 'px', padding: 0, border: 0 }" />
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- МОБИЛЬНЫЕ КАРТОЧКИ (< md) -->
    <div class="md:hidden flex-1 overflow-y-auto p-3 space-y-2.5">
      <div v-if="mobileRows.length === 0" class="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
        В выбранном статусе уведомлений не найдено
      </div>
      <div
        v-for="row in mobileRows"
        :key="row.tpl.id"
        class="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-2xs space-y-2.5"
        @click="emit('open', row.tpl.id)"
      >
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="font-bold text-sm text-slate-900 truncate">{{ row.tpl.name }}</div>
            <div class="flex items-center gap-1.5 mt-0.5">
              <code class="font-mono text-[11px] text-emerald-800">{{ row.tpl.eventKey }}</code>
              <span class="text-[10px] text-slate-400 font-mono">v{{ row.tpl.version }}</span>
            </div>
          </div>
          <span class="px-2 py-0.5 rounded-full border text-[10px] font-bold shrink-0" :class="STATUS_BADGE[row.tpl.status].cls">
            {{ STATUS_BADGE[row.tpl.status].label }}
          </span>
        </div>

        <div class="flex flex-wrap gap-1">
          <button
            v-for="st in row.tpl.states"
            :key="st.state"
            type="button"
            class="px-2 py-0.5 rounded-md border text-[10.5px] font-semibold"
            :class="STATE_BADGE_CLS[resolveStateColor(st.state, st.color)]"
            @click.stop="emit('open', row.tpl.id, st.state)"
          >
            {{ st.label }}
          </button>
        </div>

        <div class="flex items-center justify-between pt-1 border-t border-slate-100 text-[11px]" @click.stop>
          <div class="flex items-center gap-1">
            <span class="px-1.5 py-0.5 rounded border text-[10px] font-bold" :class="row.idx.hasRu ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'text-slate-300 border-slate-200'">RU</span>
            <span class="px-1.5 py-0.5 rounded border text-[10px] font-bold" :class="row.idx.hasEng ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'text-slate-300 border-slate-200'">ENG</span>
            <span v-if="row.idx.extraLocalesCount > 0" class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-bold">+{{ row.idx.extraLocalesCount }}</span>
          </div>
          <button
            type="button"
            class="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-600 font-semibold"
            @click="emit('duplicate', row.tpl)"
          >
            ❐ Дубликат
          </button>
        </div>
      </div>
    </div>
  </section>
</template>
