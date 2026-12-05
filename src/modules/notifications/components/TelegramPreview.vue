<script setup lang="ts">
/**
 * @component TelegramPreview
 * Живой интерактивный симулятор Telegram Bot API 2026 + песочница переменных + инспектор JSON-контрактов.
 *
 * Безопасность и производительность:
 * - HTML для v-html проходит через дебаунс (120 мс) и строгий XSS-allowlist в utils/richParser.ts.
 * - Интерактивные элементы внутри пузыря (спойлеры, цитаты, пилюли, ссылки) обрабатываются делегированием клика.
 * - Поддерживает карточку PDF-документа, видео-плеер, спойлер медиа, large-превью ссылок, эффекты и бейдж Fallback.
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useDebouncedValue } from '../composables/useDebouncedValue'
import { useNotificationsStore } from '../composables/useNotificationsStore'
import { MESSAGE_EFFECTS, PRESET_BANNERS } from '../constants'
import type { InlineButtonItem, LocaleCode, NotificationTemplate, TemplateStateItem } from '../types'
import {
  cleanHideVarName,
  compileMicroserviceRequest,
  compileTelegramBotApiPayload,
  extractTemplateVariables,
  isButtonHiddenByVar,
} from '../utils/payloadCompiler'
import {
  compileRichHtmlForPreview,
  detectScannerSlot,
  getCustomIcon,
  interpolatePlain,
} from '../utils/richParser'
import InfoTooltip from './InfoTooltip.vue'

const props = defineProps<{
  template: NotificationTemplate
  stateObj: TemplateStateItem
  activeLocale: LocaleCode
}>()

const store = useNotificationsStore()
const rightTab = ref<'preview' | 'vars' | 'json'>('preview')
const jsonMode = ref<'service' | 'tg'>('service')
const isDark = ref(true)
const isMediaRevealed = ref(false)
const inChatToast = ref<string | null>(null)
const particles = ref<Array<{ id: number; emoji: string; left: number; dx: number; dy: number; rot: number }>>([])
let toastTimer: ReturnType<typeof setTimeout> | null = null
let particlesTimer: ReturnType<typeof setTimeout> | null = null

onBeforeUnmount(() => {
  if (toastTimer) clearTimeout(toastTimer)
  if (particlesTimer) clearTimeout(particlesTimer)
})

const activeEffect = computed(() =>
  MESSAGE_EFFECTS.find((e) => e.id === props.stateObj.delivery.effectId && e.id !== ''),
)

function spawnParticles(): void {
  if (!activeEffect.value) return
  const emoji = activeEffect.value.emoji
  const batch = Array.from({ length: 14 }, (_, i) => ({
    id: Date.now() + i,
    emoji,
    left: 26 + Math.random() * 48,
    dx: Math.round(Math.random() * 160 - 80),
    dy: Math.round(-70 - Math.random() * 130),
    rot: Math.round(Math.random() * 90 - 45),
  }))
  particles.value = batch
  if (particlesTimer) clearTimeout(particlesTimer)
  particlesTimer = setTimeout(() => {
    particles.value = []
  }, 1200)
}

watch(
  () => [props.stateObj.state, props.stateObj.delivery.effectId],
  () => {
    isMediaRevealed.value = false
    if (activeEffect.value) spawnParticles()
  },
)

function showBubbleNotice(msg: string): void {
  inChatToast.value = msg
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    inChatToast.value = null
  }, 2300)
}

const isUsingFallback = computed(() => !props.stateObj.texts[props.activeLocale]?.trim())

const activeRawText = computed(() => {
  const cur = props.stateObj.texts[props.activeLocale]
  if (cur?.trim()) return cur
  const fb = props.stateObj.texts[props.template.fallbackLocale]
  if (fb?.trim()) return fb
  return props.stateObj.texts.RU ?? ''
})

const debouncedRaw = useDebouncedValue(() => activeRawText.value, 120)

const compiledHtml = computed(() =>
  compileRichHtmlForPreview(debouncedRaw.value, store.sandboxVars.value, store.loopVars.value),
)

const visibleRows = computed(() =>
  props.stateObj.keyboard
    .map((r) => r.filter((b) => !isButtonHiddenByVar(b, store.sandboxVars.value)))
    .filter((r) => r.length > 0),
)

const editableScalarKeys = computed(() =>
  extractTemplateVariables(props.template, store.loopVars.value),
)

function isBoolHideKey(k: string): boolean {
  const usedInBtns = props.stateObj.keyboard
    .flat()
    .some((b) => cleanHideVarName(b.hideVar) === k)
  const v = (store.sandboxVars.value[k] ?? '').toLowerCase()
  return usedInBtns || k.startsWith('is_') || v === 'true' || v === 'false'
}

function handleBubbleClick(e: MouseEvent): void {
  const target = e.target as HTMLElement | null
  if (!target) return

  const spoiler = target.closest('[data-co-action="toggle-spoiler"]')
  if (spoiler) {
    spoiler.classList.toggle('is-revealed')
    return
  }

  const quote = target.closest('[data-co-action="toggle-quote"]')
  if (quote) {
    quote.classList.toggle('is-collapsed')
    return
  }

  const pill = target.closest<HTMLElement>('[data-co-action]')
  if (pill) {
    const act = pill.dataset.coAction
    const val = pill.dataset.coValue ?? ''
    if (act === 'copy') {
      void navigator.clipboard?.writeText(val)
      showBubbleNotice('📋 Скопировано в буфер: ' + val)
    } else if (act === 'url') {
      showBubbleNotice('↗ Открытие ссылки: ' + val)
    } else if (act === 'command') {
      showBubbleNotice('💬 Отправлена команда в чат: ' + val)
    } else {
      showBubbleNotice('⚡ Callback пилюли: ' + val)
    }
    return
  }

  const link = target.closest<HTMLAnchorElement>('a[href]')
  if (link) {
    e.preventDefault()
    showBubbleNotice('🔗 Переход по ссылке: ' + link.href)
  }
}

function handleInlineBtnClick(btn: InlineButtonItem): void {
  const val = interpolatePlain(btn.value, store.sandboxVars.value, store.loopVars.value)
  if (btn.actionType === 'copy_text') {
    void navigator.clipboard?.writeText(val)
    showBubbleNotice('📋 Скопировано кнопкой: ' + val)
  } else if (props.stateObj.delivery.toastOnEdit && btn.actionType === 'callback') {
    showBubbleNotice('💬 Toast: Статус обновлён (' + val + ')')
  } else {
    showBubbleNotice('⚡ ' + btn.actionType + ': ' + val)
  }
}

function resolveBtnIcon(btn: InlineButtonItem): string | undefined {
  const val = interpolatePlain(btn.value, store.sandboxVars.value, store.loopVars.value)
  const slot = btn.iconSlot ?? (btn.actionType === 'url' ? detectScannerSlot(val) : undefined)
  return getCustomIcon(slot)?.shortBadge
}

function addLoopRow(lKey: string): void {
  const cfg = store.loopVars.value[lKey]
  if (!cfg) return
  const nextRow: Record<string, string> = {}
  cfg.fields.forEach((f) => {
    nextRow[f] = f === 'currency' ? 'USDT' : f === 'amount' ? '500,00' : 'TNEW...7x9Q'
  })
  cfg.items.push(nextRow)
}

const compiledJson = computed(() => {
  if (rightTab.value !== 'json') return ''
  const svcSlug = store.serviceMap.value.get(props.template.serviceId)?.slug ?? 'core-service'
  const payload =
    jsonMode.value === 'service'
      ? compileMicroserviceRequest({
          tpl: props.template,
          stateObj: props.stateObj,
          serviceSlug: svcSlug,
          environment: store.activeEnv.value,
          locale: props.activeLocale,
          vars: store.sandboxVars.value,
          loops: store.loopVars.value,
        })
      : compileTelegramBotApiPayload({
          tpl: props.template,
          stateObj: props.stateObj,
          locale: props.activeLocale,
          vars: store.sandboxVars.value,
          loops: store.loopVars.value,
        })
  return JSON.stringify(payload, null, 2)
})

async function copyJson(): Promise<void> {
  await store.copyToClipboard(compiledJson.value, 'JSON-контракт')
}
</script>

<template>
  <div class="h-full flex flex-col bg-slate-50/70">
    <!-- Шапка панели превью -->
    <div class="px-3 py-2 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
      <div class="flex items-center gap-2">
        <div class="inline-flex bg-slate-100 p-0.5 rounded-xl text-xs font-semibold">
          <button
            type="button"
            class="px-2.5 py-1 rounded-lg cursor-pointer"
            :class="rightTab === 'preview' ? 'bg-slate-900 text-white' : 'text-slate-600'"
            @click="rightTab = 'preview'"
          >
            📱 Превью
          </button>
          <button
            type="button"
            class="px-2.5 py-1 rounded-lg cursor-pointer"
            :class="rightTab === 'vars' ? 'bg-slate-900 text-white' : 'text-slate-600'"
            @click="rightTab = 'vars'"
          >
            🧪 Данные
          </button>
          <button
            type="button"
            class="px-2.5 py-1 rounded-lg cursor-pointer"
            :class="rightTab === 'json' ? 'bg-slate-900 text-white' : 'text-slate-600'"
            @click="rightTab = 'json'"
          >
            { } JSON
          </button>
        </div>
      </div>

      <div class="flex items-center gap-1.5">
        <button
          v-if="activeEffect"
          type="button"
          class="px-2 py-1 rounded-lg bg-amber-50 border border-amber-200 text-xs cursor-pointer"
          @click="spawnParticles"
        >
          {{ activeEffect.emoji }}
        </button>
        <button
          type="button"
          class="px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
          @click="isDark = !isDark"
        >
          {{ isDark ? '🌙' : '☀️' }}
        </button>
      </div>
    </div>

    <!-- ТАБ 1: ЖИВОЙ СИМУЛЯТОР TELEGRAM -->
    <div v-if="rightTab === 'preview'" class="flex-1 p-3 overflow-y-auto flex flex-col gap-2.5">
      <div
        class="flex-1 rounded-2xl overflow-hidden border border-slate-300 shadow-md flex flex-col relative min-h-[420px]"
        :class="{ 'tg-dark': isDark }"
      >
        <div
          class="px-3.5 py-2.5 border-b flex items-center justify-between shrink-0"
          :class="isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'"
        >
          <div class="flex items-center gap-2.5">
            <div class="w-8 h-8 rounded-full bg-gradient-to-tr from-emerald-600 to-teal-400 text-white font-bold text-xs flex items-center justify-center">
              NS
            </div>
            <div>
              <div class="text-xs font-bold flex items-center gap-1 flex-wrap">
                <span>Notifications Bot ({{ activeLocale }})</span>
                <span v-if="isUsingFallback" class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9.5px] font-semibold">
                  Fallback: {{ template.fallbackLocale }}
                </span>
                <span class="text-sky-400">✔</span>
              </div>
              <div class="text-[10.5px] opacity-65 font-mono">
                state={{ stateObj.state }} • {{ stateObj.delivery.deliveryMode === 'edit' ? 'editMessageText' : 'sendMessage' }}
                <span v-if="stateObj.delivery.protectContent"> • 🔒</span>
                <span v-if="stateObj.delivery.ttlSeconds > 0"> • ⏱ {{ stateObj.delivery.ttlSeconds }}s</span>
              </div>
            </div>
          </div>
          <span class="font-mono text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400">
            {{ store.activeEnv.value.toUpperCase() }}
          </span>
        </div>

        <div
          class="flex-1 p-3.5 overflow-y-auto flex flex-col justify-start gap-2.5 relative"
          :class="isDark ? 'tg-wall-dark' : 'tg-wall-light'"
        >
          <div
            class="self-center px-3 py-0.5 rounded-full text-[10.5px] font-semibold select-none"
            :class="isDark ? 'bg-slate-900/65 text-slate-300' : 'bg-black/20 text-white'"
          >
            Сегодня
          </div>

          <div class="absolute inset-0 pointer-events-none overflow-hidden">
            <span
              v-for="p in particles"
              :key="p.id"
              class="co-fx-particle"
              :style="{
                left: p.left + '%',
                bottom: '24%',
                '--dx': p.dx + 'px',
                '--dy': p.dy + 'px',
                '--rot': p.rot + 'deg',
              }"
            >
              {{ p.emoji }}
            </span>
          </div>

          <div
            v-if="inChatToast"
            class="sticky top-2 z-30 mx-auto mb-2 px-3 py-1.5 rounded-xl bg-slate-950/90 text-white text-xs font-medium shadow-lg border border-slate-700"
          >
            {{ inChatToast }}
          </div>

          <div class="w-full max-w-[97%] self-start">
            <div
              class="rounded-2xl rounded-bl-sm shadow-md overflow-hidden"
              :class="isDark ? 'bg-slate-800 text-slate-100' : 'bg-white text-slate-800'"
            >
              <!-- Превью ссылки НАД текстом -->
              <div
                v-if="stateObj.linkPreview.mode !== 'disabled' && stateObj.linkPreview.showAboveText"
                class="mx-3.5 mt-2.5 pl-2.5 py-1.5 pr-2 rounded-r-lg border-l-4 border-emerald-500 bg-emerald-500/10 text-xs space-y-1"
              >
                <div class="font-bold text-emerald-500 text-[11px]">Documentation</div>
                <div class="truncate text-[11px] opacity-80">{{ stateObj.linkPreview.url || 'https://docs.example.com' }}</div>
                <div v-if="stateObj.linkPreview.mode === 'large'" class="h-16 rounded-lg bg-gradient-to-r from-emerald-700/80 to-slate-900/90 flex items-center justify-center text-[10.5px] text-white/85 font-semibold mt-1">
                  Крупная карточка ссылки (prefer_large_media)
                </div>
              </div>

              <!-- Медиа НАД текстом -->
              <div
                v-if="stateObj.media.type !== 'none' && !stateObj.media.showCaptionAboveMedia"
                class="relative cursor-pointer overflow-hidden"
                :class="stateObj.media.type === 'document' ? 'px-3.5 pt-3' : 'bg-slate-900'"
                @click="isMediaRevealed = !isMediaRevealed"
              >
                <div
                  v-if="stateObj.media.type === 'document'"
                  class="p-2.5 rounded-xl border flex items-center gap-2.5"
                  :class="isDark ? 'bg-slate-900/70 border-slate-700' : 'bg-slate-50 border-slate-200'"
                >
                  <div class="w-9 h-9 rounded-lg bg-emerald-600 text-white font-bold text-xs flex items-center justify-center shrink-0">PDF</div>
                  <div class="min-w-0">
                    <div class="text-xs font-bold truncate">document_report.pdf</div>
                    <div class="text-[10.5px] opacity-65 truncate font-mono">{{ stateObj.media.url || 'file_id' }}</div>
                  </div>
                </div>
                <template v-else>
                  <img
                    :src="stateObj.media.url || PRESET_BANNERS[0]!.url"
                    alt="media"
                    class="w-full h-36 object-cover transition duration-200"
                    :class="stateObj.media.hasSpoiler && !isMediaRevealed ? 'blur-xl scale-105' : ''"
                  />
                  <div
                    v-if="stateObj.media.type === 'video' && (!stateObj.media.hasSpoiler || isMediaRevealed)"
                    class="absolute inset-0 flex items-center justify-center bg-black/25"
                  >
                    <span class="w-10 h-10 rounded-full bg-black/65 text-white text-sm flex items-center justify-center pl-0.5">▶</span>
                  </div>
                  <div
                    v-if="stateObj.media.hasSpoiler && !isMediaRevealed"
                    class="absolute inset-0 flex items-center justify-center"
                  >
                    <span class="px-3 py-1 rounded-full bg-black/65 text-white text-xs font-semibold">👁 Показать медиа</span>
                  </div>
                </template>
              </div>

              <!-- Текст сообщения -->
              <div
                class="px-3.5 pt-3 pb-1.5 text-[13px] leading-relaxed"
                @click="handleBubbleClick"
                v-html="compiledHtml"
              />

              <!-- Медиа ПОД текстом -->
              <div
                v-if="stateObj.media.type !== 'none' && stateObj.media.showCaptionAboveMedia"
                class="relative cursor-pointer overflow-hidden mt-1"
                :class="stateObj.media.type === 'document' ? 'px-3.5 pb-1' : 'bg-slate-900'"
                @click="isMediaRevealed = !isMediaRevealed"
              >
                <div
                  v-if="stateObj.media.type === 'document'"
                  class="p-2.5 rounded-xl border flex items-center gap-2.5"
                  :class="isDark ? 'bg-slate-900/70 border-slate-700' : 'bg-slate-50 border-slate-200'"
                >
                  <div class="w-9 h-9 rounded-lg bg-emerald-600 text-white font-bold text-xs flex items-center justify-center shrink-0">PDF</div>
                  <div class="min-w-0">
                    <div class="text-xs font-bold truncate">document_report.pdf</div>
                    <div class="text-[10.5px] opacity-65 truncate font-mono">{{ stateObj.media.url || 'file_id' }}</div>
                  </div>
                </div>
                <template v-else>
                  <img
                    :src="stateObj.media.url || PRESET_BANNERS[0]!.url"
                    alt="media"
                    class="w-full h-36 object-cover transition duration-200"
                    :class="stateObj.media.hasSpoiler && !isMediaRevealed ? 'blur-xl scale-105' : ''"
                  />
                  <div
                    v-if="stateObj.media.type === 'video' && (!stateObj.media.hasSpoiler || isMediaRevealed)"
                    class="absolute inset-0 flex items-center justify-center bg-black/25"
                  >
                    <span class="w-10 h-10 rounded-full bg-black/65 text-white text-sm flex items-center justify-center pl-0.5">▶</span>
                  </div>
                  <div
                    v-if="stateObj.media.hasSpoiler && !isMediaRevealed"
                    class="absolute inset-0 flex items-center justify-center"
                  >
                    <span class="px-3 py-1 rounded-full bg-black/65 text-white text-xs font-semibold">👁 Показать медиа</span>
                  </div>
                </template>
              </div>

              <!-- Превью ссылки ПОД текстом -->
              <div
                v-if="stateObj.linkPreview.mode !== 'disabled' && !stateObj.linkPreview.showAboveText"
                class="mx-3.5 my-1.5 pl-2.5 py-1.5 pr-2 rounded-r-lg border-l-4 border-emerald-500 bg-emerald-500/10 text-xs space-y-1"
              >
                <div class="font-bold text-emerald-500 text-[11px]">Documentation</div>
                <div class="truncate text-[11px] opacity-80">{{ stateObj.linkPreview.url || 'https://docs.example.com' }}</div>
                <div v-if="stateObj.linkPreview.mode === 'large'" class="h-16 rounded-lg bg-gradient-to-r from-emerald-700/80 to-slate-900/90 flex items-center justify-center text-[10.5px] text-white/85 font-semibold mt-1">
                  Крупная карточка ссылки (prefer_large_media)
                </div>
              </div>

              <div class="px-3.5 pb-2 pt-0.5 flex items-center justify-end gap-1.5 text-[10px] opacity-55 select-none">
                <span v-if="activeEffect">{{ activeEffect.emoji }}</span>
                <span v-if="stateObj.delivery.deliveryMode === 'edit'">изменено</span>
                <span>21:45</span>
              </div>
            </div>

            <div v-if="visibleRows.length > 0" class="mt-1.5 space-y-1">
              <div
                v-for="(row, rIdx) in visibleRows"
                :key="rIdx"
                class="grid gap-1"
                :style="{ gridTemplateColumns: 'repeat(' + row.length + ', minmax(0, 1fr))' }"
              >
                <button
                  v-for="btn in row"
                  :key="btn.id"
                  type="button"
                  class="py-2 px-2.5 rounded-xl text-xs font-semibold shadow-2xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                  :class="{
                    'bg-blue-600/95 hover:bg-blue-600 text-white': btn.style === 'primary',
                    'bg-emerald-600/95 hover:bg-emerald-600 text-white': btn.style === 'success',
                    'bg-rose-600/95 hover:bg-rose-600 text-white': btn.style === 'danger',
                    'bg-slate-800/90 hover:bg-slate-700 text-slate-100': btn.style === 'default' && isDark,
                    'bg-white/90 hover:bg-white text-slate-800': btn.style === 'default' && !isDark,
                  }"
                  @click="handleInlineBtnClick(btn)"
                >
                  <span v-if="resolveBtnIcon(btn)" class="text-[11px]">{{ resolveBtnIcon(btn) }}</span>
                  <span class="truncate">{{ interpolatePlain(btn.text, store.sandboxVars.value, store.loopVars.value) }}</span>
                  <span v-if="btn.actionType === 'url'" class="text-[10px] opacity-75">↗</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- ТАБ 2: ПЕСОЧНИЦА ЦИКЛОВ WALLETS[] И ОДИНОЧНЫХ ПЕРЕМЕННЫХ -->
    <div v-else-if="rightTab === 'vars'" class="flex-1 p-3.5 overflow-y-auto space-y-3 text-xs">
      <div class="bg-white rounded-2xl border border-indigo-200 p-3.5 space-y-3">
        <div class="flex items-center justify-between">
          <span class="font-bold text-indigo-950 inline-flex items-center gap-1.5">
            <span>🔁 Списки объектов (переменные-циклы)</span>
            <InfoTooltip title="Тестирование {{#each}}" text="Добавляйте или удаляйте элементы массива — таблица в превью перестроится мгновенно." />
          </span>
        </div>

        <div v-for="(cfg, lKey) in store.loopVars.value" :key="lKey" class="p-3 rounded-xl bg-indigo-50/40 border border-indigo-100 space-y-2">
          <div class="flex items-center justify-between">
            <span class="font-bold text-indigo-900">{{ cfg.label }} <code class="font-mono text-[11px]">{{ lKey }}[{{ cfg.items.length }}]</code></span>
            <button type="button" class="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer" @click="addLoopRow(String(lKey))">
              + Элемент
            </button>
          </div>
          <div v-for="(itemObj, idx) in cfg.items" :key="idx" class="p-2 rounded-xl bg-white border border-slate-200 space-y-1.5">
            <div class="flex items-center justify-between text-[10.5px] font-bold text-slate-500">
              <span>Элемент #{{ idx + 1 }}</span>
              <button type="button" class="text-rose-600 hover:underline cursor-pointer" @click="cfg.items.splice(idx, 1)">Удалить</button>
            </div>
            <div class="grid grid-cols-3 gap-1.5">
              <div v-for="f in cfg.fields" :key="f">
                <label class="block font-mono text-[10px] text-slate-400">{{ '{' + f + '}' }}</label>
                <input v-model="itemObj[f]" class="w-full px-2 py-1 rounded border border-slate-200 font-mono text-[11px]" />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-2.5">
        <div class="font-bold text-slate-900">Одиночные переменные шаблона</div>
        <div v-for="vKey in editableScalarKeys" :key="vKey" class="grid grid-cols-12 gap-2 items-center">
          <code class="col-span-5 px-2 py-1 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-mono text-[11px] truncate">
            {{ '{' + vKey + '}' }}
          </code>
          <div v-if="isBoolHideKey(vKey)" class="col-span-7 grid grid-cols-2 gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[11px] font-semibold">
            <button
              type="button"
              class="py-1 rounded cursor-pointer"
              :class="store.sandboxVars.value[vKey] !== 'true' ? 'bg-white text-emerald-700 shadow-2xs' : 'text-slate-500'"
              @click="store.sandboxVars.value[vKey] = 'false'"
            >
              false (видима)
            </button>
            <button
              type="button"
              class="py-1 rounded cursor-pointer"
              :class="store.sandboxVars.value[vKey] === 'true' ? 'bg-amber-600 text-white shadow-2xs' : 'text-slate-500'"
              @click="store.sandboxVars.value[vKey] = 'true'"
            >
              true (скрыта)
            </button>
          </div>
          <input
            v-else
            v-model="store.sandboxVars.value[vKey]"
            placeholder="Пусто (проверка {{#if}})"
            class="col-span-7 px-2.5 py-1 rounded-lg border border-slate-200 font-mono"
          />
        </div>
      </div>
    </div>

    <!-- ТАБ 3: JSON-КОНТРАКТ -->
    <div v-else class="flex-1 p-3.5 overflow-y-auto flex flex-col gap-2.5 text-xs">
      <div class="bg-white rounded-xl border border-slate-200 p-2 flex items-center justify-between gap-2">
        <div class="inline-flex gap-1">
          <button
            type="button"
            class="px-2.5 py-1 rounded-lg font-semibold cursor-pointer"
            :class="jsonMode === 'service' ? 'bg-slate-900 text-white' : 'text-slate-600'"
            @click="jsonMode = 'service'"
          >
            POST /v1/notify/send
          </button>
          <button
            type="button"
            class="px-2.5 py-1 rounded-lg font-semibold cursor-pointer"
            :class="jsonMode === 'tg' ? 'bg-slate-900 text-white' : 'text-slate-600'"
            @click="jsonMode = 'tg'"
          >
            Bot API 2026
          </button>
        </div>
        <button type="button" class="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold cursor-pointer" @click="copyJson">
          ❐ Копировать
        </button>
      </div>
      <pre class="flex-1 bg-slate-900 text-slate-100 p-3.5 rounded-2xl font-mono text-[11px] leading-relaxed overflow-auto">{{ compiledJson }}</pre>
    </div>
  </div>
</template>
