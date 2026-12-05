/**
 * @module notifications/utils/payloadCompiler
 * Компилятор JSON-контрактов для вкладки «{ } JSON» и движок сквозной сверки с эталоном.
 * Содержит эталонную логику для бэкенда:
 * - Резолв 15 локалей с резервным языком (resolveStateLocaleText)
 * - Извлечение скалярных переменных без конфликта с полями циклов {{#each}} (extractTemplateVariables)
 * - Формирование POST /v1/notify/send и Telegram Bot API 2026 (включая is_hidden и message_effect_id)
 */

import { PRODUCT_LOCALES } from '../constants'
import type {
  DiscrepancyReport,
  EnvironmentKey,
  InlineButtonItem,
  LocaleCode,
  LoopVariableConfig,
  NotificationTemplate,
  TemplateStateItem,
} from '../types'
import { detectScannerSlot, getCustomIcon, interpolatePlain } from './richParser'
import { lintStateItem } from './uxLinter'

export function cleanHideVarName(hideVar?: string): string {
  return (hideVar ?? '').trim().replace(/^\{+|\}+$/g, '')
}

export function isButtonHiddenByVar(btn: InlineButtonItem, vars: Record<string, string>): boolean {
  const vName = cleanHideVarName(btn.hideVar)
  if (!vName) return false
  const val = (vars[vName] ?? '').trim().toLowerCase()
  return val === 'true' || val === '1' || val === 'yes' || val === 'да'
}

/** Цепочка резолва локали внутри state: запрошенный язык -> fallbackLocale шаблона -> RU. */
export function resolveStateLocaleText(
  tpl: NotificationTemplate,
  stateObj: TemplateStateItem,
  locale: LocaleCode,
): string {
  const cur = stateObj.texts[locale]
  if (cur?.trim()) return cur
  const fb = stateObj.texts[tpl.fallbackLocale]
  if (fb?.trim()) return fb
  return stateObj.texts.RU ?? ''
}

/**
 * Собирает все скалярные {переменные} по всем state шаблона (тексты, кнопки, hideVar, медиа, ссылки).
 * Тела {{#each}}...{{/each}} предварительно вырезаются, чтобы внешняя переменная {amount} не терялась
 * из-за одноимённого поля внутри массива, а автосчётчики {wallets_count} не попадали в список скаляров.
 */
export function extractTemplateVariables(
  tpl: NotificationTemplate,
  loops: Record<string, LoopVariableConfig> = {},
): string[] {
  const autoLoopMeta = new Set<string>(['index'])
  for (const lKey of Object.keys(loops)) {
    autoLoopMeta.add(lKey + '_count')
  }

  const found = new Set<string>(
    tpl.customVars.filter((v) => v && !autoLoopMeta.has(v)),
  )

  const scan = (src?: string) => {
    if (!src) return
    // Убираем тела циклов {{#each ...}}...{{/each}}, чтобы поля элементов массива не мешали одноимённым скалярам вне цикла
    const withoutLoops = src.replace(/\{\{#each\s+[a-zA-Z0-9_]+\}\}[\s\S]*?\{\{\/each\}\}/g, '')
    for (const m of withoutLoops.matchAll(/\{([a-zA-Z0-9_]+)\}/g)) {
      if (m[1] && !autoLoopMeta.has(m[1])) found.add(m[1])
    }
    for (const m of src.matchAll(/\{\{#if\s+([a-zA-Z0-9_]+)\}\}/g)) {
      if (m[1] && !autoLoopMeta.has(m[1])) found.add(m[1])
    }
  }

  for (const st of tpl.states) {
    for (const txt of Object.values(st.texts)) scan(txt)
    for (const row of st.keyboard) {
      for (const btn of row) {
        scan(btn.text)
        scan(btn.value)
        const hv = cleanHideVarName(btn.hideVar)
        if (hv && !autoLoopMeta.has(hv)) found.add(hv)
      }
    }
    scan(st.media.url)
    scan(st.linkPreview.url)
  }

  return Array.from(found)
}

/** Формирует пример входящего события POST /v1/notify/send от микросервиса (Ядро / Карты / Кредиты). */
export function compileMicroserviceRequest(params: {
  tpl: NotificationTemplate
  stateObj: TemplateStateItem
  serviceSlug: string
  environment: EnvironmentKey
  locale: LocaleCode
  vars: Record<string, string>
  loops: Record<string, LoopVariableConfig>
}): Record<string, unknown> {
  const { tpl, stateObj, serviceSlug, environment, locale, vars, loops } = params
  const scalarPayload: Record<string, unknown> = {}

  for (const key of extractTemplateVariables(tpl, loops)) {
    const rawVal = vars[key] ?? (`<${key}>`)
    if (rawVal === 'true') scalarPayload[key] = true
    else if (rawVal === 'false') scalarPayload[key] = false
    else scalarPayload[key] = rawVal
  }

  const rawTxt = resolveStateLocaleText(tpl, stateObj, locale)
  for (const [lKey, cfg] of Object.entries(loops)) {
    if (rawTxt.includes('{{#each ' + lKey + '}}')) {
      scalarPayload[lKey] = cfg.items
    }
  }

  return {
    endpoint: 'POST /v1/notify/send',
    environment,
    service: serviceSlug,
    event_key: tpl.eventKey,
    state: stateObj.state,
    correlation_id: 'tx_' + tpl.eventKey.replace(/\./g, '_') + '_948201',
    recipient: {
      telegram_id: 100200300,
      preferred_locale: locale,
      fallback_locale: tpl.fallbackLocale,
    },
    variables: scalarPayload,
    routing: {
      delivery_mode: stateObj.delivery.deliveryMode,
      priority: stateObj.delivery.priority,
      dedup_window_sec: stateObj.delivery.dedupWindowSeconds,
      ttl_sec: stateObj.delivery.ttlSeconds || null,
    },
  }
}

/**
 * Формирует итоговый payload Telegram Bot API 2026.
 * Учитывает ограничение Telegram: при deliveryMode="edit" поле message_effect_id не передаётся.
 */
export function compileTelegramBotApiPayload(params: {
  tpl: NotificationTemplate
  stateObj: TemplateStateItem
  locale: LocaleCode
  vars: Record<string, string>
  loops: Record<string, LoopVariableConfig>
}): Record<string, unknown> {
  const { tpl, stateObj, locale, vars, loops } = params
  const raw = resolveStateLocaleText(tpl, stateObj, locale)
  const normalizedRaw = raw.replace(/<copy([^>]*)\bicon="22"([^>]*)>/gi, '<copy$1icon="77"$2>')
  const htmlText = interpolatePlain(normalizedRaw, vars, loops)
    .replace(/@@ICO_(\d+)@@/g, (_m, s: string) => {
      const ico = getCustomIcon(Number(s))
      return ico ? '<tg-emoji emoji-id="' + ico.customEmojiId + '">' + ico.shortBadge + '</tg-emoji>' : ''
    })
    .replace(/↳/g, '<tg-emoji emoji-id="5221973499362457691">↳</tg-emoji>')

  const hasMedia = stateObj.media.type !== 'none'
  const method =
    stateObj.delivery.deliveryMode === 'edit'
      ? hasMedia
        ? 'editMessageCaption'
        : 'editMessageText'
      : hasMedia
        ? 'send' + stateObj.media.type[0]!.toUpperCase() + stateObj.media.type.slice(1)
        : 'sendMessage'

  const visibleKeyboard = stateObj.keyboard
    .map((row) =>
      row
        .filter((btn) => !isButtonHiddenByVar(btn, vars))
        .map((btn) => {
          const val = interpolatePlain(btn.value, vars, loops)
          const item: Record<string, unknown> = { text: interpolatePlain(btn.text, vars, loops) }
          if (btn.style !== 'default') item.style = btn.style
          const effSlot = btn.iconSlot ?? (btn.actionType === 'url' ? detectScannerSlot(val) : undefined)
          const ico = getCustomIcon(effSlot)
          if (ico) item.icon_custom_emoji_id = ico.customEmojiId

          if (btn.actionType === 'callback') item.callback_data = val
          else if (btn.actionType === 'url') item.url = val
          else if (btn.actionType === 'copy_text') item.copy_text = { text: val }
          else if (btn.actionType === 'web_app') item.web_app = { url: val }
          else if (btn.actionType === 'switch_inline_query') item.switch_inline_query = val
          return item
        }),
    )
    .filter((r) => r.length > 0)

  const linkPreviewOptions =
    stateObj.linkPreview.mode === 'disabled'
      ? { is_disabled: true }
      : {
          ...(stateObj.linkPreview.url.trim() ? { url: interpolatePlain(stateObj.linkPreview.url, vars, loops) } : {}),
          prefer_small_media: stateObj.linkPreview.mode === 'compact',
          prefer_large_media: stateObj.linkPreview.mode === 'large',
          show_above_text: stateObj.linkPreview.showAboveText,
        }

  return {
    method,
    chat_id: 100200300,
    ...(stateObj.delivery.deliveryMode === 'edit' ? { message_id: 94812 } : {}),
    parse_mode: 'HTML',
    [hasMedia ? 'caption' : 'text']: htmlText,
    ...(!hasMedia ? { link_preview_options: linkPreviewOptions } : {}),
    ...(hasMedia
      ? {
          [stateObj.media.type]: stateObj.media.url,
          show_caption_above_media: stateObj.media.showCaptionAboveMedia,
          has_spoiler: stateObj.media.hasSpoiler,
        }
      : {}),
    ...(stateObj.delivery.effectId && stateObj.delivery.deliveryMode !== 'edit'
      ? { message_effect_id: stateObj.delivery.effectId }
      : {}),
    disable_notification: stateObj.delivery.disableNotification,
    protect_content: stateObj.delivery.protectContent,
    ...(stateObj.delivery.streamDraft ? { stream_draft: true } : {}),
    ...(stateObj.delivery.deliveryMode === 'pin' ? { post_actions: ['pinChatMessage'] } : {}),
    ...(visibleKeyboard.length > 0 ? { reply_markup: { inline_keyboard: visibleKeyboard } } : {}),
  }
}

function extractTableLeftCols(source: string): string[] {
  const cols: string[] = []
  const tables = source.matchAll(/<(table_striped|table_borderless|table)>([\s\S]*?)<\/\1>/gi)
  for (const tm of tables) {
    const inner = tm[2] ?? ''
    if (/<tr\b/i.test(inner)) {
      for (const rm of inner.matchAll(/<tr>([\s\S]*?)<\/tr>/gi)) {
        const firstTd = (rm[1] ?? '').match(/<td>([\s\S]*?)<\/td>/i)?.[1] ?? ''
        const clean = firstTd.replace(/<[^>]+>/g, '').trim()
        if (clean && !clean.startsWith('{#}')) cols.push(clean)
      }
    } else {
      for (const line of inner.split('\n')) {
        const trimmed = line.trim()
        if (!trimmed || !trimmed.includes('|')) continue
        const clean = trimmed.slice(0, trimmed.indexOf('|')).replace(/<[^>]+>/g, '').trim()
        if (clean && !clean.startsWith('{#}')) cols.push(clean)
      }
    }
  }
  return cols
}

/** Сравнивает конкретный state шаблона со state эталона в «Группах сверки» */
export function compareTemplateWithBenchmark(params: {
  candidate: NotificationTemplate
  benchmark: NotificationTemplate
  stateKey: string
  locale: LocaleCode
}): DiscrepancyReport {
  const { candidate, benchmark, stateKey, locale } = params
  const candState = candidate.states.find((s) => s.state === stateKey)
  const benchState = benchmark.states.find((s) => s.state === stateKey)

  if (!candState) {
    return {
      hasState: false,
      issues: [`Отсутствует состояние state="${stateKey}" (есть в эталоне)`],
      localeCount: 0,
      hasActiveLocale: false,
    }
  }

  const localeCount = PRODUCT_LOCALES.filter((l) => Boolean(candState.texts[l.code]?.trim())).length
  const hasActiveLocale = Boolean(candState.texts[locale]?.trim())
  const issues: string[] = []

  if (!hasActiveLocale) {
    issues.push(`Не заполнен перевод для выбранного языка ${locale}`)
  }

  if (benchState && candidate.id !== benchmark.id) {
    const cTxt = resolveStateLocaleText(candidate, candState, locale)
    const bTxt = resolveStateLocaleText(benchmark, benchState, locale)

    if (candState.iconSlot !== benchState.iconSlot) {
      issues.push(`Иконка шапки #${candState.iconSlot} отличается от эталона (#${benchState.iconSlot})`)
    }

    const getTableType = (s: string) => s.match(/<(table_striped|table_borderless|table)>/i)?.[1] ?? 'нет'
    const cTbl = getTableType(cTxt)
    const bTbl = getTableType(bTxt)
    if (cTbl !== bTbl) {
      issues.push(`Тип таблицы «${cTbl}» (в эталоне «${bTbl}»)`)
    }

    const cCols = extractTableLeftCols(cTxt)
    const bCols = extractTableLeftCols(bTxt)
    if (cCols.length > 0 && bCols.length > 0 && cCols.join(' · ') !== bCols.join(' · ')) {
      issues.push(`Поля таблицы [${cCols.join(', ')}] ≠ эталон [${bCols.join(', ')}]`)
    }

    if (bTxt.includes('<pill_url') && !cTxt.includes('<pill_url')) {
      issues.push('Нет пилюли ссылки «Инструкция ↗» в заголовке')
    }
    if (bTxt.includes('<copy') && !cTxt.includes('<copy')) {
      issues.push('Хэш/реквизит не обёрнут в интерактивную пилюлю <copy>')
    }

    const benchLocales = PRODUCT_LOCALES.filter((l) => Boolean(benchState.texts[l.code]?.trim())).length
    if (localeCount < benchLocales) {
      issues.push(`Переведено ${localeCount}/15 яз. (в эталоне ${benchLocales}/15)`)
    }
  }

  for (const li of lintStateItem(candState, locale)) {
    issues.push(li.message)
  }

  return { hasState: true, issues, localeCount, hasActiveLocale }
}
