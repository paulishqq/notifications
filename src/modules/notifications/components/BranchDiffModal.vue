<script setup lang="ts">
/**
 * @component BranchDiffModal
 * Окно сравнения одного event_key между всеми 3 ветками (DEV / DEMO / PROD) бок о бок.
 * Показывает матрицу статуса веток, сводку отличий по текущей фазе (тексты/кнопки/медиа/доставка),
 * подсвечивает новые {переменные} (контракт для бэкенда) и позволяет перенести версию в другие ветки в 1 клик.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useNotificationsStore } from '../composables/useNotificationsStore'
import { ENVIRONMENTS, PRODUCT_LOCALES } from '../constants'
import type { EnvironmentKey, LocaleCode, NotificationTemplate } from '../types'
import { extractTemplateVariables } from '../utils/payloadCompiler'
import { compileRichHtmlForPreview } from '../utils/richParser'

const props = defineProps<{
  eventKey: string
}>()

const emit = defineEmits<{
  close: []
  openInStudio: [env: EnvironmentKey, eventKey: string, stateKey?: string]
}>()

const store = useNotificationsStore()

const summary = computed(() => store.branchSummaryByEventKey.value.get(props.eventKey))

const defaultRight: EnvironmentKey =
  store.activeEnv.value !== 'prod'
    ? store.activeEnv.value
    : (summary.value?.pendingBranches[0] ?? 'dev')

const leftEnv = ref<EnvironmentKey>('prod')
const rightEnv = ref<EnvironmentKey>(defaultRight)
const locale = ref<LocaleCode>('RU')
const viewMode = ref<'code' | 'preview'>('code')
const syncTargets = ref<EnvironmentKey[]>([])

const leftTpl = computed<NotificationTemplate | undefined>(() => summary.value?.envs[leftEnv.value].tpl)
const rightTpl = computed<NotificationTemplate | undefined>(() => summary.value?.envs[rightEnv.value].tpl)

const title = computed(() => rightTpl.value?.name ?? leftTpl.value?.name ?? props.eventKey)

const allStates = computed<string[]>(() => {
  const set = new Set<string>()
  for (const s of leftTpl.value?.states ?? []) set.add(s.state)
  for (const s of rightTpl.value?.states ?? []) set.add(s.state)
  return Array.from(set)
})

const changedStates = computed<Set<string>>(() => {
  const res = new Set<string>()
  for (const key of allStates.value) {
    const lSt = leftTpl.value?.states.find((s) => s.state === key)
    const rSt = rightTpl.value?.states.find((s) => s.state === key)
    if (!lSt || !rSt || JSON.stringify(lSt) !== JSON.stringify(rSt)) {
      res.add(key)
    }
  }
  return res
})

const activeStateKey = ref<string>('')

watch(
  [allStates, changedStates],
  () => {
    if (!activeStateKey.value || !allStates.value.includes(activeStateKey.value)) {
      const firstDiff = allStates.value.find((k) => changedStates.value.has(k))
      activeStateKey.value = firstDiff ?? allStates.value[0] ?? ''
    }
  },
  { immediate: true },
)

const leftState = computed(() => leftTpl.value?.states.find((s) => s.state === activeStateKey.value))
const rightState = computed(() => rightTpl.value?.states.find((s) => s.state === activeStateKey.value))

const leftText = computed(() => leftState.value?.texts[locale.value] ?? '')
const rightText = computed(() => rightState.value?.texts[locale.value] ?? '')

const leftPreviewHtml = computed(() =>
  viewMode.value === 'preview' && leftState.value
    ? compileRichHtmlForPreview(leftText.value, store.sandboxVars.value, store.loopVars.value)
    : '',
)
const rightPreviewHtml = computed(() =>
  viewMode.value === 'preview' && rightState.value
    ? compileRichHtmlForPreview(rightText.value, store.sandboxVars.value, store.loopVars.value)
    : '',
)

const stateDiffHints = computed<string[]>(() => {
  const l = leftState.value
  const r = rightState.value
  if (!l && !r) return []
  if (!l) return ['фаза добавлена в ' + rightEnv.value.toUpperCase()]
  if (!r) return ['фаза отсутствует в ' + rightEnv.value.toUpperCase()]
  const hints: string[] = []
  const diffLocales = PRODUCT_LOCALES
    .filter((loc) => (l.texts[loc.code] ?? '') !== (r.texts[loc.code] ?? ''))
    .map((loc) => loc.code)
  if (diffLocales.length > 0) hints.push('тексты (' + diffLocales.join(', ') + ')')
  if (JSON.stringify(l.keyboard) !== JSON.stringify(r.keyboard)) hints.push('кнопки')
  if (JSON.stringify(l.media) !== JSON.stringify(r.media) || JSON.stringify(l.linkPreview) !== JSON.stringify(r.linkPreview)) hints.push('медиа/ссылки')
  if (JSON.stringify(l.delivery) !== JSON.stringify(r.delivery)) hints.push('доставка')
  if (l.iconSlot !== r.iconSlot || l.label !== r.label || l.labelEn !== r.labelEn || l.enabled !== r.enabled) hints.push('реквизиты фазы')
  return hints
})

const addedVarsInRight = computed<string[]>(() => {
  if (!rightTpl.value) return []
  const leftVars = new Set(leftTpl.value ? extractTemplateVariables(leftTpl.value, store.loopVars.value) : [])
  return extractTemplateVariables(rightTpl.value, store.loopVars.value).filter((v) => !leftVars.has(v))
})

function selectBranchCard(env: EnvironmentKey): void {
  if (env === leftEnv.value) return
  rightEnv.value = env
}

function swapSides(): void {
  const prev = leftEnv.value
  leftEnv.value = rightEnv.value
  rightEnv.value = prev
}

function toggleSyncTarget(env: EnvironmentKey): void {
  if (env === rightEnv.value) return
  const idx = syncTargets.value.indexOf(env)
  if (idx === -1) syncTargets.value.push(env)
  else syncTargets.value.splice(idx, 1)
}

watch(leftEnv, (next, prev) => {
  if (next === rightEnv.value && prev) rightEnv.value = prev
})

watch(rightEnv, (nextRight, prev) => {
  if (nextRight === leftEnv.value && prev) leftEnv.value = prev
  syncTargets.value = syncTargets.value.filter((env) => env !== nextRight)
})

async function applySync(): Promise<void> {
  if (!rightTpl.value || syncTargets.value.length === 0) return
  try {
    await store.copyEventAcrossEnvs(rightEnv.value, props.eventKey, syncTargets.value)
    syncTargets.value = []
  } catch {
    // Ошибка уже показана в тосте стора; сохраняем выбранные ветки для повторной попытки
  }
}

function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape') emit('close')
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <div class="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5" @click.self="emit('close')">
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-6xl w-full h-[90vh] flex flex-col overflow-hidden">
        <!-- Шапка -->
        <header class="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <h2 class="text-base font-bold text-slate-900 truncate">🔀 Сравнение веток: {{ title }}</h2>
              <code class="px-2 py-0.5 rounded-lg bg-slate-100 text-emerald-800 font-mono text-xs font-semibold">{{ eventKey }}</code>
            </div>
            <p class="text-xs text-slate-500 mt-0.5">
              Сравнивайте изменения между ветками DEV, DEMO и PROD бок о бок и переносите выбранную версию в 1 клик
            </p>
          </div>
          <button type="button" class="w-8 h-8 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer shrink-0" @click="emit('close')">✕</button>
        </header>

        <!-- Карта состояния во всех 5 ветках -->
        <div v-if="summary" class="px-5 py-3 bg-slate-50 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-2.5 shrink-0 text-xs">
          <button
            v-for="env in ENVIRONMENTS"
            :key="env.key"
            type="button"
            class="p-2.5 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between gap-1"
            :class="
              rightEnv === env.key
                ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                : leftEnv === env.key
                  ? 'bg-emerald-50 border-emerald-400 text-slate-900'
                  : 'bg-white border-slate-200 hover:border-slate-300 text-slate-800'
            "
            @click="selectBranchCard(env.key)"
          >
            <div class="flex items-center justify-between gap-1">
              <span class="inline-flex items-center gap-1.5 font-bold">
                <span class="w-2 h-2 rounded-full" :class="env.dotClass" />
                <span>{{ env.short }}</span>
              </span>
              <span v-if="summary.envs[env.key].exists" class="font-mono text-[10.5px] opacity-75">
                v{{ summary.envs[env.key].tpl!.version }}
              </span>
            </div>
            <div class="text-[11px] font-semibold">
              <span v-if="!summary.envs[env.key].exists" class="opacity-55">— Нет в ветке</span>
              <span v-else-if="env.key === 'prod'" :class="rightEnv === env.key ? 'text-emerald-300' : 'text-emerald-700'">● Боевая версия</span>
              <span v-else-if="summary.envs[env.key].isNewComparedToProd" :class="rightEnv === env.key ? 'text-sky-300' : 'text-sky-700'">✨ Новый (нет в PROD)</span>
              <span v-else-if="summary.envs[env.key].differsFromProd" :class="rightEnv === env.key ? 'text-amber-300' : 'text-amber-700'">⇄ Есть изменения</span>
              <span v-else :class="rightEnv === env.key ? 'text-emerald-300' : 'text-emerald-700'">✓ Как в PROD</span>
            </div>
          </button>
        </div>

        <!-- Панель выбора сравниваемой пары, state и языка -->
        <div class="px-5 py-2.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5 shrink-0 text-xs">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="font-semibold text-slate-500">Сравнить:</span>
            <select v-model="leftEnv" class="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 font-bold">
              <option v-for="e in ENVIRONMENTS" :key="e.key" :value="e.key">{{ e.short }}</option>
            </select>
            <button type="button" class="px-2 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 font-bold cursor-pointer" @click="swapSides">⇄</button>
            <select v-model="rightEnv" class="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-900 text-white font-bold">
              <option v-for="e in ENVIRONMENTS" :key="e.key" :value="e.key">{{ e.short }}</option>
            </select>

            <span class="text-slate-300 mx-1">|</span>
            <span class="font-semibold text-slate-500">state:</span>
            <button
              v-for="stKey in allStates"
              :key="stKey"
              type="button"
              class="px-2.5 py-1 rounded-lg font-mono font-semibold border cursor-pointer inline-flex items-center gap-1"
              :class="activeStateKey === stKey ? 'bg-emerald-600 text-white border-emerald-700' : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'"
              @click="activeStateKey = stKey"
            >
              <span>{{ stKey }}</span>
              <span v-if="changedStates.has(stKey)" class="w-1.5 h-1.5 rounded-full" :class="activeStateKey === stKey ? 'bg-amber-300' : 'bg-amber-500'" />
            </button>
          </div>

          <div class="flex items-center gap-2">
            <select v-model="locale" class="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 font-bold">
              <option v-for="l in PRODUCT_LOCALES" :key="l.code" :value="l.code">{{ l.code }}</option>
            </select>
            <div class="inline-flex bg-slate-100 p-0.5 rounded-xl border border-slate-200">
              <button
                type="button"
                class="px-2.5 py-1 rounded-lg font-semibold cursor-pointer"
                :class="viewMode === 'code' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'"
                @click="viewMode = 'code'"
              >
                Текст / Код
              </button>
              <button
                type="button"
                class="px-2.5 py-1 rounded-lg font-semibold cursor-pointer"
                :class="viewMode === 'preview' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'"
                @click="viewMode = 'preview'"
              >
                📱 Превью ТГ
              </button>
            </div>
          </div>
        </div>

        <!-- Сравнение бок о бок -->
        <div class="flex-1 overflow-y-auto p-5 space-y-3 bg-slate-50/60">
          <div
            v-if="stateDiffHints.length > 0"
            class="px-3.5 py-2 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900"
          >
            🔍 <b>Отличия в state={{ activeStateKey }}:</b> {{ stateDiffHints.join(' • ') }}
          </div>
          <div v-else-if="leftState && rightState" class="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold">
            ✓ Состояние state={{ activeStateKey }} полностью идентично в {{ leftEnv.toUpperCase() }} и {{ rightEnv.toUpperCase() }}
          </div>

          <div v-if="addedVarsInRight.length > 0" class="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            ⚠️ <b>Новые переменные в {{ rightEnv.toUpperCase() }}</b> (отсутствуют в {{ leftEnv.toUpperCase() }}):
            <code class="font-mono font-bold">{{ addedVarsInRight.map((v) => '{' + v + '}').join(', ') }}</code>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <!-- Левая ветка -->
            <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col">
              <div class="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 text-xs">
                <div class="flex items-center gap-2">
                  <span class="font-bold text-slate-900 uppercase">{{ leftEnv }}</span>
                  <span v-if="leftTpl" class="text-slate-500">v{{ leftTpl.version }} • {{ leftTpl.updatedAt }}</span>
                </div>
                <button
                  v-if="leftTpl"
                  type="button"
                  class="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 font-semibold text-slate-700 cursor-pointer"
                  @click="emit('openInStudio', leftEnv, eventKey, activeStateKey)"
                >
                  Открыть в студии ↗
                </button>
              </div>
              <div class="p-4 flex-1 text-xs">
                <div v-if="!leftTpl" class="py-10 text-center text-slate-400 italic">Шаблон отсутствует в ветке {{ leftEnv.toUpperCase() }}</div>
                <div v-else-if="!leftState" class="py-10 text-center text-slate-400 italic">Состояние state={{ activeStateKey }} отсутствует в {{ leftEnv.toUpperCase() }}</div>
                <template v-else>
                  <div class="flex flex-wrap gap-1.5 mb-3 text-[11px] text-slate-600">
                    <span class="px-2 py-0.5 rounded bg-slate-100 font-mono">mode={{ leftState.delivery.deliveryMode }}</span>
                    <span class="px-2 py-0.5 rounded bg-slate-100">Кнопок: {{ leftState.keyboard.flat().length }}</span>
                    <span class="px-2 py-0.5 rounded bg-slate-100">Иконка: #{{ leftState.iconSlot }}</span>
                  </div>
                  <pre v-if="viewMode === 'code'" class="p-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-[11.5px] whitespace-pre-wrap leading-relaxed text-slate-800">{{ leftText || '(пустой перевод для ' + locale + ')' }}</pre>
                  <div v-else class="tg-wall-dark tg-dark rounded-xl p-3 text-slate-100">
                    <div class="bg-slate-800/95 rounded-xl p-3 text-[12.5px] leading-relaxed" v-html="leftPreviewHtml" />
                  </div>
                </template>
              </div>
            </div>

            <!-- Правая ветка -->
            <div class="bg-white rounded-2xl border border-emerald-300 overflow-hidden flex flex-col">
              <div class="px-4 py-2.5 bg-emerald-50/70 border-b border-emerald-200 flex items-center justify-between gap-2 text-xs">
                <div class="flex items-center gap-2">
                  <span class="font-bold text-emerald-950 uppercase">{{ rightEnv }}</span>
                  <span v-if="rightTpl" class="text-emerald-800/80">v{{ rightTpl.version }} • {{ rightTpl.updatedAt }}</span>
                </div>
                <button
                  v-if="rightTpl"
                  type="button"
                  class="px-2.5 py-1 rounded-lg bg-white border border-emerald-200 hover:bg-emerald-100 font-semibold text-emerald-800 cursor-pointer"
                  @click="emit('openInStudio', rightEnv, eventKey, activeStateKey)"
                >
                  Открыть в студии ↗
                </button>
              </div>
              <div class="p-4 flex-1 text-xs">
                <div v-if="!rightTpl" class="py-10 text-center text-slate-400 italic">Шаблон отсутствует в ветке {{ rightEnv.toUpperCase() }}</div>
                <div v-else-if="!rightState" class="py-10 text-center text-slate-400 italic">Состояние state={{ activeStateKey }} отсутствует в {{ rightEnv.toUpperCase() }}</div>
                <template v-else>
                  <div class="flex flex-wrap gap-1.5 mb-3 text-[11px] text-slate-600">
                    <span class="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 font-mono">mode={{ rightState.delivery.deliveryMode }}</span>
                    <span class="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800">Кнопок: {{ rightState.keyboard.flat().length }}</span>
                    <span class="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800">Иконка: #{{ rightState.iconSlot }}</span>
                  </div>
                  <pre v-if="viewMode === 'code'" class="p-3 rounded-xl bg-emerald-50/40 border border-emerald-200 font-mono text-[11.5px] whitespace-pre-wrap leading-relaxed text-slate-900">{{ rightText || '(пустой перевод для ' + locale + ')' }}</pre>
                  <div v-else class="tg-wall-dark tg-dark rounded-xl p-3 text-slate-100">
                    <div class="bg-slate-800/95 rounded-xl p-3 text-[12.5px] leading-relaxed" v-html="rightPreviewHtml" />
                  </div>
                </template>
              </div>
            </div>
          </div>
        </div>

        <!-- Нижняя панель быстрой синхронизации выбранной ветки в другие -->
        <footer v-if="rightTpl" class="px-5 py-3 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0 text-xs">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="font-semibold text-slate-600">Применить версию из <strong class="uppercase text-slate-900">{{ rightEnv }}</strong> в ветки:</span>
            <button
              v-for="env in ENVIRONMENTS.filter((e) => e.key !== rightEnv)"
              :key="env.key"
              type="button"
              class="px-2.5 py-1 rounded-lg border font-bold cursor-pointer inline-flex items-center gap-1.5 transition"
              :class="syncTargets.includes(env.key) ? 'bg-emerald-600 text-white border-emerald-700' : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'"
              @click="toggleSyncTarget(env.key)"
            >
              <span>{{ syncTargets.includes(env.key) ? '✓' : '+' }} {{ env.short }}</span>
            </button>
          </div>
          <button
            type="button"
            :disabled="syncTargets.length === 0 || store.isSaving.value"
            class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white font-semibold cursor-pointer"
            @click="applySync"
          >
            Перенести в выбранные ветки ({{ syncTargets.length }})
          </button>
        </footer>
      </div>
    </div>
  </Teleport>
</template>
