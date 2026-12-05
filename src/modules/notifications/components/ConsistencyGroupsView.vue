<script setup lang="ts">
/**
 * @component ConsistencyGroupsView
 * Раздел «🧩 Сверка» (входит в P1 • MVP): сквозной контроль единого стиля однотипных уведомлений
 * из разных микросервисов и разделов в сравнении с выбранным «⭐ Эталоном» по ветке, фазе state и языку.
 * Оптимизации: HTML-превью компилируется лениво только в режиме «Превью», пикер фильтруется только пока открыт.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useNotificationsStore, clonePlain } from '../composables/useNotificationsStore'
import { ENVIRONMENTS, PRODUCT_LOCALES } from '../constants'
import type { LocaleCode, NotificationTemplate } from '../types'
import { compareTemplateWithBenchmark } from '../utils/payloadCompiler'
import { compileRichHtmlForPreview } from '../utils/richParser'
import { autoFixRichText } from '../utils/uxLinter'

const emit = defineEmits<{
  openTemplate: [id: string, stateKey?: string]
}>()

const store = useNotificationsStore()
const activeStateKey = ref<string>('success')
const compareLocale = ref<LocaleCode>('RU')
const viewMode = ref<'preview' | 'quick_edit'>('preview')
const isPickerOpen = ref(false)
const pickerSearch = ref('')

const group = computed(() => store.activeGroup.value)

const groupTemplates = computed<NotificationTemplate[]>(() => {
  if (!group.value) return []
  const ids = new Set(group.value.templateIds)
  return store.templates.value.filter((t) => ids.has(t.id))
})

const benchmarkTpl = computed<NotificationTemplate | null>(() => {
  if (!group.value || groupTemplates.value.length === 0) return null
  return (
    groupTemplates.value.find((t) => t.id === group.value!.benchmarkTemplateId) ??
    groupTemplates.value[0] ??
    null
  )
})

const availableStates = computed<string[]>(() => {
  const set = new Set<string>()
  for (const t of groupTemplates.value) {
    for (const s of t.states) set.add(s.state)
  }
  const arr = Array.from(set)
  return arr.length > 0 ? arr : ['new', 'success']
})

watch(
  availableStates,
  (list) => {
    if (!list.includes(activeStateKey.value)) {
      activeStateKey.value = list.includes('success') ? 'success' : (list[0] ?? 'new')
    }
  },
  { immediate: true },
)

const cards = computed(() => {
  if (!benchmarkTpl.value) return []
  return groupTemplates.value.map((tpl) => {
    const report = compareTemplateWithBenchmark({
      candidate: tpl,
      benchmark: benchmarkTpl.value!,
      stateKey: activeStateKey.value,
      locale: compareLocale.value,
    })
    const stObj = tpl.states.find((s) => s.state === activeStateKey.value)
    const rawText = stObj?.texts[compareLocale.value] ?? ''
    const renderedHtml = viewMode.value === 'preview' && stObj
      ? compileRichHtmlForPreview(
          rawText || stObj.texts[tpl.fallbackLocale] || '',
          store.sandboxVars.value,
          store.loopVars.value,
        )
      : ''
    const svc = store.serviceMap.value.get(tpl.serviceId)
    const cat = store.categoryMap.value.get(tpl.categoryId)

    return {
      tpl,
      stObj,
      rawText,
      renderedHtml,
      report,
      isBenchmark: tpl.id === benchmarkTpl.value!.id,
      serviceName: svc?.name ?? tpl.serviceId,
      serviceColor: svc?.color ?? '#10b981',
      categoryName: cat?.name ?? tpl.categoryId,
    }
  })
})

const discrepancyCount = computed(
  () => cards.value.filter((c) => !c.isBenchmark && c.report.issues.length > 0).length,
)

function makeBenchmark(tplId: string): void {
  if (group.value) store.setGroupBenchmark(group.value.id, tplId)
}

function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape' && isPickerOpen.value) isPickerOpen.value = false
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

async function updateQuickText(tpl: NotificationTemplate, nextVal: string): Promise<void> {
  const existing = tpl.states.find((s) => s.state === activeStateKey.value)
  if (!existing || (existing.texts[compareLocale.value] ?? '') === nextVal) return
  const copy = clonePlain(tpl)
  const st = copy.states.find((s) => s.state === activeStateKey.value)
  if (!st) return
  st.texts[compareLocale.value] = nextVal
  try {
    await store.saveTemplate(copy)
  } catch {
    // Ошибка уже показана в тосте стора
  }
}

async function autoFixCard(tpl: NotificationTemplate): Promise<void> {
  const st = tpl.states.find((s) => s.state === activeStateKey.value)
  if (!st) return
  const cur = st.texts[compareLocale.value] ?? ''
  await updateQuickText(tpl, autoFixRichText(cur))
}

async function cloneStateFromBenchmark(tpl: NotificationTemplate): Promise<void> {
  if (!benchmarkTpl.value) return
  const benchState = benchmarkTpl.value.states.find((s) => s.state === activeStateKey.value)
  if (!benchState) return
  const copy = clonePlain(tpl)
  copy.states.push(clonePlain(benchState))
  try {
    await store.saveTemplate(copy)
  } catch {
    // Ошибка уже показана в тосте стора
  }
}

const pickerCandidates = computed(() => {
  if (!isPickerOpen.value) return []
  const q = pickerSearch.value.trim().toLowerCase()
  return store.templates.value.filter(
    (t) => !q || t.name.toLowerCase().includes(q) || t.eventKey.toLowerCase().includes(q),
  )
})
</script>

<template>
  <section v-if="group" class="flex-1 flex flex-col min-w-0 bg-slate-50/60 overflow-hidden">
    <!-- Шапка группы сверки -->
    <div class="px-4 sm:px-7 pt-4 pb-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
      <div>
        <div class="flex items-center gap-2.5 flex-wrap">
          <span class="w-3 h-3 rounded-full" :style="{ backgroundColor: group.color }" />
          <h1 class="text-lg sm:text-xl font-bold text-slate-900">{{ group.name }}</h1>
          <span class="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-white border border-slate-200 text-slate-600">
            В группе: {{ cards.length }}
          </span>
          <span
            class="px-2.5 py-0.5 rounded-full text-xs font-semibold border"
            :class="discrepancyCount === 0 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-800 border-amber-200'"
          >
            {{ discrepancyCount === 0 ? '✓ Все уведомления единообразны' : '⚠️ С расхождениями: ' + discrepancyCount }}
          </span>
        </div>
        <p class="text-xs text-slate-500 mt-0.5">{{ group.description }}</p>
      </div>

      <div class="flex items-center gap-2 flex-wrap">
        <div class="inline-flex items-center bg-white p-1 rounded-xl border border-slate-200 gap-0.5">
          <button
            v-for="env in ENVIRONMENTS"
            :key="env.key"
            type="button"
            class="px-2.5 py-1 rounded-lg text-xs font-bold transition inline-flex items-center gap-1.5 cursor-pointer"
            :class="store.activeEnv.value === env.key ? 'bg-slate-900 text-white' : 'text-slate-500 hover:text-slate-800'"
            @click="store.activeEnv.value = env.key"
          >
            <span class="w-1.5 h-1.5 rounded-full" :class="env.dotClass" />
            <span>{{ env.short }}</span>
          </button>
        </div>
        <button
          type="button"
          class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
          @click="isPickerOpen = true"
        >
          + Добавить уведомления
        </button>
      </div>
    </div>

    <!-- Панель выбора state, языка и режима отображения -->
    <div class="px-4 sm:px-7 pb-3 shrink-0">
      <div class="bg-white rounded-2xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div class="flex items-center gap-1.5 flex-wrap">
          <span class="font-semibold text-slate-500 mr-1">Сверять state:</span>
          <button
            v-for="stKey in availableStates"
            :key="stKey"
            type="button"
            class="px-2.5 py-1 rounded-lg font-mono font-semibold border transition cursor-pointer"
            :class="activeStateKey === stKey ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'"
            @click="activeStateKey = stKey"
          >
            {{ stKey }}
          </button>
        </div>

        <div class="flex items-center gap-2.5 flex-wrap">
          <label class="flex items-center gap-1.5 font-semibold text-slate-600">
            <span>Язык:</span>
            <select v-model="compareLocale" class="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 font-bold">
              <option v-for="l in PRODUCT_LOCALES" :key="l.code" :value="l.code">{{ l.code }} — {{ l.label }}</option>
            </select>
          </label>

          <div class="inline-flex bg-slate-100 p-0.5 rounded-xl border border-slate-200">
            <button
              type="button"
              class="px-2.5 py-1 rounded-lg font-semibold cursor-pointer"
              :class="viewMode === 'preview' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'"
              @click="viewMode = 'preview'"
            >
              📱 Вид в Telegram
            </button>
            <button
              type="button"
              class="px-2.5 py-1 rounded-lg font-semibold cursor-pointer"
              :class="viewMode === 'quick_edit' ? 'bg-white text-emerald-800 shadow-2xs' : 'text-slate-600'"
              @click="viewMode = 'quick_edit'"
            >
              ✏️ Быстрая правка
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Сетка карточек бок о бок -->
    <div class="px-4 sm:px-7 pb-5 flex-1 overflow-y-auto">
      <div
        v-if="cards.length === 0"
        class="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center space-y-3"
      >
        <div class="text-sm font-bold text-slate-700">В этой группе сверки пока нет нотификаций</div>
        <p class="text-xs text-slate-500">Добавьте однотипные уведомления из разных микросервисов и разделов, чтобы сравнить их с эталоном.</p>
        <button
          type="button"
          class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
          @click="isPickerOpen = true"
        >
          + Выбрать нотификации
        </button>
      </div>

      <div v-else class="grid grid-cols-1 xl:grid-cols-2 2xl:grid-cols-3 gap-4">
        <div
          v-for="card in cards"
          :key="card.tpl.id"
          class="bg-white rounded-2xl border shadow-2xs flex flex-col overflow-hidden"
          :class="card.isBenchmark ? 'border-emerald-400 ring-2 ring-emerald-500/20' : 'border-slate-200'"
        >
          <!-- Верх карточки -->
          <div class="p-3.5 border-b border-slate-100 flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="flex items-center gap-1.5 text-[11px] text-slate-500">
                <span class="w-2 h-2 rounded-full" :style="{ backgroundColor: card.serviceColor }" />
                <span>{{ card.serviceName }} • {{ card.categoryName }}</span>
                <span>•</span>
                <span>{{ card.report.localeCount }}/15 яз.</span>
              </div>
              <div class="text-sm font-bold text-slate-900 truncate mt-0.5">{{ card.tpl.name }}</div>
              <div class="font-mono text-[11px] text-emerald-700">{{ card.tpl.eventKey }} <span class="text-slate-400">[state={{ activeStateKey }}]</span></div>
            </div>

            <div class="flex items-center gap-1 shrink-0">
              <span v-if="card.isBenchmark" class="px-2 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                ⭐ Эталон
              </span>
              <button
                v-else
                type="button"
                class="px-2 py-1 rounded-lg border border-slate-200 hover:bg-emerald-50 text-[11px] font-semibold text-slate-600 cursor-pointer"
                @click="makeBenchmark(card.tpl.id)"
              >
                ☆ В эталон
              </button>
              <button
                type="button"
                class="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-800 cursor-pointer"
                @click="emit('openTemplate', card.tpl.id, activeStateKey)"
              >
                Студия ↗
              </button>
            </div>
          </div>

          <!-- Статус сверки с эталоном -->
          <div
            class="px-3.5 py-2 text-[11.5px] border-b"
            :class="card.report.issues.length === 0 ? 'bg-emerald-50/70 border-emerald-100 text-emerald-800' : 'bg-amber-50/80 border-amber-200 text-amber-900'"
          >
            <div v-if="card.report.issues.length === 0" class="font-semibold">
              ✓ Полностью соответствует эталону структуры и словарю V2.6
            </div>
            <ul v-else class="list-disc pl-4 space-y-0.5">
              <li v-for="(iss, idx) in card.report.issues" :key="idx">{{ iss }}</li>
            </ul>
          </div>

          <!-- Тело карточки: отсутствующий state / превью ТГ / быстрая правка -->
          <div class="p-3.5 flex-1 flex flex-col justify-between bg-slate-50/60">
            <div v-if="!card.report.hasState" class="py-8 text-center space-y-2.5">
              <div class="text-xs text-slate-500">В этом шаблоне ещё нет состояния <code class="font-mono font-bold">{{ activeStateKey }}</code></div>
              <button
                type="button"
                class="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                @click="cloneStateFromBenchmark(card.tpl)"
              >
                + Создать state «{{ activeStateKey }}» по эталону
              </button>
            </div>

            <div v-else-if="viewMode === 'preview'" class="tg-wall-dark tg-dark rounded-xl p-3 text-slate-100 shadow-inner">
              <div class="bg-slate-800/95 rounded-xl p-3 text-[12.5px] leading-relaxed" v-html="card.renderedHtml" />
            </div>

            <div v-else class="space-y-2 flex-1 flex flex-col">
              <textarea
                :value="card.rawText"
                rows="8"
                class="w-full flex-1 p-2.5 rounded-xl border border-slate-200 bg-white font-mono text-[11.5px] leading-relaxed focus:outline-none focus:border-emerald-500"
                @change="updateQuickText(card.tpl, ($event.target as HTMLTextAreaElement).value)"
              />
              <div class="flex items-center justify-between text-[11px]">
                <span class="text-slate-400">Изменения сохраняются при потере фокуса</span>
                <button
                  type="button"
                  class="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 font-semibold cursor-pointer"
                  @click="autoFixCard(card.tpl)"
                >
                  🪄 Авто-фикс V2.6
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Модалка добавления шаблонов в группу -->
    <Teleport to="body">
      <div v-if="isPickerOpen" class="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4" @click.self="isPickerOpen = false">
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-xl w-full p-5 flex flex-col max-h-[82vh]">
          <div class="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 class="text-sm font-bold text-slate-900">Состав группы «{{ group.name }}»</h3>
            <button type="button" class="text-slate-400 hover:text-slate-700 cursor-pointer" @click="isPickerOpen = false">✕</button>
          </div>
          <input v-model="pickerSearch" type="text" placeholder="Поиск нотификации по названию или event_key..." class="my-3 px-3 py-2 text-xs border border-slate-200 rounded-xl" />
          <div class="flex-1 overflow-y-auto divide-y divide-slate-100">
            <label
              v-for="t in pickerCandidates"
              :key="t.id"
              class="py-2.5 px-2 hover:bg-slate-50 flex items-center justify-between gap-3 cursor-pointer text-xs"
            >
              <div class="min-w-0">
                <div class="font-semibold text-slate-900 truncate">{{ t.name }}</div>
                <div class="font-mono text-[11px] text-slate-500">{{ t.eventKey }}</div>
              </div>
              <input
                type="checkbox"
                :checked="group.templateIds.includes(t.id)"
                class="accent-emerald-600 w-4 h-4 shrink-0"
                @change="store.toggleTemplateInGroup(group.id, t.id)"
              />
            </label>
          </div>
        </div>
      </div>
    </Teleport>
  </section>
</template>
