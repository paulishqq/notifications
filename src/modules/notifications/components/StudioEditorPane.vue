<script setup lang="ts">
/**
 * @component StudioEditorPane
 * Тело папки выбранной фазы state с 4 подвкладками:
 * 1. Текст и Rich UI (делегировано в RichTextTab)
 * 2. 2D-конструктор inline-клавиатуры (до 3 кнопок в ряду, условное скрытие hideVar/is_hidden, лимит 64 байта UTF-8, авто-сканеры)
 * 3. Медиа-вложение (фото/видео/PDF, спойлер, подпись сверху) и link_preview_options
 * 4. Опции Telegram Bot API 2026 и маршрутизация доставки (send/edit/pin, TTL, дедупликация, приоритет очереди)
 */
import { computed, ref, watch } from 'vue'
import { useNotificationsStore } from '../composables/useNotificationsStore'
import { MESSAGE_EFFECTS, CUSTOM_ICONS, PRESET_BANNERS } from '../constants'
import type { InlineButtonItem, LocaleCode, NotificationTemplate, TemplateStateItem } from '../types'
import { cleanHideVarName, isButtonHiddenByVar } from '../utils/payloadCompiler'
import { detectScannerSlot, getCustomIcon } from '../utils/richParser'
import { getUtf8Bytes } from '../utils/uxLinter'
import InfoTooltip from './InfoTooltip.vue'
import RichTextTab from './RichTextTab.vue'

const props = defineProps<{
  template: NotificationTemplate
  stateObj: TemplateStateItem
  activeLocale: LocaleCode
}>()

const emit = defineEmits<{
  'update:activeLocale': [code: LocaleCode]
}>()

const store = useNotificationsStore()
const activeTab = ref<'text' | 'buttons' | 'media' | 'delivery'>('text')
const selectedCoords = ref<{ row: number; col: number } | null>(null)

watch(
  () => props.stateObj.state,
  () => {
    selectedCoords.value =
      props.stateObj.keyboard.length > 0 && (props.stateObj.keyboard[0]?.length ?? 0) > 0
        ? { row: 0, col: 0 }
        : null
  },
  { immediate: true },
)

const totalButtons = computed(() =>
  props.stateObj.keyboard.reduce((acc, r) => acc + r.length, 0),
)

const selectedButton = computed<InlineButtonItem | null>(() => {
  if (!selectedCoords.value) return null
  return props.stateObj.keyboard[selectedCoords.value.row]?.[selectedCoords.value.col] ?? null
})

const selectedBtnBytes = computed(() =>
  selectedButton.value ? getUtf8Bytes(selectedButton.value.value) : 0,
)

const autoDetectedScanner = computed(() => {
  if (!selectedButton.value || selectedButton.value.actionType !== 'url') return undefined
  const slot = detectScannerSlot(selectedButton.value.value)
  return getCustomIcon(slot)
})

function addCustomVarToTemplate(varName: string): void {
  if (!props.template.customVars.includes(varName)) {
    props.template.customVars.push(varName)
  }
}

function addRow(): void {
  props.stateObj.keyboard.push([
    {
      id: 'btn_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      text: 'Открыть детали',
      style: 'primary',
      actionType: 'callback',
      value: 'act:open',
      iconSlot: 30,
      hideVar: '',
    },
  ])
  selectedCoords.value = { row: props.stateObj.keyboard.length - 1, col: 0 }
}

function addExplorerPresetRow(): void {
  props.stateObj.keyboard.push([
    {
      id: 'btn_ex_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      text: 'Tronscan',
      style: 'default',
      actionType: 'url',
      value: 'https://tronscan.org/#/transaction/{tx_hash}',
      hideVar: 'is_hidden',
    },
    {
      id: 'btn_cp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      text: 'Скопировать хэш',
      style: 'primary',
      actionType: 'copy_text',
      value: '{tx_hash}',
      iconSlot: 77,
      hideVar: '',
    },
  ])
  selectedCoords.value = { row: props.stateObj.keyboard.length - 1, col: 0 }
}

function addButtonInRow(rIdx: number): void {
  const row = props.stateObj.keyboard[rIdx]
  if (!row || row.length >= 3) return
  row.push({
    id: 'btn_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
    text: 'Кнопка',
    style: 'default',
    actionType: 'callback',
    value: 'act:btn',
    hideVar: '',
  })
  selectedCoords.value = { row: rIdx, col: row.length - 1 }
}

function moveRow(rIdx: number, delta: -1 | 1): void {
  const rows = props.stateObj.keyboard
  const target = rIdx + delta
  if (target < 0 || target >= rows.length) return
  const moved = rows[rIdx]
  if (!moved) return
  rows.splice(rIdx, 1)
  rows.splice(target, 0, moved)
  selectedCoords.value = { row: target, col: 0 }
}

function deleteSelectedButton(): void {
  if (props.readOnly || !selectedCoords.value) return
  const { row, col } = selectedCoords.value
  const r = props.stateObj.keyboard[row]
  if (!r) return
  r.splice(col, 1)
  if (r.length === 0) props.stateObj.keyboard.splice(row, 1)
  selectedCoords.value = null
}

function syncHideVarInSandbox(rawVar?: string): void {
  const clean = cleanHideVarName(rawVar)
  if (clean && !(clean in store.sandboxVars.value)) {
    store.sandboxVars.value[clean] = 'false'
  }
}

function setHidePreviewState(varName: string, val: 'true' | 'false'): void {
  if (!varName) return
  store.sandboxVars.value[varName] = val
}

const BTN_STYLE_CLS: Record<InlineButtonItem['style'], string> = {
  default: 'bg-white text-slate-800 border-slate-300',
  primary: 'bg-blue-600 text-white border-blue-700',
  success: 'bg-emerald-600 text-white border-emerald-700',
  danger: 'bg-rose-600 text-white border-rose-700',
}
</script>

<template>
  <div class="h-full flex flex-col bg-slate-50/40">
    <!-- Подвкладки внутри выбранного state -->
    <div class="px-3.5 py-2 bg-white border-b border-slate-200 flex items-center justify-between gap-2 overflow-x-auto shrink-0">
      <div class="flex items-center gap-2 min-w-0">
        <div class="inline-flex items-center bg-slate-100 p-0.5 rounded-xl gap-0.5">
          <button
            type="button"
            class="px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition cursor-pointer"
            :class="activeTab === 'text' ? 'bg-white text-emerald-800 shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
            @click="activeTab = 'text'"
          >
            📝 Текст и Rich UI
          </button>
          <button
            type="button"
            class="px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition cursor-pointer"
            :class="activeTab === 'buttons' ? 'bg-white text-emerald-800 shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
            @click="activeTab = 'buttons'"
          >
            ⌨️ Кнопки ({{ totalButtons }})
          </button>
          <button
            type="button"
            class="px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition cursor-pointer"
            :class="activeTab === 'media' ? 'bg-white text-emerald-800 shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
            @click="activeTab = 'media'"
          >
            🖼 Медиа
          </button>
          <button
            type="button"
            class="px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition cursor-pointer"
            :class="activeTab === 'delivery' ? 'bg-white text-emerald-800 shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
            @click="activeTab = 'delivery'"
          >
            ⚙️ Доставка
          </button>
        </div>
      </div>

      <span v-if="stateObj.labelEn" class="hidden xl:inline text-[11px] text-slate-400 font-mono shrink-0">
        {{ stateObj.state }}
      </span>
    </div>

    <div class="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
      <!-- ВКЛАДКА 1: ТЕКСТ И RICH UI V2.6 -->
      <RichTextTab
        v-if="activeTab === 'text'"
        :template="template"
        :state-obj="stateObj"
        :active-locale="activeLocale"
        @update:active-locale="emit('update:activeLocale', $event)"
        @add-custom-var="addCustomVarToTemplate"
      />

      <!-- ВКЛАДКА 2: 2D-СЕТКА INLINE-КНОПОК + HIDE_VAR (IS_HIDDEN) -->
      <div v-else-if="activeTab === 'buttons'" class="space-y-4 text-xs">
        <div class="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div class="text-sm font-bold text-slate-900 inline-flex items-center gap-1.5">
                <span>2D-клавиатура фазы «{{ stateObj.label }}»</span>
                <InfoTooltip
                  title="Inline-кнопки под сообщением"
                  text="У каждого state своя независимая клавиатура (до 3 кнопок в ряду): например, у new — кнопка «Отменить», а у success — «Открыть кошелёк» и «Tronscan»."
                />
              </div>
              <p class="text-[11px] text-slate-500">Цветные акценты Bot API 2026, кастом-иконки и скрытие кнопки по переменной</p>
            </div>
            <div class="flex items-center gap-1.5">
              <button
                type="button"
                class="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 font-semibold text-slate-700 cursor-pointer"
                @click="addExplorerPresetRow"
              >
                + Пресет «Эксплорер + Хэш»
              </button>
              <button
                type="button"
                class="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                @click="addRow"
              >
                + Новый ряд
              </button>
            </div>
          </div>

          <div v-if="stateObj.keyboard.length === 0" class="py-8 text-center text-slate-400 border border-dashed border-slate-200 rounded-xl">
            В этом состоянии кнопок нет — нажмите «+ Новый ряд»
          </div>

          <div v-for="(row, rIdx) in stateObj.keyboard" :key="rIdx" class="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-2">
            <div class="flex flex-col text-[10px] text-slate-400">
              <button type="button" class="hover:text-slate-800 cursor-pointer" @click="moveRow(rIdx, -1)">▲</button>
              <button type="button" class="hover:text-slate-800 cursor-pointer" @click="moveRow(rIdx, 1)">▼</button>
            </div>

            <div class="flex-1 grid gap-2" :style="{ gridTemplateColumns: 'repeat(' + Math.max(1, row.length) + ', minmax(0, 1fr))' }">
              <button
                v-for="(btn, cIdx) in row"
                :key="btn.id"
                type="button"
                class="px-2.5 py-2 rounded-xl border font-semibold truncate flex items-center justify-center gap-1.5 cursor-pointer transition"
                :class="[
                  BTN_STYLE_CLS[btn.style],
                  isButtonHiddenByVar(btn, store.sandboxVars.value) ? 'opacity-50 border-dashed' : '',
                  selectedCoords?.row === rIdx && selectedCoords?.col === cIdx ? 'ring-2 ring-offset-1 ring-slate-900' : '',
                ]"
                @click="selectedCoords = { row: rIdx, col: cIdx }"
              >
                <span v-if="getCustomIcon(btn.iconSlot)">{{ getCustomIcon(btn.iconSlot)!.shortBadge }}</span>
                <span class="truncate">{{ btn.text }}</span>
                <span
                  v-if="cleanHideVarName(btn.hideVar)"
                  class="px-1 py-0.5 rounded text-[9.5px] font-mono bg-black/15"
                >
                  {{ isButtonHiddenByVar(btn, store.sandboxVars.value) ? '🙈' : '👁' }} {{ '{' + cleanHideVarName(btn.hideVar) + '}' }}
                </span>
              </button>
            </div>

            <button
              v-if="row.length < 3"
              type="button"
              class="px-2 py-1.5 rounded-lg bg-white border border-slate-200 font-semibold text-emerald-700 cursor-pointer"
              @click="addButtonInRow(rIdx)"
            >
              +
            </button>
          </div>
        </div>

        <!-- Инспектор выбранной кнопки -->
        <div v-if="selectedButton" class="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
          <div class="flex items-center justify-between border-b border-slate-100 pb-2">
            <span class="font-bold text-slate-900">Инспектор выбранной кнопки</span>
            <button type="button" class="text-rose-600 font-semibold hover:underline cursor-pointer" @click="deleteSelectedButton">
              Удалить кнопку
            </button>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-[11px] font-semibold text-slate-500 mb-1">Текст кнопки (поддерживает {переменные})</label>
              <input v-model="selectedButton.text" class="w-full px-3 py-1.5 rounded-xl border border-slate-200" />
            </div>

            <div>
              <label class="flex items-center gap-1 text-[11px] font-semibold text-slate-500 mb-1">
                <span>Кастом-иконка</span>
                <InfoTooltip
                  title="icon_custom_emoji_id"
                  text="Кастомный эмодзи перед текстом кнопки. Для ссылок на эксплореры (Tronscan, Tonviewer, Etherscan) сканер определяется автоматически."
                />
              </label>
              <select v-model="selectedButton.iconSlot" class="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50">
                <option :value="undefined">Без иконки / Авто-сканер URL</option>
                <option v-for="ico in CUSTOM_ICONS" :key="ico.slot" :value="ico.slot">#{{ ico.slot }} {{ ico.shortBadge }} {{ ico.label }}</option>
              </select>
            </div>

            <div>
              <label class="flex items-center gap-1 text-[11px] font-semibold text-slate-500 mb-1">
                <span>Цветовой стиль (Bot API 2026)</span>
                <InfoTooltip
                  title="Поле style в InlineKeyboardButton"
                  text="Нативные цветные акценты кнопок Telegram: Primary (синяя), Success (зелёная), Danger (красная) или Default."
                />
              </label>
              <select v-model="selectedButton.style" class="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 font-semibold">
                <option value="default">Default (нейтральная)</option>
                <option value="primary">Primary (синяя)</option>
                <option value="success">Success (зелёная)</option>
                <option value="danger">Danger (красная)</option>
              </select>
            </div>

            <div>
              <label class="flex items-center gap-1 text-[11px] font-semibold text-slate-500 mb-1">
                <span>Тип действия</span>
                <InfoTooltip
                  title="Механика нажатия кнопки"
                  text="callback (до 64 байт UTF-8), url (внешняя ссылка), copy_text (копирование в буфер в 1 тап), web_app (Mini App) или switch_inline_query."
                />
              </label>
              <select v-model="selectedButton.actionType" class="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 font-semibold">
                <option value="callback">callback_data (команда боту)</option>
                <option value="url">url (ссылка / эксплорер)</option>
                <option value="copy_text">copy_text (копировать в 1 тап)</option>
                <option value="web_app">web_app (Telegram Mini App)</option>
                <option value="switch_inline_query">switch_inline_query (поделиться)</option>
              </select>
            </div>

            <div class="sm:col-span-2">
              <div class="flex items-center justify-between mb-1">
                <label class="text-[11px] font-semibold text-slate-500">Значение (callback_data / URL / текст копирования)</label>
                <span
                  v-if="selectedButton.actionType === 'callback'"
                  class="font-mono text-[10.5px]"
                  :class="selectedBtnBytes > 64 ? 'text-rose-600 font-bold' : 'text-slate-400'"
                >
                  {{ selectedBtnBytes }} / 64 байт UTF-8
                </span>
              </div>
              <input v-model="selectedButton.value" class="w-full px-3 py-1.5 rounded-xl border border-slate-200 font-mono" />
              <div v-if="autoDetectedScanner" class="text-[11px] font-semibold text-emerald-700 mt-1">
                ✨ Автоматически подставлена иконка сканера: {{ autoDetectedScanner.label }} (#{{ autoDetectedScanner.slot }})
              </div>
            </div>

            <div class="sm:col-span-2 pt-2.5 border-t border-slate-100 space-y-2">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <label class="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700">
                  <span>Условное скрытие кнопки (если переменная = true)</span>
                  <InfoTooltip
                    title="Динамическое скрытие кнопки (is_hidden)"
                    text="Если микросервис передаёт булеву переменную со значением true (например, при внутреннем переводе без хэша), кнопка исключается из клавиатуры."
                  />
                </label>
                <button
                  type="button"
                  class="px-2 py-0.5 rounded bg-slate-100 hover:bg-emerald-50 font-mono text-[10.5px] font-semibold text-slate-700 cursor-pointer"
                  @click="selectedButton.hideVar = 'is_hidden'; syncHideVarInSandbox('is_hidden')"
                >
                  Подставить is_hidden
                </button>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <input
                  v-model="selectedButton.hideVar"
                  placeholder="Например: is_hidden (пусто = показывать всегда)"
                  class="flex-1 min-w-[200px] px-3 py-1.5 rounded-xl border border-slate-200 font-mono"
                  @input="syncHideVarInSandbox(selectedButton.hideVar)"
                />
                <div
                  v-if="cleanHideVarName(selectedButton.hideVar)"
                  class="inline-flex bg-slate-100 p-0.5 rounded-xl border border-slate-200 text-[11px] font-semibold"
                >
                  <button
                    type="button"
                    class="px-2.5 py-1 rounded-lg cursor-pointer"
                    :class="!isButtonHiddenByVar(selectedButton, store.sandboxVars.value) ? 'bg-emerald-600 text-white' : 'text-slate-600'"
                    @click="setHidePreviewState(cleanHideVarName(selectedButton.hideVar), 'false')"
                  >
                    👁 false (видима)
                  </button>
                  <button
                    type="button"
                    class="px-2.5 py-1 rounded-lg cursor-pointer"
                    :class="isButtonHiddenByVar(selectedButton, store.sandboxVars.value) ? 'bg-amber-600 text-white' : 'text-slate-600'"
                    @click="setHidePreviewState(cleanHideVarName(selectedButton.hideVar), 'true')"
                  >
                    🙈 true (скрыта)
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- ВКЛАДКА 3: МЕДИА И ПРЕВЬЮ ССЫЛОК -->
      <div v-else-if="activeTab === 'media'" class="space-y-4 text-xs">
        <div class="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
          <div class="text-sm font-bold text-slate-900">Медиа-вложение фазы ({{ stateObj.state }})</div>
          <div class="inline-flex flex-wrap bg-slate-100 p-1 rounded-xl gap-1">
            <button
              v-for="m in ([['none', 'Без медиа'], ['photo', '🖼 Фото / Баннер'], ['video', '🎬 Видео'], ['document', '📄 PDF-документ']] as const)"
              :key="m[0]"
              type="button"
              class="px-3 py-1.5 rounded-lg font-semibold cursor-pointer"
              :class="stateObj.media.type === m[0] ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'"
              @click="stateObj.media.type = m[0]; if (m[0] === 'photo' && !stateObj.media.url) stateObj.media.url = PRESET_BANNERS[0]!.url"
            >
              {{ m[1] }}
            </button>
          </div>

          <div v-if="stateObj.media.type !== 'none'" class="space-y-3 pt-1">
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="bn in PRESET_BANNERS"
                :key="bn.label"
                type="button"
                class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-emerald-50 font-semibold text-slate-700 cursor-pointer"
                @click="stateObj.media.url = bn.url"
              >
                {{ bn.label }}
              </button>
            </div>
            <input v-model="stateObj.media.url" placeholder="HTTPS URL баннера или file_id Telegram..." class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" />
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label class="p-2.5 rounded-xl border border-slate-200 flex items-center justify-between cursor-pointer hover:bg-slate-50">
                <span class="font-semibold"><input v-model="stateObj.media.showCaptionAboveMedia" type="checkbox" class="mr-1.5 accent-emerald-600" />Текст НАД медиа</span>
                <InfoTooltip title="show_caption_above_media" text="Выводит весь текст и Rich-таблицу сверху, а промо-баннер аккуратно прикрепляет снизу." />
              </label>
              <label v-if="stateObj.media.type !== 'document'" class="p-2.5 rounded-xl border border-slate-200 flex items-center justify-between cursor-pointer hover:bg-slate-50">
                <span class="font-semibold"><input v-model="stateObj.media.hasSpoiler" type="checkbox" class="mr-1.5 accent-emerald-600" />Мерцающий спойлер</span>
                <InfoTooltip title="has_spoiler" text="Скрывает фото/видео за мерцающим блюром до клика пользователя." />
              </label>
            </div>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
          <div class="text-sm font-bold text-slate-900 inline-flex items-center gap-1.5">
            <span>Превью ссылок (link_preview_options)</span>
            <InfoTooltip title="Управление карточкой ссылки" text="Отключает лишние превью эксплореров или выводит компактную/крупную карточку документации." />
          </div>
          <div class="inline-flex bg-slate-100 p-1 rounded-xl gap-1">
            <button
              v-for="lp in ([['disabled', 'Отключено'], ['compact', 'Компактное'], ['large', 'Крупная карточка']] as const)"
              :key="lp[0]"
              type="button"
              class="px-3 py-1.5 rounded-lg font-semibold cursor-pointer"
              :class="stateObj.linkPreview.mode === lp[0] ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'"
              @click="stateObj.linkPreview.mode = lp[0]"
            >
              {{ lp[1] }}
            </button>
          </div>
          <div v-if="stateObj.linkPreview.mode !== 'disabled'" class="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
            <input v-model="stateObj.linkPreview.url" placeholder="https://docs.example.com/..." class="sm:col-span-8 px-3 py-2 rounded-xl border border-slate-200 font-mono" />
            <label class="sm:col-span-4 flex items-center gap-1.5 font-semibold cursor-pointer">
              <input v-model="stateObj.linkPreview.showAboveText" type="checkbox" class="accent-emerald-600" />
              Превью НАД текстом
            </label>
          </div>
        </div>
      </div>

      <!-- ВКЛАДКА 4: ОПЦИИ ТГ И ДОСТАВКА -->
      <div v-else class="space-y-4 text-xs">
        <div class="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5 shadow-2xs">
          <div class="text-sm font-bold text-slate-900 inline-flex items-center gap-1.5">
            <span>1. Эффект появления (message_effect_id)</span>
            <InfoTooltip title="Полноэкранная анимация Telegram" text="При доставке сообщения на экране клиента проигрывается салют из конфетти, огня или сердец." />
          </div>
          <div class="grid grid-cols-3 sm:grid-cols-6 gap-2">
            <button
              v-for="fx in MESSAGE_EFFECTS"
              :key="fx.key"
              type="button"
              class="p-2 rounded-xl border text-center cursor-pointer transition"
              :class="stateObj.delivery.effectId === fx.id ? 'border-emerald-500 bg-emerald-50 font-bold' : 'border-slate-200 hover:bg-slate-50'"
              @click="stateObj.delivery.effectId = fx.id"
            >
              <div class="text-base">{{ fx.emoji }}</div>
              <div class="text-[11px] mt-0.5">{{ fx.label }}</div>
            </button>
          </div>
          <div
            v-if="stateObj.delivery.effectId && stateObj.delivery.deliveryMode === 'edit'"
            class="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800"
          >
            ℹ️ При режиме <b>editMessageText</b> Telegram не проигрывает <code>message_effect_id</code> — эффект сработает только для новых сообщений (<code>sendMessage</code>).
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5 shadow-2xs">
          <label class="p-2.5 rounded-xl border border-slate-200 flex items-center justify-between cursor-pointer hover:bg-slate-50">
            <span class="font-semibold"><input v-model="stateObj.delivery.disableNotification" type="checkbox" class="mr-1.5 accent-emerald-600" />🔕 Тихий режим (без звука)</span>
            <InfoTooltip title="disable_notification" text="Доставляет уведомление без звука и вибрации." />
          </label>
          <label class="p-2.5 rounded-xl border border-slate-200 flex items-center justify-between cursor-pointer hover:bg-slate-50">
            <span class="font-semibold"><input v-model="stateObj.delivery.protectContent" type="checkbox" class="mr-1.5 accent-emerald-600" />🔒 Защита от пересылки/скриншотов</span>
            <InfoTooltip title="protect_content" text="Запрещает пересылку, копирование и создание скриншотов в Telegram (для 3DS, PIN и AML)." />
          </label>
          <label class="p-2.5 rounded-xl border border-slate-200 flex items-center justify-between cursor-pointer hover:bg-slate-50">
            <span class="font-semibold"><input v-model="stateObj.delivery.streamDraft" type="checkbox" class="mr-1.5 accent-emerald-600" />🌊 Потоковая печать (sendMessageDraft)</span>
            <InfoTooltip title="Плавная подача текста" text="Длинный отчёт плавно печатается в реальном времени перед фиксацией карточки." />
          </label>
          <label class="p-2.5 rounded-xl border border-slate-200 flex items-center justify-between cursor-pointer hover:bg-slate-50">
            <span class="font-semibold"><input v-model="stateObj.delivery.toastOnEdit" type="checkbox" class="mr-1.5 accent-emerald-600" />💬 Toast-плашка при editMessage</span>
            <InfoTooltip title="Всплывающее подтверждение" text="Показывает короткое уведомление сверху чата при переходе транзакции в этот state." />
          </label>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 shadow-2xs">
          <div>
            <label class="flex items-center gap-1 font-semibold text-slate-700 mb-1">
              <span>Режим доставки в диалоге</span>
              <InfoTooltip title="send / edit / pin" text="sendMessage создаёт новое сообщение, а editMessageText перерисовывает его по correlation_id." />
            </label>
            <select v-model="stateObj.delivery.deliveryMode" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-semibold">
              <option value="send">Новое сообщение (sendMessage)</option>
              <option value="edit">Обновить по correlation_id (editMessageText)</option>
              <option value="pin">Отправить и закрепить (pinChatMessage)</option>
            </select>
          </div>

          <div>
            <label class="flex items-center gap-1 font-semibold text-slate-700 mb-1">
              <span>Таймер автоудаления (TTL)</span>
              <InfoTooltip title="Эфемерные сообщения" text="Через заданное число секунд воркер автоматически удалит сообщение через deleteMessage." />
            </label>
            <select v-model.number="stateObj.delivery.ttlSeconds" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-semibold">
              <option :value="0">Не удалять (хранить в чате)</option>
              <option :value="60">Удалить через 1 мин (60 сек)</option>
              <option :value="300">Удалить через 5 мин (300 сек)</option>
              <option :value="3600">Удалить через 1 час</option>
            </select>
          </div>

          <div>
            <label class="flex items-center gap-1 font-semibold text-slate-700 mb-1">
              <span>Окно дедупликации (идемпотентность)</span>
              <InfoTooltip title="Защита от дублей Kafka / gRPC" text="Отсекает повторную отправку при сетевых ретраях по correlation_id + state." />
            </label>
            <select v-model.number="stateObj.delivery.dedupWindowSeconds" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-semibold">
              <option :value="0">Отключено (0 сек)</option>
              <option :value="30">Стандартное окно (30 сек)</option>
              <option :value="300">Анти-спам троттлинг (5 мин)</option>
            </select>
          </div>

          <div>
            <label class="flex items-center gap-1 font-semibold text-slate-700 mb-1">
              <span>Приоритет очереди воркера</span>
              <InfoTooltip title="Полоса пропускания (30 msg/sec)" text="Critical уходит мгновенно в обход массовых рассылок." />
            </label>
            <select v-model="stateObj.delivery.priority" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-semibold">
              <option value="critical">🔥 Critical — коды, депозиты, AML</option>
              <option value="high">⚡ High — транзакции и обмены</option>
              <option value="normal">📬 Normal — отчёты и дайджесты</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
