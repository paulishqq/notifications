<script setup lang="ts">
/**
 * @component RichTextTab
 * Монолитный «единый лист» редактирования текста фазы state (HTML + Rich UI V2.6).
 *
 * Архитектура блока:
 * - Полоса 1: 15 продуктовых локалей + Fallback (ENG/RU) + копирование/очистка перевода.
 * - Полоса 2: HTML-форматирование и кнопки визуальных конструкторов (Иконки, Таблица, Пилюля, Сниппеты).
 * - Центр: textarea со всплывающими поповерами конструкторов поверх поля (высота редактора не прыгает).
 * - Полоса 3: скалярные чипы {var}, добавление своей переменной и поповер списочных циклов {{#each}}.
 * - Подвал: живой UX-линтер V2.6 с кнопкой авто-исправления и счётчик символов (4096 / 1024 с медиа).
 */
import { computed, nextTick, reactive, ref, useTemplateRef } from 'vue'
import { useDebouncedValue } from '../composables/useDebouncedValue'
import { useNotificationsStore } from '../composables/useNotificationsStore'
import { CUSTOM_ICONS, PRODUCT_LOCALES } from '../constants'
import type { ButtonStyle, LocaleCode, NotificationTemplate, TemplateStateItem } from '../types'
import { extractTemplateVariables } from '../utils/payloadCompiler'
import { escapeAttr } from '../utils/richParser'
import { autoFixRichText, countTelegramChars, getUtf8Bytes, lintStateItem } from '../utils/uxLinter'
import InfoTooltip from './InfoTooltip.vue'

const props = defineProps<{
  template: NotificationTemplate
  stateObj: TemplateStateItem
  activeLocale: LocaleCode
}>()

const emit = defineEmits<{
  'update:activeLocale': [code: LocaleCode]
  addCustomVar: [varName: string]
}>()

const store = useNotificationsStore()
const textareaRef = useTemplateRef<HTMLTextAreaElement>('editorTextarea')

const isLangMenuOpen = ref(false)
const activeDrawer = ref<'' | 'icons' | 'table' | 'pill' | 'snippets' | 'loops'>('')
const isEditingLoop = ref(false)
const iconCategory = ref<'all' | 'ui' | 'network' | 'scanner'>('ui')
const customVarInput = ref('')

const tableBuilder = reactive<{
  kind: 'table_striped' | 'table' | 'table_borderless'
  rows: Array<{ left: string; right: string; bold: boolean; pillType: '' | 'copy' | 'pill_cb' | 'pill_url'; pillTarget: string }>
}>({
  kind: 'table_striped',
  rows: [
    { left: 'Сумма', right: '{amount} {token}', bold: true, pillType: '', pillTarget: '' },
    { left: 'Кошелёк', right: '{wallet_name}', bold: true, pillType: '', pillTarget: '' },
    { left: 'Хэш', right: '{tx_short}', bold: false, pillType: 'copy', pillTarget: '{tx_hash}' },
  ],
})

const pillBuilder = reactive<{
  tag: 'copy' | 'pill_cb' | 'pill_url' | 'pill_siq'
  style: ButtonStyle
  iconSlot: number
  label: string
  target: string
}>({
  tag: 'copy',
  style: 'primary',
  iconSlot: 77,
  label: '{tx_short}',
  target: '{tx_hash}',
})

const loopDraft = reactive<{
  origKey: string | null
  key: string
  label: string
  fields: string[]
  newField: string
}>({
  origKey: null,
  key: 'wallets',
  label: 'Кошельки',
  fields: ['address', 'amount', 'currency'],
  newField: '',
})

const SNIPPETS: Array<{ label: string; code: string }> = [
  {
    label: '📌 Шапка + пилюля «Инструкция ↗»',
    code: '@@ICO_18@@ <b>Заголовок уведомления</b> <pill_url url="https://docs.example.com" style="primary" icon="12">Инструкция ↗</pill_url>\n@@ICO_73@@ <b>статус обновлён</b>',
  },
  {
    label: '↳ Двухстрочный статус (#73)',
    code: '@@ICO_73@@ <b>подтверждено в сети</b>',
  },
  {
    label: '⚠️ Канонический блок «Важно»',
    code: '⚠️ <b>Важно:</b> <i>Проверьте реквизиты сети перед подтверждением операции.</i>',
  },
  {
    label: '▾ Шторка <details> «Показать...»',
    code: '<details><summary><b>Показать подробности расчёта</b></summary>Сетевая комиссия: <b>0,00 TRX</b> (скидка 3%)</details>',
  },
  {
    label: '🔀 Условие {{#if tx_hash}}...{{/if}}',
    code: '{{#if tx_hash}}\nХэш: <copy full="{tx_hash}" style="default" icon="77">{tx_short}</copy>\n{{/if}}',
  },
  {
    label: '🛡 Неразрывная защита тикера \u2060',
    code: '{amount}\u2060 {token}',
  },
]

const currentText = computed({
  get: () => props.stateObj.texts[props.activeLocale] ?? '',
  set: (val: string) => {
      props.stateObj.texts[props.activeLocale] = val
  },
})

const filledLocalesCount = computed(
  () => PRODUCT_LOCALES.filter((l) => Boolean(props.stateObj.texts[l.code]?.trim())).length,
)

const visibleQuickLocales = computed<LocaleCode[]>(() => {
  const base: LocaleCode[] = ['RU', 'ENG']
  if (props.activeLocale !== 'RU' && props.activeLocale !== 'ENG') {
    base.push(props.activeLocale)
  }
  return base
})

const filteredIcons = computed(() =>
  iconCategory.value === 'all'
    ? CUSTOM_ICONS
    : CUSTOM_ICONS.filter((i) => i.category === iconCategory.value),
)

const scalarVariables = computed(() =>
  extractTemplateVariables(props.template, store.loopVars.value),
)

const loopCount = computed(() => Object.keys(store.loopVars.value).length)
const hasLoopInText = computed(() => currentText.value.includes('{{#each '))

const charCount = computed(() => countTelegramChars(currentText.value))
const maxChars = computed(() => (props.stateObj.media.type === 'none' ? 4096 : 1024))
const pillCallbackBytes = computed(() => getUtf8Bytes(pillBuilder.target))

const debouncedTextTrigger = useDebouncedValue(() => currentText.value, 150)
const linterIssues = computed(() => {
  void debouncedTextTrigger.value
  return lintStateItem(props.stateObj, props.activeLocale)
})
const hasFixableIssues = computed(() => linterIssues.value.some((i) => i.fixable))

function toggleDrawer(name: typeof activeDrawer.value): void {
  isLangMenuOpen.value = false
  if (name !== 'loops') isEditingLoop.value = false
  activeDrawer.value = activeDrawer.value === name ? '' : name
}

function closeAllDrawers(): void {
  activeDrawer.value = ''
  isEditingLoop.value = false
  isLangMenuOpen.value = false
}

function wrapSelection(before: string, after: string): void {
  const el = textareaRef.value
  const src = currentText.value
  if (!el) {
    currentText.value = src + before + 'текст' + after
    return
  }
  const start = el.selectionStart ?? src.length
  const end = el.selectionEnd ?? src.length
  const selected = src.slice(start, end) || 'текст'
  currentText.value = src.slice(0, start) + before + selected + after + src.slice(end)
  void nextTick(() => {
    el.focus()
    el.setSelectionRange(start + before.length, start + before.length + selected.length)
  })
}

function insertAtCursor(snippet: string): void {
  const el = textareaRef.value
  const src = currentText.value
  if (!el) {
    currentText.value = src + snippet
    return
  }
  const start = el.selectionStart ?? src.length
  const end = el.selectionEnd ?? src.length
  currentText.value = src.slice(0, start) + snippet + src.slice(end)
  const pos = start + snippet.length
  void nextTick(() => {
    el.focus()
    el.setSelectionRange(pos, pos)
  })
}

function fillEmptyLocalesFromEngOrRu(): void {
  const donor = props.stateObj.texts.ENG?.trim()
    ? props.stateObj.texts.ENG
    : (props.stateObj.texts.RU ?? '')
  if (!donor) return
  for (const loc of PRODUCT_LOCALES) {
    if (!props.stateObj.texts[loc.code]?.trim()) {
      props.stateObj.texts[loc.code] = donor
    }
  }
  isLangMenuOpen.value = false
  store.showToast('✨ Все 15 языковых слотов заполнены для state=' + props.stateObj.state)
}

function copyFromRuOrEng(): void {
  const sourceCode: LocaleCode = props.activeLocale === 'RU' ? 'ENG' : 'RU'
  const donor = props.stateObj.texts[sourceCode] ?? ''
  if (!donor) return
  currentText.value = donor
  store.showToast('🪄 Скопирована разметка из ' + sourceCode)
}

function clearActiveLocale(): void {
  if (props.activeLocale === 'RU') return
  delete props.stateObj.texts[props.activeLocale]
  store.showToast('Перевод ' + props.activeLocale + ' очищен (будет применён Fallback)')
}

function submitCustomVar(): void {
  const clean = customVarInput.value.replace(/[^a-zA-Z0-9_]/g, '').trim()
  if (!clean) return
  emit('addCustomVar', clean)
  if (!(clean in store.sandboxVars.value)) {
    store.sandboxVars.value[clean] = 'тест_' + clean
  }
  insertAtCursor('{' + clean + '}')
  customVarInput.value = ''
}

function insertBuiltTable(): void {
  const body = tableBuilder.rows
    .map((r) => {
      const val = r.bold ? '<b>' + r.right + '</b>' : r.right
      let rightCell = val
      if (r.pillType === 'copy') {
        rightCell = '<copy full="' + escapeAttr(r.pillTarget || '{tx_hash}') + '" style="default" icon="77">' + r.right + '</copy>'
      } else if (r.pillType === 'pill_cb') {
        rightCell = '<pill_cb data="' + escapeAttr(r.pillTarget || 'act:open') + '" style="primary" icon="29">' + r.right + '</pill_cb>'
      } else if (r.pillType === 'pill_url') {
        rightCell = '<pill_url url="' + escapeAttr(r.pillTarget || 'https://docs.example.com') + '" style="primary" icon="12">' + r.right + '</pill_url>'
      }
      return '<tr><td>' + r.left + '</td><td_right>' + rightCell + '</td_right></tr>'
    })
    .join('\n')

  insertAtCursor('\n<' + tableBuilder.kind + '>\n' + body + '\n</' + tableBuilder.kind + '>\n')
  activeDrawer.value = ''
}

function insertBuiltPill(): void {
  const attrName =
    pillBuilder.tag === 'copy'
      ? 'full'
      : pillBuilder.tag === 'pill_cb'
        ? 'data'
        : pillBuilder.tag === 'pill_url'
          ? 'url'
          : 'query'
  const iconPart = pillBuilder.iconSlot > 0 ? ' icon="' + pillBuilder.iconSlot + '"' : ''
  const code =
    '<' +
    pillBuilder.tag +
    ' ' +
    attrName +
    '="' +
    escapeAttr(pillBuilder.target) +
    '" style="' +
    pillBuilder.style +
    '"' +
    iconPart +
    '>' +
    pillBuilder.label +
    '</' +
    pillBuilder.tag +
    '>'
  insertAtCursor(code)
  activeDrawer.value = ''
}

function guessSampleVal(field: string, idx: number): string {
  const f = field.toLowerCase()
  if (f.includes('addr') || f.includes('wallet')) return ['TUMY...9a2K', 'TR7N...4x1P', 'UQBk...8m0Q'][idx % 3]!
  if (f.includes('amount') || f.includes('sum')) return ['1 250,00', '48 500,00', '310,40'][idx % 3]!
  if (f.includes('curr') || f.includes('tok')) return ['USDT', 'TRX', 'TON'][idx % 3]!
  return field + '_' + (idx + 1)
}

function openLoopBuilder(editKey: string | null): void {
  if (editKey && store.loopVars.value[editKey]) {
    const existing = store.loopVars.value[editKey]!
    loopDraft.origKey = editKey
    loopDraft.key = existing.key
    loopDraft.label = existing.label
    loopDraft.fields = [...existing.fields]
  } else {
    loopDraft.origKey = null
    loopDraft.key = store.loopVars.value.wallets ? 'payouts' : 'wallets'
    loopDraft.label = store.loopVars.value.wallets ? 'Выплаты' : 'Кошельки'
    loopDraft.fields = ['address', 'amount', 'currency']
  }
  loopDraft.newField = ''
  activeDrawer.value = 'loops'
  isEditingLoop.value = true
}

function addLoopField(): void {
  const clean = loopDraft.newField.replace(/[^a-zA-Z0-9_]/g, '').trim()
  if (!clean) return
  if (!loopDraft.fields.includes(clean)) loopDraft.fields.push(clean)
  loopDraft.newField = ''
}

function removeLoopField(idx: number): void {
  if (loopDraft.fields.length > 1) loopDraft.fields.splice(idx, 1)
}

function deleteLoopVar(lKey: string): void {
  delete store.loopVars.value[lKey]
  isEditingLoop.value = false
}

function saveLoopVar(insertMode: '' | 'table' | 'list'): void {
  const cleanKey = loopDraft.key.replace(/[^a-zA-Z0-9_]/g, '').trim()
  if (!cleanKey) return
  if (cleanKey !== loopDraft.origKey && store.loopVars.value[cleanKey]) {
    store.showToast('⚠️ Цикл с ключом «' + cleanKey + '» уже существует')
    return
  }
  const prevItems =
    loopDraft.origKey && store.loopVars.value[loopDraft.origKey]
      ? store.loopVars.value[loopDraft.origKey]!.items
      : null
  if (loopDraft.origKey && loopDraft.origKey !== cleanKey) {
    delete store.loopVars.value[loopDraft.origKey]
  }

  const builtItems = (prevItems && prevItems.length > 0 ? prevItems : [{}, {}]).map((oldObj, idx) => {
    const row: Record<string, string> = {}
    for (const f of loopDraft.fields) {
      row[f] = oldObj[f] ?? guessSampleVal(f, idx)
    }
    return row
  })

  store.loopVars.value[cleanKey] = {
    key: cleanKey,
    label: loopDraft.label.trim() || cleanKey,
    fields: [...loopDraft.fields],
    items: builtItems,
  }
  isEditingLoop.value = false
  if (insertMode) {
    insertLoopBlock(cleanKey, insertMode)
    activeDrawer.value = ''
  }
}

function insertLoopBlock(lKey: string, mode: 'table' | 'list'): void {
  const cfg = store.loopVars.value[lKey]
  if (!cfg) return
  const fAddr = cfg.fields.find((x) => /addr|wallet|hash|id/i.test(x)) ?? cfg.fields[0] ?? 'address'
  const fAmt = cfg.fields.find((x) => /amount|sum|val/i.test(x)) ?? cfg.fields[1] ?? ''
  const fCur = cfg.fields.find((x) => /curr|tok|coin/i.test(x)) ?? cfg.fields[2] ?? ''
  const rightExpr = [fAmt ? '{' + fAmt + '}' : '', fCur ? '{' + fCur + '}' : ''].filter(Boolean).join(' ') || ('{' + fAddr + '}')

  const el = textareaRef.value
  const pos = el?.selectionStart ?? currentText.value.length
  const before = currentText.value.slice(0, pos)
  const openTbl = (before.match(/<(table_striped|table_borderless|table)>/gi) ?? []).length
  const closeTbl = (before.match(/<\/(table_striped|table_borderless|table)>/gi) ?? []).length
  const insideTable = openTbl > closeTbl

  if (mode === 'table') {
    const rowCode =
      '{{#each ' +
      lKey +
      '}}\n<tr><td>{#}. <copy full="{' +
      fAddr +
      '}" style="default" icon="77">{' +
      fAddr +
      '}</copy></td><td_right><b>' +
      rightExpr +
      '</b></td_right></tr>\n{{/each}}'
    insertAtCursor(insideTable ? '\n' + rowCode + '\n' : '\n<table_striped>\n' + rowCode + '\n</table_striped>\n')
  } else {
    insertAtCursor(
      '\n{{#each ' +
        lKey +
        '}}\n{#}. <copy full="{' +
        fAddr +
        '}" style="default" icon="77">{' +
        fAddr +
        '}</copy> — <b>' +
        rightExpr +
        '</b>\n{{/each}}\n',
    )
  }
  activeDrawer.value = ''
}

function handleAutoFix(): void {
  currentText.value = autoFixRichText(currentText.value)
  store.showToast('🪄 Текст автоматически исправлен по редполитике V2.6')
}
</script>

<template>
  <!-- ЕДИНЫЙ МОНОЛИТНЫЙ ЛИСТ РЕДАКТОРА -->
  <div class="flex-1 min-h-full flex flex-col bg-white rounded-2xl border border-slate-200 shadow-2xs relative">
    <!-- Прозрачная подложка для закрытия любого поповера кликом мимо -->
    <div v-if="activeDrawer !== '' || isLangMenuOpen" class="fixed inset-0 z-20" @click="closeAllDrawers" />

    <!-- ПОЛОСА 1: ЯЗЫКИ И FALLBACK -->
    <div class="px-3.5 py-2 bg-slate-50/90 border-b border-slate-200/80 rounded-t-2xl flex flex-wrap items-center justify-between gap-2 relative z-30">
      <div class="flex items-center gap-1.5 flex-wrap">
        <button
          v-for="code in visibleQuickLocales"
          :key="code"
          type="button"
          class="px-2.5 py-1 rounded-lg text-xs font-bold border inline-flex items-center gap-1.5 transition cursor-pointer"
          :class="
            activeLocale === code
              ? 'bg-emerald-600 text-white border-emerald-700 shadow-2xs'
              : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
          "
          @click="emit('update:activeLocale', code)"
        >
          <span>{{ code }}</span>
          <span
            class="text-[10px]"
            :class="stateObj.texts[code]?.trim() ? (activeLocale === code ? 'text-white' : 'text-emerald-600') : 'opacity-40'"
          >
            {{ stateObj.texts[code]?.trim() ? '✓' : '○' }}
          </span>
        </button>

        <div class="relative">
          <button
            type="button"
            class="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
            @click.stop="isLangMenuOpen = !isLangMenuOpen; activeDrawer = ''"
          >
            <span>🌐 Все ({{ filledLocalesCount }}/15)</span>
            <span class="text-[10px] text-slate-400">▾</span>
          </button>

          <div
            v-if="isLangMenuOpen"
            class="absolute left-0 top-9 z-40 w-80 sm:w-96 bg-white border border-slate-200 rounded-2xl shadow-2xl p-3 space-y-2.5"
            @click.stop
          >
            <div class="flex items-center justify-between border-b border-slate-100 pb-2">
              <span class="text-xs font-bold text-slate-900">15 локалей продукта</span>
              <button
                type="button"
                class="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                @click="fillEmptyLocalesFromEngOrRu"
              >
                ✨ Заполнить пустые из ENG
              </button>
            </div>
            <div class="grid grid-cols-3 gap-1.5 max-h-60 overflow-y-auto">
              <button
                v-for="loc in PRODUCT_LOCALES"
                :key="loc.code"
                type="button"
                class="p-2 rounded-xl border text-left text-xs flex items-center justify-between transition cursor-pointer"
                :class="
                  activeLocale === loc.code
                    ? 'border-emerald-500 bg-emerald-50 font-bold text-emerald-900'
                    : stateObj.texts[loc.code]?.trim()
                      ? 'border-slate-200 bg-white hover:border-emerald-300 text-slate-800'
                      : 'border-dashed border-slate-200 bg-slate-50/70 text-slate-400 hover:bg-white'
                "
                @click="emit('update:activeLocale', loc.code); isLangMenuOpen = false"
              >
                <div class="min-w-0">
                  <div class="font-bold text-[11px]">{{ loc.code }}</div>
                  <div class="text-[10px] truncate opacity-80">{{ loc.label }}</div>
                </div>
                <span
                  class="w-2 h-2 rounded-full shrink-0"
                  :class="stateObj.texts[loc.code]?.trim() ? 'bg-emerald-500' : 'bg-slate-300'"
                />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div class="flex items-center gap-1.5 flex-wrap">
        <button
          v-if="activeLocale !== 'RU' && stateObj.texts[activeLocale]?.trim()"
          type="button"
          class="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-[11px] font-semibold cursor-pointer"
          @click="clearActiveLocale"
        >
          Очистить
        </button>

        <button
          type="button"
          class="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-semibold cursor-pointer"
          @click="copyFromRuOrEng"
        >
          🪄 Копия с {{ activeLocale === 'RU' ? 'ENG' : 'RU' }}
        </button>

        <span class="text-[11px] text-slate-500 inline-flex items-center gap-1">
          <span>Fallback:</span>
          <select
            v-model="template.fallbackLocale"
            class="px-1.5 py-0.5 rounded-lg border border-slate-200 bg-white text-[11px] font-bold text-slate-700"
          >
            <option value="ENG">ENG</option>
            <option value="RU">RU</option>
          </select>
          <InfoTooltip
            title="Резервный язык (Fallback)"
            text="Если у клиента в Telegram выбран язык, для которого перевод в данном state ещё пуст, сервис автоматически отправит сообщение на резервном языке."
          />
        </span>
      </div>
    </div>

    <!-- ПОЛОСА 2: КОМПАКТНЫЙ ЕДИНЫЙ ТУЛБАР HTML + КОНСТРУКТОРЫ V2.6 -->
    <div class="px-3 py-1.5 bg-white border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-1.5 text-xs relative z-30">
      <div class="flex flex-wrap items-center gap-0.5">
        <button type="button" class="px-2 py-1 rounded-lg hover:bg-slate-100 font-bold text-slate-800 cursor-pointer" @click="wrapSelection('<b>', '</b>')">B</button>
        <button type="button" class="px-2 py-1 rounded-lg hover:bg-slate-100 italic font-serif text-slate-800 cursor-pointer" @click="wrapSelection('<i>', '</i>')">I</button>
        <button type="button" class="px-2 py-1 rounded-lg hover:bg-slate-100 underline text-slate-800 cursor-pointer" @click="wrapSelection('<u>', '</u>')">U</button>
        <button type="button" class="px-2 py-1 rounded-lg hover:bg-slate-100 font-mono text-[11px] text-slate-700 cursor-pointer" @click="wrapSelection('<code>', '</code>')">Code</button>
        <button type="button" class="px-2 py-1 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer" @click="wrapSelection('<a href=&quot;https://docs.example.com&quot;>', '</a>')">🔗</button>
        <button type="button" class="px-2 py-1 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer" @click="wrapSelection('<tg-spoiler>', '</tg-spoiler>')">▒▒ Спойлер</button>
        <button type="button" class="px-2 py-1 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer" @click="wrapSelection('<blockquote>', '</blockquote>')">❝</button>
        <button type="button" class="px-2 py-1 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer" @click="wrapSelection('<blockquote expandable>', '</blockquote>')">❝▾</button>
        <InfoTooltip
          title="Форматирование Telegram HTML"
          text="Выделите фрагмент текста и нажмите кнопку: жирный, курсив, подчёркнутый, моноширинный код, ссылка, спойлер, обычная или сворачиваемая цитата."
        />
      </div>

      <div class="flex flex-wrap items-center gap-1">
        <button
          type="button"
          class="px-2 py-1 rounded-lg border font-semibold transition cursor-pointer text-[11.5px]"
          :class="activeDrawer === 'icons' ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'"
          @click.stop="toggleDrawer('icons')"
        >
          🎨 Иконка
        </button>
        <button
          type="button"
          class="px-2 py-1 rounded-lg border font-semibold transition cursor-pointer text-[11.5px]"
          :class="activeDrawer === 'table' ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'"
          @click.stop="toggleDrawer('table')"
        >
          📊 Таблица
        </button>
        <button
          type="button"
          class="px-2 py-1 rounded-lg border font-semibold transition cursor-pointer text-[11.5px]"
          :class="activeDrawer === 'pill' ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'"
          @click.stop="toggleDrawer('pill')"
        >
          💊 Пилюля
        </button>
        <button
          type="button"
          class="px-2 py-1 rounded-lg border font-semibold transition cursor-pointer text-[11.5px]"
          :class="activeDrawer === 'snippets' ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'"
          @click.stop="toggleDrawer('snippets')"
        >
          ⚡ Сниппеты
        </button>
      </div>
    </div>

    <!-- ЦЕНТР ЛИСТА: ПРОСТОРНОЕ ПОЛЕ РЕДАКТИРОВАНИЯ + ВСПЛЫВАЮЩИЕ КОНСТРУКТОРЫ ПОВЕРХ -->
    <div class="relative flex-1 min-h-[260px] flex flex-col">
      <!-- Всплывающий поповер 1: Палитра кастом-иконок -->
      <div v-if="activeDrawer === 'icons'" class="absolute left-2.5 right-2.5 top-2 z-30 p-3.5 rounded-2xl bg-white border border-slate-300 shadow-2xl space-y-2.5 text-xs" @click.stop>
        <div class="flex items-center justify-between flex-wrap gap-2">
          <div class="flex gap-1 flex-wrap">
            <button
              v-for="cat in ([['ui', 'UI-слоты'], ['network', 'Сети и токены'], ['scanner', 'Сканеры'], ['all', 'Все']] as const)"
              :key="cat[0]"
              type="button"
              class="px-2.5 py-1 rounded-lg font-semibold cursor-pointer"
              :class="iconCategory === cat[0] ? 'bg-slate-900 text-white' : 'bg-slate-50 border border-slate-200 text-slate-600'"
              @click="iconCategory = cat[0]"
            >
              {{ cat[1] }}
            </button>
          </div>
          <button type="button" class="text-slate-400 hover:text-slate-700 cursor-pointer" @click="activeDrawer = ''">✕</button>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-1.5 max-h-52 overflow-y-auto">
          <button
            v-for="ico in filteredIcons"
            :key="ico.slot"
            type="button"
            class="p-2 rounded-xl bg-slate-50/70 border border-slate-200 hover:border-emerald-500 hover:bg-white flex items-center gap-2 text-left cursor-pointer"
            @click="insertAtCursor('@@ICO_' + ico.slot + '@@'); activeDrawer = ''"
          >
            <span class="px-1.5 py-0.5 rounded text-[11px] font-bold" :style="{ backgroundColor: ico.color + '18', color: ico.color }">
              {{ ico.shortBadge }}
            </span>
            <div class="min-w-0">
              <div class="font-semibold text-[11px] truncate">{{ ico.label }}</div>
              <div class="font-mono text-[9.5px] text-slate-400">#{{ ico.slot }}</div>
            </div>
          </button>
        </div>
      </div>

      <!-- Всплывающий поповер 2: Построитель таблицы V2.6 -->
      <div v-else-if="activeDrawer === 'table'" class="absolute left-2.5 right-2.5 top-2 z-30 p-3.5 rounded-2xl bg-white border border-slate-300 shadow-2xl space-y-2.5 text-xs" @click.stop>
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="font-bold text-slate-900">📊 Построитель таблицы:</span>
            <select v-model="tableBuilder.kind" class="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 font-semibold">
              <option value="table_striped">&lt;table_striped&gt; — Зебра V2.6</option>
              <option value="table">&lt;table&gt; — С рамкой (авто-зебра 2×2)</option>
              <option value="table_borderless">&lt;table_borderless&gt; — Компактные метрики</option>
            </select>
          </div>
          <button type="button" class="text-slate-400 hover:text-slate-700 cursor-pointer" @click="activeDrawer = ''">✕</button>
        </div>

        <div class="space-y-1.5 max-h-48 overflow-y-auto">
          <div v-for="(r, idx) in tableBuilder.rows" :key="idx" class="grid grid-cols-12 gap-1.5 items-center">
            <input v-model="r.left" placeholder="Поле слева" class="col-span-3 px-2 py-1 rounded-lg border border-slate-200 bg-white" />
            <input v-model="r.right" placeholder="Значение справа" class="col-span-3 px-2 py-1 rounded-lg border border-slate-200 bg-white font-mono" />
            <label class="col-span-1 flex items-center justify-center gap-1 font-bold text-slate-700 cursor-pointer">
              <input v-model="r.bold" type="checkbox" class="accent-emerald-600" />B
            </label>
            <select v-model="r.pillType" class="col-span-2 px-1.5 py-1 rounded-lg border border-slate-200 bg-white text-[11px]">
              <option value="">Без пилюли</option>
              <option value="copy">❐ &lt;copy&gt;</option>
              <option value="pill_cb">⚡ &lt;pill_cb&gt;</option>
              <option value="pill_url">↗ &lt;pill_url&gt;</option>
            </select>
            <input
              v-model="r.pillTarget"
              :disabled="!r.pillType"
              placeholder="Цель пилюли"
              class="col-span-2 px-2 py-1 rounded-lg border border-slate-200 bg-white font-mono disabled:opacity-40"
            />
            <button
              type="button"
              class="col-span-1 text-slate-400 hover:text-rose-600 cursor-pointer"
              @click="tableBuilder.rows.length > 1 && tableBuilder.rows.splice(idx, 1)"
            >
              ✕
            </button>
          </div>
        </div>

        <div class="flex items-center justify-between pt-1 border-t border-slate-100">
          <button
            type="button"
            class="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 hover:bg-slate-100 font-semibold text-slate-700 cursor-pointer"
            @click="tableBuilder.rows.push({ left: 'Параметр', right: '{value}', bold: true, pillType: '', pillTarget: '' })"
          >
            + Добавить строку
          </button>
          <button
            type="button"
            class="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
            @click="insertBuiltTable"
          >
            Вставить таблицу в текст
          </button>
        </div>
      </div>

      <!-- Всплывающий поповер 3: Пилюля со счётчиком 64 байт -->
      <div v-else-if="activeDrawer === 'pill'" class="absolute left-2.5 right-2.5 top-2 z-30 p-3.5 rounded-2xl bg-white border border-slate-300 shadow-2xl space-y-2.5 text-xs" @click.stop>
        <div class="flex items-center justify-between">
          <span class="font-bold text-slate-900">💊 Конструктор интерактивной пилюли</span>
          <button type="button" class="text-slate-400 hover:text-slate-700 cursor-pointer" @click="activeDrawer = ''">✕</button>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <select v-model="pillBuilder.tag" class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 font-semibold">
            <option value="copy">❐ &lt;copy&gt; Копия</option>
            <option value="pill_cb">⚡ &lt;pill_cb&gt; Callback</option>
            <option value="pill_url">↗ &lt;pill_url&gt; Ссылка</option>
            <option value="pill_siq">↪ &lt;pill_siq&gt; Инлайн</option>
          </select>
          <select v-model="pillBuilder.style" class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 font-semibold">
            <option value="primary">Primary (синяя)</option>
            <option value="default">Default (серая)</option>
            <option value="success">Success (зелёная)</option>
            <option value="danger">Danger (красная)</option>
          </select>
          <select v-model.number="pillBuilder.iconSlot" class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50">
            <option :value="0">Без иконки</option>
            <option v-for="ico in CUSTOM_ICONS" :key="ico.slot" :value="ico.slot">#{{ ico.slot }} {{ ico.shortBadge }} {{ ico.label }}</option>
          </select>
          <input v-model="pillBuilder.label" placeholder="Видимый текст" class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-medium" />
        </div>
        <div class="flex items-center gap-2">
          <div class="flex-1 relative">
            <input v-model="pillBuilder.target" placeholder="Полный хэш / callback_data / HTTPS URL" class="w-full px-2.5 py-1.5 pr-20 rounded-lg border border-slate-200 bg-white font-mono" />
            <span
              v-if="pillBuilder.tag === 'pill_cb'"
              class="absolute right-2.5 top-1/2 -translate-y-1/2 font-mono text-[10px]"
              :class="pillCallbackBytes > 64 ? 'text-rose-600 font-bold' : 'text-slate-400'"
            >
              {{ pillCallbackBytes }}/64 B
            </span>
          </div>
          <button type="button" class="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer" @click="insertBuiltPill">
            Вставить пилюлю
          </button>
        </div>
      </div>

      <!-- Всплывающий поповер 4: Сниппеты V2.6 -->
      <div v-else-if="activeDrawer === 'snippets'" class="absolute left-2.5 right-2.5 top-2 z-30 p-3.5 rounded-2xl bg-white border border-slate-300 shadow-2xl space-y-2 text-xs" @click.stop>
        <div class="flex items-center justify-between">
          <span class="font-bold text-slate-900">⚡ Канонические блоки Rich UI V2.6</span>
          <button type="button" class="text-slate-400 hover:text-slate-700 cursor-pointer" @click="activeDrawer = ''">✕</button>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          <button
            v-for="sn in SNIPPETS"
            :key="sn.label"
            type="button"
            class="p-2 rounded-xl bg-slate-50 border border-slate-200 hover:border-emerald-500 hover:bg-emerald-50/40 text-left font-semibold text-slate-700 cursor-pointer"
            @click="insertAtCursor('\n' + sn.code + '\n'); activeDrawer = ''"
          >
            {{ sn.label }}
          </button>
        </div>
      </div>

      <!-- Главный чистый холст текста -->
      <textarea
        ref="editorTextarea"
        v-model="currentText"
        placeholder="Введите текст уведомления (HTML + Rich UI V2.6)..."
        class="w-full flex-1 min-h-[260px] px-4 py-3.5 font-mono text-[13px] leading-relaxed bg-white text-slate-900 focus:outline-none resize-none"
      />
    </div>

    <!-- ПОЛОСА 3: ПЕРЕМЕННЫЕ + КОМПАКТНАЯ КНОПКА ЦИКЛОВ (ОТКРЫВАЕТ ПОПОВЕР ВВЕРХ) -->
    <div class="px-3.5 py-2 bg-slate-50/80 border-t border-slate-200/80 flex items-center justify-between gap-2 flex-wrap relative z-30">
      <div class="flex items-center gap-1.5 flex-wrap flex-1 min-w-0">
        <span class="text-[11px] font-semibold text-slate-500 inline-flex items-center gap-1">
          <span>Переменные:</span>
          <InfoTooltip
            title="Динамические переменные {var}"
            text="Нажмите на чип, чтобы вставить плейсхолдер в позицию курсора. Вы также можете сразу добавить новую переменную через «+ своя»."
          />
        </span>

        <button
          v-for="vKey in scalarVariables"
          :key="vKey"
          type="button"
          class="px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-mono text-[11px] font-medium transition cursor-pointer"
          @click="insertAtCursor('{' + vKey + '}')"
        >
          {{ '{' + vKey + '}' }}
        </button>

        <div class="inline-flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden">
          <input
            v-model="customVarInput"
            type="text"
            placeholder="+ своя"
            class="w-24 px-2 py-0.5 text-[11px] font-mono bg-transparent focus:outline-none"
            @keydown.enter.prevent="submitCustomVar"
          />
          <button
            type="button"
            class="px-1.5 py-0.5 bg-slate-100 hover:bg-emerald-600 hover:text-white text-xs font-bold text-slate-700 transition cursor-pointer"
            @click="submitCustomVar"
          >
            +
          </button>
        </div>
      </div>

      <!-- Компактная кнопка-триггер переменных-циклов -->
      <button
        type="button"
        class="px-2.5 py-1 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1.5 transition cursor-pointer shrink-0"
        :class="
          activeDrawer === 'loops'
            ? 'bg-indigo-600 text-white border-indigo-700'
            : hasLoopInText
              ? 'bg-indigo-50 text-indigo-800 border-indigo-300 hover:bg-indigo-100'
              : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
        "
        @click.stop="toggleDrawer('loops')"
      >
        <span>🔁 Циклы ({{ loopCount }})</span>
        <span v-if="hasLoopInText" class="w-1.5 h-1.5 rounded-full" :class="activeDrawer === 'loops' ? 'bg-white' : 'bg-indigo-600'" />
      </button>

      <!-- Всплывающий поповер 5: Переменные-циклы и конструктор массива -->
      <div v-if="activeDrawer === 'loops'" class="absolute left-2.5 right-2.5 bottom-11 z-40 p-3.5 rounded-2xl bg-white border border-indigo-300 shadow-2xl space-y-2.5 text-xs" @click.stop>
        <template v-if="!isEditingLoop">
          <div class="flex items-center justify-between gap-2">
            <span class="font-bold text-indigo-950 inline-flex items-center gap-1.5">
              <span>🔁 Списочные переменные-циклы (массивы объектов)</span>
              <InfoTooltip
                title="Списочная переменная-цикл ({{#each wallets}})"
                text="Вставляет повторяющиеся строки по массиву с бэкенда. Доступны поля элемента, номер {#} и счётчик {wallets_count}."
              />
            </span>
            <div class="flex items-center gap-2">
              <button
                type="button"
                class="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold cursor-pointer"
                @click="openLoopBuilder(null)"
              >
                + Создать цикл
              </button>
              <button type="button" class="text-slate-400 hover:text-slate-700 cursor-pointer" @click="activeDrawer = ''">✕</button>
            </div>
          </div>

          <div v-if="loopCount === 0" class="py-4 text-center text-slate-400">Циклов пока нет — нажмите «+ Создать цикл».</div>

          <div class="space-y-2 max-h-48 overflow-y-auto">
            <div
              v-for="(cfg, lKey) in store.loopVars.value"
              :key="lKey"
              class="p-2.5 rounded-xl bg-indigo-50/70 border border-indigo-200 flex flex-wrap items-center gap-1.5"
            >
              <span class="font-bold text-indigo-950">{{ cfg.label }}</span>
              <code class="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 font-mono text-[10.5px]">{{ lKey }}[]</code>
              <button
                type="button"
                class="px-2 py-0.5 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-[10.5px] font-semibold cursor-pointer"
                @click="insertLoopBlock(String(lKey), 'table')"
              >
                + В таблицу &lt;tr&gt;
              </button>
              <button
                type="button"
                class="px-2 py-0.5 rounded-md bg-white hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[10.5px] font-semibold cursor-pointer"
                @click="insertLoopBlock(String(lKey), 'list')"
              >
                + Списком
              </button>
              <span class="text-indigo-300">↳</span>
              <button
                v-for="f in cfg.fields"
                :key="f"
                type="button"
                class="px-1.5 py-0.5 rounded bg-white hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-mono text-[10.5px] cursor-pointer"
                @click="insertAtCursor('{' + f + '}'); activeDrawer = ''"
              >
                {{ '{' + f + '}' }}
              </button>
              <button
                type="button"
                class="px-1.5 py-0.5 rounded bg-white hover:bg-indigo-100 text-slate-600 border border-indigo-200 font-mono text-[10.5px] cursor-pointer"
                @click="insertAtCursor('{#}'); activeDrawer = ''"
              >
                {#}
              </button>
              <button
                type="button"
                class="ml-auto px-1.5 py-0.5 rounded hover:bg-indigo-100 text-indigo-600 cursor-pointer"
                @click="openLoopBuilder(String(lKey))"
              >
                ⚙️
              </button>
            </div>
          </div>
        </template>

        <!-- Режим редактирования/создания цикла внутри того же поповера -->
        <template v-else>
          <div class="flex items-center justify-between">
            <span class="font-bold text-indigo-950">🔁 {{ loopDraft.origKey ? 'Настройка цикла' : 'Новый цикл' }}</span>
            <div class="flex items-center gap-2">
              <button
                v-if="loopDraft.origKey"
                type="button"
                class="text-rose-600 font-semibold hover:underline cursor-pointer"
                @click="deleteLoopVar(loopDraft.origKey)"
              >
                Удалить цикл
              </button>
              <button type="button" class="text-slate-500 hover:text-slate-800 cursor-pointer" @click="isEditingLoop = false">← Назад</button>
            </div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input v-model="loopDraft.key" placeholder="Ключ (wallets)" class="px-2.5 py-1.5 rounded-lg border border-indigo-200 font-mono font-bold text-indigo-800" />
            <input v-model="loopDraft.label" placeholder="Название (Кошельки)" class="px-2.5 py-1.5 rounded-lg border border-slate-200" />
          </div>
          <div class="flex flex-wrap gap-1.5">
            <span
              v-for="(f, fIdx) in loopDraft.fields"
              :key="f"
              class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-50 border border-indigo-200 font-mono text-[11px] font-semibold text-indigo-800"
            >
              <span>{{ '{' + f + '}' }}</span>
              <button type="button" class="text-slate-400 hover:text-rose-600 cursor-pointer" @click="removeLoopField(fIdx)">✕</button>
            </span>
          </div>
          <div class="flex gap-1.5">
            <input v-model="loopDraft.newField" placeholder="Новое поле (network, tx_hash)..." class="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono" @keydown.enter.prevent="addLoopField" />
            <button type="button" class="px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-200 font-semibold cursor-pointer" @click="addLoopField">+ Поле</button>
          </div>
          <div class="flex justify-end gap-2 pt-1">
            <button type="button" class="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold cursor-pointer" @click="saveLoopVar('')">Сохранить</button>
            <button type="button" class="px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold cursor-pointer" @click="saveLoopVar('table')">Сохранить и вставить &lt;tr&gt;</button>
          </div>
        </template>
      </div>
    </div>

    <!-- ПОЛОСА 4 (ПОДВАЛ ЛИСТА): UX-ЛИНТЕР V2.6 + СЧЁТЧИК СИМВОЛОВ -->
    <div
      class="px-3.5 py-2 border-t rounded-b-2xl text-xs transition-colors"
      :class="linterIssues.length === 0 ? 'bg-emerald-50/60 border-emerald-200/80 text-emerald-800' : 'bg-amber-50 border-amber-200 text-amber-950'"
    >
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-2 flex-wrap">
          <span v-if="linterIssues.length === 0" class="font-semibold inline-flex items-center gap-1.5">
            <span>✓ UX-Линтер V2.6 ({{ stateObj.state }}): всё соблюдено</span>
            <InfoTooltip
              title="Автоматический UX-Линтер V2.6"
              text="Контролирует словарь экосистемы, запрет карандаша ✏️ (#29), глагол «Показать» в шторках <summary>, парность циклов {{#each}} / {{#if}} и лимит 64 байта UTF-8."
            />
          </span>
          <template v-else>
            <span class="font-bold text-amber-900">⚠️ UX-Линтер: {{ linterIssues.length }} замеч.</span>
            <button
              v-if="hasFixableIssues"
              type="button"
              class="px-2.5 py-0.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold cursor-pointer"
              @click="handleAutoFix"
            >
              🪄 Авто-исправить
            </button>
          </template>
        </div>

        <span
          class="px-2 py-0.5 rounded-md text-[11px] font-mono border shrink-0"
          :class="charCount > maxChars ? 'bg-rose-100 text-rose-700 border-rose-300 font-bold' : 'bg-white/80 text-slate-600 border-slate-200'"
        >
          {{ charCount }} / {{ maxChars }} симв.
        </span>
      </div>

      <ul v-if="linterIssues.length > 0" class="list-disc pl-4 mt-1.5 space-y-0.5 text-[11.5px]">
        <li
          v-for="iss in linterIssues"
          :key="iss.id"
          :class="iss.severity === 'error' ? 'text-rose-700 font-semibold' : ''"
        >
          {{ iss.message }}
        </li>
      </ul>
    </div>
  </div>
</template>
