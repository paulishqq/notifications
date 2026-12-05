<script setup lang="ts">
/**
 * @component StudioModal
 * Полноэкранный Split-Screen конструктор уведомления в раскладке «Папка» (7 колонок редактор / 5 превью ТГ).
 *
 * Устройство экрана:
 * - Тёмная сворачиваемая шапка «Паспорт карточки» (сразу раскрыта для нового уведомления, свёрнута в 1 строку для существующего).
 * - Корешки фаз STATE (с иконкой карандаша -> отдельная модалка настроек фазы: RU/ENG названия, ключ, иконка, активность, удаление).
 * - Нижний футер действий: «Тестовая отправка», «Отмена» и «Сохранить» (обязательный выбор 1–3 целевых веток).
 * - Проп suspended отключает перехват Escape/Ctrl+S, когда поверх студии открыто окно сравнения веток BranchDiffModal.
 */
import { computed, onBeforeUnmount, onMounted, onWatcherCleanup, reactive, ref, watch } from 'vue'
import { notificationsApi } from '../api/notificationsApi'
import { clonePlain, useNotificationsStore } from '../composables/useNotificationsStore'
import { ENVIRONMENTS, CUSTOM_ICONS, resolveStateColor } from '../constants'
import type { EnvironmentKey, LocaleCode, NotificationTemplate, TemplateStateItem, TemplateVersion } from '../types'
import { getCustomIcon } from '../utils/richParser'
import InfoTooltip from './InfoTooltip.vue'
import StudioEditorPane from './StudioEditorPane.vue'
import TelegramPreview from './TelegramPreview.vue'

const draft = defineModel<NotificationTemplate>({ required: true })

const props = defineProps<{
  initialStateKey?: string
  suspended?: boolean
}>()

const emit = defineEmits<{
  close: []
  saved: [id: string]
  compareBranches: [eventKey: string]
}>()

const store = useNotificationsStore()
const activeLocale = ref<LocaleCode>('RU')
const initialIdx = props.initialStateKey
  ? draft.value.states.findIndex((s) => s.state === props.initialStateKey)
  : 0
const activeStateIdx = ref<number>(initialIdx >= 0 ? initialIdx : 0)
const mobilePane = ref<'editor' | 'preview'>('editor')

// Паспорт карточки открыт сразу для нового уведомления и свёрнут в 1 строку для существующего
const isCardExpanded = ref<boolean>(!draft.value.id)

const openPopover = ref<'' | 'groups' | 'history' | 'test'>('')
const isDiscardConfirmOpen = ref(false)
const isSaveModalOpen = ref(false)
const selectedSaveEnvs = ref<EnvironmentKey[]>([])
const quickGroupTitle = ref('')
const testRecipient = ref('@qa_tester (100200300)')
const isSendingTest = ref(false)

const STATE_PRESETS: Array<{ state: string; label: string; labelEn: string; iconSlot: number }> = [
  { state: 'new', label: 'Новое', labelEn: 'New', iconSlot: 18 },
  { state: 'pending', label: 'В ожидании', labelEn: 'Pending', iconSlot: 46 },
  { state: 'processing', label: 'В процессе', labelEn: 'Processing', iconSlot: 29 },
  { state: 'success', label: 'Успешно', labelEn: 'Success', iconSlot: 31 },
  { state: 'error', label: 'С ошибкой', labelEn: 'Error', iconSlot: 33 },
  { state: 'cancelled', label: 'Отменено', labelEn: 'Cancelled', iconSlot: 24 },
]

function guessEnLabel(stateKey: string): string {
  const preset = STATE_PRESETS.find((p) => p.state === stateKey)
  if (preset) return preset.labelEn
  return stateKey ? stateKey[0]!.toUpperCase() + stateKey.slice(1) : ''
}

const stateModal = reactive<{
  open: boolean
  mode: 'create' | 'edit'
  editIdx: number
  state: string
  label: string
  labelEn: string
  iconSlot: number
  enabled: boolean
  copyFromCurrent: boolean
  confirmDelete: boolean
}>({
  open: false,
  mode: 'edit',
  editIdx: 0,
  state: '',
  label: '',
  labelEn: '',
  iconSlot: 18,
  enabled: true,
  copyFromCurrent: true,
  confirmDelete: false,
})

const currentStateObj = computed<TemplateStateItem>(() => {
  return draft.value.states[activeStateIdx.value] ?? draft.value.states[0]!
})

const statusMeta = computed(() => {
  if (draft.value.status === 'active') return { label: 'Активна', dot: 'bg-emerald-400', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' }
  if (draft.value.status === 'draft') return { label: 'Черновик', dot: 'bg-amber-400', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' }
  if (draft.value.status === 'deleted') return { label: 'Удалена', dot: 'bg-rose-400', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30' }
  return { label: 'Отключена', dot: 'bg-slate-400', cls: 'bg-slate-500/20 text-slate-300 border-slate-500/30' }
})

const activeServiceName = computed(() => store.serviceMap.value.get(draft.value.serviceId)?.name ?? draft.value.serviceId)
const activeCategoryName = computed(() => store.categoryMap.value.get(draft.value.categoryId)?.name ?? draft.value.categoryId)

function serializeComparable(t: NotificationTemplate): string {
  return JSON.stringify({
    serviceId: t.serviceId,
    categoryId: t.categoryId,
    name: t.name,
    eventKey: t.eventKey,
    status: t.status,
    fallbackLocale: t.fallbackLocale,
    states: t.states,
    customVars: t.customVars,
  })
}

// Слепок исходного состояния для отслеживания несохранённых правок (isDirty) и подтверждения при закрытии.
const baselineSig = ref(serializeComparable(draft.value))
const isDirty = ref(false)

watch(
  () => draft.value.id,
  () => {
    baselineSig.value = serializeComparable(draft.value)
    isDirty.value = false
    isCardExpanded.value = !draft.value.id
  },
)

watch(
  draft,
  () => {
    const timer = setTimeout(() => {
      isDirty.value = serializeComparable(draft.value) !== baselineSig.value
    }, 250)
    onWatcherCleanup(() => clearTimeout(timer))
  },
  { deep: true },
)

function requestClose(): void {
  if (serializeComparable(draft.value) !== baselineSig.value) {
    openPopover.value = ''
    isSaveModalOpen.value = false
    stateModal.open = false
    isDiscardConfirmOpen.value = true
    return
  }
  emit('close')
}

function onKeydown(e: KeyboardEvent): void {
  if (props.suspended) return
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault()
    if (store.isSaving.value) return
    if (isSaveModalOpen.value) {
      if (selectedSaveEnvs.value.length > 0) void confirmSaveToBranches()
    } else {
      openSaveBranchModal()
    }
    return
  }
  if (e.key !== 'Escape') return
  if (stateModal.open) {
    stateModal.open = false
    return
  }
  if (isSaveModalOpen.value) {
    isSaveModalOpen.value = false
    return
  }
  if (isDiscardConfirmOpen.value) {
    isDiscardConfirmOpen.value = false
    return
  }
  if (openPopover.value) {
    openPopover.value = ''
    return
  }
  requestClose()
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

const saveEnvOptions = computed(() =>
  ENVIRONMENTS.map((env) => ({
    env,
    existing: store.getTemplateInEnv(env.key, draft.value.eventKey),
  })),
)

const serviceCategories = computed(() =>
  store.categories.value.filter((c) => c.serviceId === draft.value.serviceId),
)

const assignedGroups = computed(() =>
  draft.value.id ? store.getGroupsForTemplate(draft.value.id) : [],
)

function onServiceChange(): void {
  const first = serviceCategories.value[0]
  if (first) {
    draft.value.categoryId = first.id
    if (!draft.value.id) draft.value.eventKey = first.prefix + 'new_operation'
  }
}

function onCategoryChange(): void {
  if (draft.value.id) return
  const cat = store.categoryMap.value.get(draft.value.categoryId)
  if (cat) {
    const tail = draft.value.eventKey.split('.').pop() || 'new_operation'
    draft.value.eventKey = cat.prefix + tail
  }
}

function openEditStateModal(idx: number): void {
  const st = draft.value.states[idx]
  if (!st) return
  activeStateIdx.value = idx
  openPopover.value = ''
  stateModal.mode = 'edit'
  stateModal.editIdx = idx
  stateModal.state = st.state
  stateModal.label = st.label
  stateModal.labelEn = st.labelEn ?? guessEnLabel(st.state)
  stateModal.iconSlot = st.iconSlot
  stateModal.enabled = st.enabled
  stateModal.confirmDelete = false
  stateModal.open = true
}

function openCreateStateModal(): void {
  openPopover.value = ''
  stateModal.mode = 'create'
  stateModal.editIdx = -1
  const unusedPreset = STATE_PRESETS.find((p) => !draft.value.states.some((s) => s.state === p.state))
  stateModal.state = unusedPreset?.state ?? 'custom_state'
  stateModal.label = unusedPreset?.label ?? 'Новый статус'
  stateModal.labelEn = unusedPreset?.labelEn ?? 'Custom State'
  stateModal.iconSlot = unusedPreset?.iconSlot ?? currentStateObj.value.iconSlot
  stateModal.enabled = true
  stateModal.copyFromCurrent = true
  stateModal.confirmDelete = false
  stateModal.open = true
}

function applyPresetInStateModal(p: { state: string; label: string; labelEn: string; iconSlot: number }): void {
  stateModal.state = p.state
  stateModal.label = p.label
  stateModal.labelEn = p.labelEn
  stateModal.iconSlot = p.iconSlot
}

function saveStateModal(): void {
  const cleanKey = stateModal.state.replace(/[^a-zA-Z0-9_-]/g, '').trim()
  if (!cleanKey) {
    store.showToast('⚠️ Укажите системный ключ state (латиницей)')
    return
  }
  const cleanLabelRu = stateModal.label.trim() || cleanKey
  const cleanLabelEn = stateModal.labelEn.trim() || guessEnLabel(cleanKey)

  if (stateModal.mode === 'edit') {
    const dupIdx = draft.value.states.findIndex((s, i) => i !== stateModal.editIdx && s.state === cleanKey)
    if (dupIdx !== -1) {
      store.showToast('⚠️ Состояние с ключом «' + cleanKey + '» уже есть в шаблоне')
      return
    }
    const target = draft.value.states[stateModal.editIdx]
    if (!target) return
    target.state = cleanKey
    target.label = cleanLabelRu
    target.labelEn = cleanLabelEn
    target.iconSlot = stateModal.iconSlot
    target.enabled = stateModal.enabled
    target.color = resolveStateColor(cleanKey)
    stateModal.open = false
    return
  }

  const dupIdx = draft.value.states.findIndex((s) => s.state === cleanKey)
  if (dupIdx !== -1) {
    activeStateIdx.value = dupIdx
    stateModal.open = false
    store.showToast('Состояние «' + cleanKey + '» уже существует — переключились на него')
    return
  }

  const donor = clonePlain(currentStateObj.value)
  const created: TemplateStateItem = stateModal.copyFromCurrent
    ? {
        ...donor,
        state: cleanKey,
        label: cleanLabelRu,
        labelEn: cleanLabelEn,
        iconSlot: stateModal.iconSlot,
        enabled: stateModal.enabled,
        color: resolveStateColor(cleanKey),
        delivery: { ...donor.delivery, deliveryMode: cleanKey === 'new' ? 'send' : 'edit' },
      }
    : {
        state: cleanKey,
        label: cleanLabelRu,
        labelEn: cleanLabelEn,
        iconSlot: stateModal.iconSlot,
        enabled: stateModal.enabled,
        color: resolveStateColor(cleanKey),
        texts: {
          RU: '@@ICO_' + stateModal.iconSlot + '@@ <b>' + cleanLabelRu + '</b>',
          ENG: '@@ICO_' + stateModal.iconSlot + '@@ <b>' + cleanLabelEn + '</b>',
        },
        keyboard: [],
        media: { type: 'none', url: '', showCaptionAboveMedia: false, hasSpoiler: false },
        linkPreview: { mode: 'disabled', url: '', showAboveText: false },
        delivery: { ...donor.delivery, deliveryMode: cleanKey === 'new' ? 'send' : 'edit' },
      }

  draft.value.states.push(created)
  activeStateIdx.value = draft.value.states.length - 1
  stateModal.open = false
}

function deleteStateFromModal(): void {
  if (draft.value.states.length <= 1) return
  const idx = stateModal.editIdx
  if (idx < 0 || idx >= draft.value.states.length) return
  draft.value.states.splice(idx, 1)
  activeStateIdx.value = Math.max(0, Math.min(activeStateIdx.value, draft.value.states.length - 1))
  stateModal.open = false
  store.showToast('🗑 Состояние удалено из черновика')
}

function createQuickGroup(): void {
  if (!quickGroupTitle.value.trim() || !draft.value.id) return
  const g = store.saveConsistencyGroup({
    name: quickGroupTitle.value,
    color: '#10b981',
    description: '',
  })
  store.toggleTemplateInGroup(g.id, draft.value.id)
  quickGroupTitle.value = ''
}

function restoreRevision(ver: TemplateVersion): void {
  if (ver.statesSnapshot.length === 0) return
  draft.value.states = clonePlain(ver.statesSnapshot)
  activeStateIdx.value = 0
  openPopover.value = ''
  store.showToast('⏪ В черновик восстановлена ревизия v' + ver.version)
}

async function sendTest(): Promise<void> {
  if (isSendingTest.value) return
  isSendingTest.value = true
  try {
    await notificationsApi.sendTestMessage({
      environment: store.activeEnv.value,
      eventKey: draft.value.eventKey,
      state: currentStateObj.value.state,
      locale: activeLocale.value,
      recipient: testRecipient.value,
      variables: store.sandboxVars.value,
      loopVariables: store.loopVars.value,
    })
    openPopover.value = ''
    store.showToast('🚀 Тест «' + draft.value.eventKey + ' [' + currentStateObj.value.state + ']» отправлен в Telegram')
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Ошибка сети'
    store.showToast('❌ Не удалось отправить тест: ' + msg)
  } finally {
    isSendingTest.value = false
  }
}

// Валидирует event_key (непустой и без коллизии с другим шаблоном) и уникальность ключей state перед выбором целевых веток.
function openSaveBranchModal(): void {
  const cleanEventKey = draft.value.eventKey.trim()
  if (!cleanEventKey) {
    isCardExpanded.value = true
    store.showToast('⚠️ Укажите ключ события (event_key) перед сохранением')
    return
  }
  const collision = store.templates.value.find(
    (t) => t.id !== draft.value.id && t.eventKey.trim() === cleanEventKey,
  )
  if (collision) {
    isCardExpanded.value = true
    store.showToast('⚠️ Ключ «' + cleanEventKey + '» уже занят уведомлением «' + collision.name + '»')
    return
  }
  const seenStates = new Set<string>()
  for (const st of draft.value.states) {
    const k = st.state.trim()
    if (!k) {
      store.showToast('⚠️ У каждого состояния (state) должен быть непустой системный ключ')
      return
    }
    if (seenStates.has(k)) {
      store.showToast('⚠️ Дублирующийся ключ state=«' + k + '» — задайте уникальные имена фаз')
      return
    }
    seenStates.add(k)
  }
  draft.value.eventKey = cleanEventKey
  openPopover.value = ''
  selectedSaveEnvs.value = []
  isSaveModalOpen.value = true
}

function toggleSaveEnv(env: EnvironmentKey): void {
  const idx = selectedSaveEnvs.value.indexOf(env)
  if (idx === -1) selectedSaveEnvs.value.push(env)
  else selectedSaveEnvs.value.splice(idx, 1)
}

function selectPresetEnvs(list: EnvironmentKey[]): void {
  selectedSaveEnvs.value = [...list]
}

async function confirmSaveToBranches(): Promise<void> {
  if (selectedSaveEnvs.value.length === 0) return
  try {
    const saved = await store.saveTemplateToEnvs(draft.value, selectedSaveEnvs.value)
    baselineSig.value = serializeComparable(saved)
    isDirty.value = false
    isSaveModalOpen.value = false
    emit('saved', saved.id)
  } catch {
    // Тост с ошибкой уже показан в store; оставляем модалку открытой, чтобы не потерять правки
  }
}
</script>

<template>
  <Teleport to="body">
    <div class="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-0 lg:p-3.5" @click.self="requestClose">
      <div class="bg-slate-200/80 w-full h-[100dvh] lg:h-[95vh] lg:max-w-[1560px] lg:rounded-2xl shadow-2xl border border-slate-300/80 flex flex-col overflow-hidden relative" @click="openPopover = ''">
        <!-- 1. КОНТРАСТНАЯ ТЁМНАЯ ШАПКА КАРТОЧКИ -->
        <header class="px-4 py-2.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div class="flex items-center gap-2 min-w-0 flex-1">
            <button
              type="button"
              class="inline-flex items-center gap-2 min-w-0 px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-700/90 border border-slate-700 transition cursor-pointer text-left"
              @click="isCardExpanded = !isCardExpanded"
            >
              <span class="w-2 h-2 rounded-full shrink-0" :class="statusMeta.dot" />
              <span class="text-xs sm:text-sm font-bold text-white truncate max-w-[220px] sm:max-w-[340px]">
                {{ draft.name.trim() || 'Новое уведомление' }}
              </span>
              <span class="hidden md:inline text-[11px] text-slate-400 shrink-0">
                {{ activeServiceName }} / {{ activeCategoryName }}
              </span>
              <code class="hidden lg:inline px-1.5 py-0.5 rounded bg-slate-950/70 text-emerald-400 font-mono text-[11px] shrink-0">
                {{ draft.eventKey }}
              </code>
              <span class="px-1.5 py-0.5 rounded-md text-[10px] font-semibold border shrink-0" :class="statusMeta.cls">
                {{ statusMeta.label }}
              </span>
              <span class="text-[11px] text-slate-300 font-semibold shrink-0 ml-0.5">
                {{ isCardExpanded ? '▲ Скрыть' : '✏️ Карточка' }}
              </span>
            </button>
          </div>

          <div class="flex items-center gap-1.5 relative shrink-0" @click.stop>
            <button
              v-if="draft.id"
              type="button"
              class="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
              @click="openPopover = openPopover === 'groups' ? '' : 'groups'"
            >
              🧩 {{ assignedGroups.length }}
            </button>

            <button
              v-if="draft.eventKey.trim()"
              type="button"
              class="px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 text-xs font-semibold text-sky-300 cursor-pointer"
              @click="emit('compareBranches', draft.eventKey.trim())"
            >
              🔀 Ветки
            </button>

            <button
              v-if="draft.id"
              type="button"
              class="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
              @click="openPopover = openPopover === 'history' ? '' : 'history'"
            >
              ⏱ v{{ draft.version }}
            </button>

            <button type="button" class="w-7 h-7 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer flex items-center justify-center" @click="requestClose">
              ✕
            </button>

            <!-- Поповер: Группы сверки -->
            <div v-if="openPopover === 'groups'" class="absolute right-12 top-9 z-40 w-80 bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-200 p-3.5 space-y-2.5 text-xs">
              <div class="font-bold text-slate-900">🧩 Сквозные группы сверки</div>
              <label
                v-for="g in store.consistencyGroups.value"
                :key="g.id"
                class="flex items-center justify-between p-2 rounded-xl hover:bg-slate-50 cursor-pointer"
              >
                <span class="font-semibold text-slate-800 truncate">{{ g.name }}</span>
                <input
                  type="checkbox"
                  :checked="g.templateIds.includes(draft.id)"
                  class="accent-emerald-600"
                  @change="store.toggleTemplateInGroup(g.id, draft.id)"
                />
              </label>
              <div class="flex gap-1.5 pt-1 border-t border-slate-100">
                <input v-model="quickGroupTitle" placeholder="+ Новая группа..." class="flex-1 px-2.5 py-1 rounded-lg border border-slate-200" />
                <button type="button" class="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer" @click="createQuickGroup">+</button>
              </div>
            </div>

            <!-- Поповер: История версий -->
            <div v-if="openPopover === 'history'" class="absolute right-0 top-9 z-40 w-80 bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-200 p-3.5 space-y-2 text-xs">
              <div class="font-bold text-slate-900">⏱ История изменений (текущая v{{ draft.version }})</div>
              <div v-if="draft.history.length === 0" class="text-slate-400 py-2">Сохранённых архивных ревизий пока нет.</div>
              <div v-for="h in draft.history" :key="h.version" class="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                <div>
                  <div class="font-semibold text-slate-800">v{{ h.version }} • {{ h.author }}</div>
                  <div class="text-[10.5px] text-slate-400">{{ h.updatedAt }}</div>
                </div>
                <button
                  v-if="h.statesSnapshot.length > 0"
                  type="button"
                  class="px-2 py-1 rounded-lg bg-white border border-slate-200 hover:bg-emerald-50 font-semibold text-emerald-700 cursor-pointer"
                  @click="restoreRevision(h)"
                >
                  Откатить
                </button>
              </div>
            </div>
          </div>
        </header>

        <!-- РАСКРЫВАЮЩИЙСЯ БЛОК «ПАСПОРТ КАРТОЧКИ» -->
        <div v-if="isCardExpanded" class="px-4 py-3 bg-white border-b border-slate-300 shadow-xs shrink-0">
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-end text-xs">
            <div class="lg:col-span-4">
              <label class="block text-[10.5px] font-bold uppercase tracking-wider text-slate-400 mb-1">Название уведомления</label>
              <input
                v-model="draft.name"
                placeholder="Например: Отправка средств с кошелька"
                class="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white font-bold text-slate-900 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div class="lg:col-span-2">
              <label class="block text-[10.5px] font-bold uppercase tracking-wider text-slate-400 mb-1">Микросервис</label>
              <select v-model="draft.serviceId" class="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 font-semibold" @change="onServiceChange">
                <option v-for="s in store.microservices.value" :key="s.id" :value="s.id">{{ s.name }}</option>
              </select>
            </div>

            <div class="lg:col-span-2">
              <label class="block text-[10.5px] font-bold uppercase tracking-wider text-slate-400 mb-1">Раздел</label>
              <select v-model="draft.categoryId" class="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 font-semibold" @change="onCategoryChange">
                <option v-for="c in serviceCategories" :key="c.id" :value="c.id">{{ c.name }}</option>
              </select>
            </div>

            <div class="lg:col-span-2">
              <label class="flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                <span>Ключ (event_key)</span>
                <InfoTooltip title="event_key" text="Передаётся микросервисом вместе с динамическим state." />
              </label>
              <input v-model="draft.eventKey" placeholder="wallet.send" class="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 font-mono font-semibold text-emerald-800 focus:bg-white focus:outline-none focus:border-emerald-500" />
            </div>

            <div class="lg:col-span-2 flex items-center gap-1.5">
              <div class="flex-1">
                <label class="block text-[10.5px] font-bold uppercase tracking-wider text-slate-400 mb-1">Статус</label>
                <select
                  v-model="draft.status"
                  class="w-full px-2.5 py-1.5 rounded-xl border font-bold bg-white"
                  :class="draft.status === 'deleted' ? 'border-rose-300 bg-rose-50/60 text-rose-700' : 'border-slate-200 text-slate-800'"
                >
                  <option value="active">🟢 Активна</option>
                  <option value="draft">🟡 Черновик</option>
                  <option value="disabled">⚪ Отключена</option>
                  <option value="deleted">🔴 Удалена</option>
                </select>
              </div>
              <button
                type="button"
                class="mt-4 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 font-semibold text-slate-700 cursor-pointer shrink-0"
                @click="isCardExpanded = false"
              >
                Свернуть
              </button>
            </div>
          </div>
        </div>

        <!-- МОБИЛЬНЫЙ ПЕРЕКЛЮЧАТЕЛЬ ЭКРАНОВ (< lg) -->
        <div class="lg:hidden px-3 py-2 bg-white border-b border-slate-200 grid grid-cols-2 gap-2 shrink-0 text-xs font-semibold">
          <button
            type="button"
            class="py-1.5 rounded-xl border"
            :class="mobilePane === 'editor' ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-50 text-slate-700 border-slate-200'"
            @click="mobilePane = 'editor'"
          >
            ✏️ Конструктор
          </button>
          <button
            type="button"
            class="py-1.5 rounded-xl border"
            :class="mobilePane === 'preview' ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-50 text-slate-700 border-slate-200'"
            @click="mobilePane = 'preview'"
          >
            📱 Превью ТГ
          </button>
        </div>

        <!-- 2. РАБОЧАЯ ОБЛАСТЬ: ПАПКА С КОРЕШКАМИ STATE (7) + ПРЕВЬЮ TELEGRAM (5) -->
        <div class="flex-1 min-h-0 p-2.5 lg:p-3.5 grid grid-cols-12 gap-3.5 overflow-hidden">
          <div
            class="col-span-12 lg:col-span-7 flex flex-col min-h-0 overflow-hidden"
            :class="mobilePane === 'preview' ? 'hidden lg:flex' : 'flex'"
          >
            <!-- Корешки фаз STATE, визуально сросшиеся с белым листом ниже -->
            <div class="flex items-end gap-1 px-1 overflow-x-auto shrink-0">
              <div
                v-for="(st, stIdx) in draft.states"
                :key="stIdx"
                class="inline-flex items-center rounded-t-xl border-t border-x transition shrink-0"
                :class="[
                  activeStateIdx === stIdx
                    ? 'bg-white border-slate-300 text-slate-900 -mb-px z-10 shadow-2xs'
                    : 'bg-slate-300/60 border-transparent text-slate-600 hover:bg-slate-100/90 hover:text-slate-900 mb-0.5',
                  !st.enabled ? 'opacity-60' : '',
                ]"
              >
                <button
                  type="button"
                  class="pl-2.5 pr-1 py-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  @click="activeStateIdx = stIdx"
                >
                  <span v-if="getCustomIcon(st.iconSlot)" class="text-[11px]">{{ getCustomIcon(st.iconSlot)!.shortBadge }}</span>
                  <span :class="!st.enabled ? 'line-through' : ''">{{ st.label }}</span>
                </button>
                <button
                  type="button"
                  aria-label="Настроить состояние"
                  class="pr-2.5 pl-1 py-2 text-slate-400 hover:text-emerald-600 cursor-pointer flex items-center justify-center"
                  @click.stop="openEditStateModal(stIdx)"
                >
                  <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
                  </svg>
                </button>
              </div>

              <button
                type="button"
                class="mb-1 ml-1 px-2.5 py-1.5 rounded-xl border border-dashed border-emerald-500/70 bg-emerald-50/80 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold cursor-pointer shrink-0"
                @click.stop="openCreateStateModal"
              >
                + Фаза
              </button>
            </div>

            <!-- Тело папки (белая карточка редактора) -->
            <div class="flex-1 min-h-0 bg-white rounded-b-2xl rounded-tr-2xl border border-slate-300 shadow-sm overflow-hidden flex flex-col">
              <StudioEditorPane
                :template="draft"
                :state-obj="currentStateObj"
                :active-locale="activeLocale"
                @update:active-locale="activeLocale = $event"
              />
            </div>
          </div>

          <!-- Правая часть: превью Telegram -->
          <div
            class="col-span-12 lg:col-span-5 min-h-0 bg-white rounded-2xl border border-slate-300 shadow-sm overflow-hidden flex flex-col"
            :class="mobilePane === 'editor' ? 'hidden lg:flex' : 'flex'"
          >
            <TelegramPreview
              :template="draft"
              :state-obj="currentStateObj"
              :active-locale="activeLocale"
            />
          </div>
        </div>

        <!-- 3. НИЖНЯЯ ПАНЕЛЬ ДЕЙСТВИЙ (ТЕСТОВАЯ ОТПРАВКА И СОХРАНИТЬ) -->
        <footer class="px-4 py-2.5 bg-white border-t border-slate-300 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div class="flex items-center gap-2 text-xs text-slate-500">
            <span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono font-bold uppercase">
              {{ store.activeEnv.value }}
            </span>
            <span v-if="isDirty" class="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-800">
              ● Есть несохранённые правки
            </span>
            <span v-else class="hidden sm:inline text-[11px] text-slate-400">
              Горячая клавиша сохранения: Ctrl + S
            </span>
          </div>

          <div class="flex items-center gap-2 relative" @click.stop>
            <div v-if="openPopover === 'test'" class="absolute right-0 bottom-11 z-40 w-80 bg-white rounded-2xl shadow-2xl border border-slate-200 p-3.5 space-y-2.5 text-xs">
              <div class="flex items-center justify-between">
                <span class="font-bold text-slate-900">🚀 Тест state «{{ currentStateObj.state }}» ({{ activeLocale }})</span>
                <button type="button" class="text-slate-400 hover:text-slate-700 cursor-pointer" @click="openPopover = ''">✕</button>
              </div>
              <input v-model="testRecipient" class="w-full px-3 py-1.5 rounded-xl border border-slate-200 font-mono" />
              <button type="button" :disabled="isSendingTest" class="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold cursor-pointer" @click="sendTest">
                {{ isSendingTest ? 'Отправка...' : 'Отправить в Telegram' }}
              </button>
            </div>

            <button
              type="button"
              class="px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-emerald-800 cursor-pointer"
              @click="openPopover = openPopover === 'test' ? '' : 'test'"
            >
              🚀 Тестовая отправка
            </button>

            <button
              type="button"
              class="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-600 cursor-pointer"
              @click="requestClose"
            >
              Отмена
            </button>

            <button
              type="button"
              :disabled="store.isSaving.value"
              class="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-2xs cursor-pointer"
              @click="openSaveBranchModal"
            >
              Сохранить
            </button>
          </div>
        </footer>

        <!-- МОДАЛКА НАСТРОЙКИ / СОЗДАНИЯ СОСТОЯНИЯ (STATE) -->
        <div v-if="stateModal.open" class="absolute inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4" @click.self="stateModal.open = false">
          <div class="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full p-5 space-y-4 text-xs" @click.stop>
            <div class="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 class="text-base font-bold text-slate-900">
                  {{ stateModal.mode === 'edit' ? 'Настройка состояния (state)' : 'Новое состояние (state)' }}
                </h3>
                <p class="text-slate-500 mt-0.5">
                  Кастом-иконка, названия на 2 языках (RU / ENG), системный ключ и активность фазы
                </p>
              </div>
              <button type="button" class="text-slate-400 hover:text-slate-700 cursor-pointer" @click="stateModal.open = false">✕</button>
            </div>

            <div v-if="stateModal.mode === 'create'" class="space-y-1.5">
              <div class="font-semibold text-slate-500">Быстрый выбор фазы:</div>
              <div class="flex flex-wrap gap-1.5">
                <button
                  v-for="p in STATE_PRESETS"
                  :key="p.state"
                  type="button"
                  class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 font-semibold text-slate-700 cursor-pointer"
                  @click="applyPresetInStateModal(p)"
                >
                  {{ p.label }} / {{ p.labelEn }} ({{ p.state }})
                </button>
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block font-semibold text-slate-600 mb-1">Название (RU)</label>
                <input v-model="stateModal.label" placeholder="Например: В процессе" class="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-emerald-500 font-semibold" />
              </div>
              <div>
                <label class="block font-semibold text-slate-600 mb-1">Название (ENG)</label>
                <input v-model="stateModal.labelEn" placeholder="Например: Processing" class="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-emerald-500 font-semibold" />
              </div>
              <div>
                <label class="block font-semibold text-slate-600 mb-1">Системный ключ (state)</label>
                <input v-model="stateModal.state" placeholder="processing" class="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-emerald-500 font-mono font-bold text-emerald-800 bg-slate-50" @keydown.enter.prevent="saveStateModal" />
              </div>
              <div>
                <label class="block font-semibold text-slate-600 mb-1">Кастом-иконка</label>
                <select v-model.number="stateModal.iconSlot" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-semibold">
                  <option v-for="ico in CUSTOM_ICONS" :key="ico.slot" :value="ico.slot">{{ ico.shortBadge }} #{{ ico.slot }} — {{ ico.label }}</option>
                </select>
              </div>
            </div>

            <div class="space-y-2">
              <label class="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between cursor-pointer">
                <span class="font-semibold text-slate-800">Состояние включено (отправлять пользователям)</span>
                <input v-model="stateModal.enabled" type="checkbox" class="w-4 h-4 accent-emerald-600" />
              </label>

              <label v-if="stateModal.mode === 'create'" class="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center gap-2 cursor-pointer">
                <input v-model="stateModal.copyFromCurrent" type="checkbox" class="w-4 h-4 accent-emerald-600" />
                <span class="font-semibold text-slate-700">Скопировать каркас таблицы и кнопки из «{{ currentStateObj.label }}»</span>
              </label>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
              <div v-if="stateModal.mode === 'edit' && draft.states.length > 1" class="flex items-center gap-1.5">
                <button
                  v-if="!stateModal.confirmDelete"
                  type="button"
                  class="px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  @click="stateModal.confirmDelete = true"
                >
                  <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M3 6h18" />
                    <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                    <path d="M10 11v6M14 11v6" />
                  </svg>
                  <span>Удалить состояние</span>
                </button>
                <template v-else>
                  <button
                    type="button"
                    class="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
                    @click="deleteStateFromModal"
                  >
                    Точно удалить
                  </button>
                  <button
                    type="button"
                    class="px-2.5 py-1.5 rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
                    @click="stateModal.confirmDelete = false"
                  >
                    Отмена
                  </button>
                </template>
              </div>
              <span v-else />

              <div class="flex items-center gap-2">
                <button type="button" class="px-3.5 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold cursor-pointer" @click="stateModal.open = false">
                  Отмена
                </button>
                <button
                  type="button"
                  class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                  @click="saveStateModal"
                >
                  {{ stateModal.mode === 'edit' ? 'Применить' : 'Создать state' }}
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- МОДАЛКА ОБЯЗАТЕЛЬНОГО ВЫБОРА ВЕТОК ПРИ СОХРАНЕНИИ -->
        <div v-if="isSaveModalOpen" class="absolute inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4" @click.self="isSaveModalOpen = false">
          <div class="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full p-5 space-y-4 text-xs" @click.stop>
            <div class="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 class="text-base font-bold text-slate-900">Куда сохранить изменения?</h3>
                <p class="text-slate-500 mt-0.5">
                  Выберите одну или несколько веток — в каждой выбранной ветке шаблон <code class="font-mono font-semibold text-emerald-700">{{ draft.eventKey }}</code> будет перезаписан.
                </p>
              </div>
              <button type="button" class="text-slate-400 hover:text-slate-700 cursor-pointer" @click="isSaveModalOpen = false">✕</button>
            </div>

            <div class="flex flex-wrap gap-1.5">
              <button
                type="button"
                class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 font-semibold text-slate-700 cursor-pointer"
                @click="selectPresetEnvs([store.activeEnv.value])"
              >
                Текущая ({{ store.activeEnv.value.toUpperCase() }})
              </button>
              <button
                type="button"
                class="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 font-semibold text-sky-800 cursor-pointer"
                @click="selectPresetEnvs(['dev', 'demo'])"
              >
                DEV + DEMO
              </button>
              <button
                type="button"
                class="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 font-semibold text-amber-900 cursor-pointer"
                @click="selectPresetEnvs(['dev', 'demo', 'prod'])"
              >
                ⚡ Все 3 ветки (Hotfix)
              </button>
              <button
                v-if="selectedSaveEnvs.length > 0"
                type="button"
                class="px-2 py-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                @click="selectedSaveEnvs = []"
              >
                Сбросить
              </button>
            </div>

            <div class="space-y-1.5">
              <label
                v-for="opt in saveEnvOptions"
                :key="opt.env.key"
                class="p-2.5 rounded-xl border flex items-center justify-between gap-3 cursor-pointer transition"
                :class="
                  selectedSaveEnvs.includes(opt.env.key)
                    ? (opt.env.key === 'prod' ? 'bg-amber-50/80 border-amber-400' : 'bg-emerald-50/70 border-emerald-400')
                    : 'bg-white border-slate-200 hover:bg-slate-50'
                "
              >
                <div class="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    :checked="selectedSaveEnvs.includes(opt.env.key)"
                    class="w-4 h-4 accent-emerald-600"
                    @change="toggleSaveEnv(opt.env.key)"
                  />
                  <span class="w-2 h-2 rounded-full shrink-0" :class="opt.env.dotClass" />
                  <div class="font-bold text-slate-900">{{ opt.env.label }}</div>
                </div>
                <span
                  class="px-2 py-0.5 rounded-md text-[10.5px] font-semibold border"
                  :class="opt.existing ? 'bg-slate-100 text-slate-700 border-slate-200' : 'bg-sky-50 text-sky-700 border-sky-200'"
                >
                  {{ opt.existing ? 'Заменит v' + opt.existing.version : 'Создаст новый' }}
                </span>
              </label>
            </div>

            <div v-if="selectedSaveEnvs.includes('prod')" class="px-3 py-2 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 leading-relaxed">
              ⚡ <b>Запись в PROD (Релиз):</b> изменения сразу применятся в боевой ветке. Предыдущая версия шаблона останется в его истории ревизий (⏱ vN).
            </div>

            <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <span v-if="selectedSaveEnvs.length === 0" class="text-[11px] font-semibold text-amber-700">
                Выберите минимум одну ветку
              </span>
              <span v-else class="text-[11px] text-slate-500">
                Выбрано: <strong class="text-slate-900">{{ selectedSaveEnvs.map((e) => e.toUpperCase()).join(', ') }}</strong>
              </span>
              <div class="flex items-center gap-2">
                <button type="button" class="px-3.5 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold cursor-pointer" @click="isSaveModalOpen = false">
                  Отмена
                </button>
                <button
                  type="button"
                  :disabled="selectedSaveEnvs.length === 0 || store.isSaving.value"
                  class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white font-bold cursor-pointer"
                  @click="confirmSaveToBranches"
                >
                  Сохранить ({{ selectedSaveEnvs.length }})
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Защита от потери несохранённых правок (isDirty) -->
        <div v-if="isDiscardConfirmOpen" class="absolute inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div class="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-5 space-y-4">
            <div class="text-base font-bold text-slate-900">Несохранённые изменения</div>
            <p class="text-xs text-slate-600 leading-relaxed">
              В шаблоне есть несохранённые правки. Если закрыть окно сейчас, изменения будут потеряны.
            </p>
            <div class="flex justify-end gap-2">
              <button type="button" class="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer" @click="isDiscardConfirmOpen = false">
                Вернуться к правке
              </button>
              <button type="button" class="px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold cursor-pointer" @click="isDiscardConfirmOpen = false; emit('close')">
                Выйти без сохранения
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
