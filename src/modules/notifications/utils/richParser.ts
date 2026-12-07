/**
 * @module notifications/utils/richParser
 * Эталонный компилятор разметки Telegram HTML + Rich UI V2.6 для живого превью админки.
 * Покрыт автотестами в __tests__/engines.spec.ts и спецификацией COMPILER_TEST_CASES.md.
 *
 * Порядок конвейера в compileRichHtmlForPreview:
 * 1. sanitizeRichMarkup (строгий белый список тегов и атрибутов против XSS)
 * 2. expandLoops ({{#each}} / {#} / {*_count}) + evaluateConditionals ({{#if}}) + подстановка экранированных {var}
 * 3. Финальная валидация href/url после интерполяции переменных (защита от javascript:/data:)
 * 4. Изоляция <code>, сборка пилюль (<copy>, <pill_*>), таблиц V2.6, иконок @@ICO_N@@ и /команд
 */

import { CUSTOM_ICONS } from '../constants'
import type { ButtonStyle, LoopVariableConfig, CustomIconMeta } from '../types'

const VALID_STYLES = new Set<ButtonStyle>(['default', 'primary', 'success', 'danger'])

const CUSTOM_ICONS_MAP = new Map<number, CustomIconMeta>(
  CUSTOM_ICONS.map((ico) => [ico.slot, ico]),
)

/** Белый список тегов Telegram HTML + Rich UI V2.6. Все остальные теги (img, svg, iframe и т.д.) экранируются. */
const ALLOWED_INPUT_TAGS = new Set<string>([
  'b', 'strong', 'i', 'em', 'u', 'ins', 's', 'strike', 'del',
  'code', 'pre', 'a', 'tg-spoiler', 'blockquote', 'tg-emoji',
  'details', 'summary',
  'table', 'table_striped', 'table_borderless', 'tr', 'td', 'td_right',
  'copy', 'pill_cb', 'pill_url', 'pill_siq',
])

const STRIP_WITH_CONTENT_RE = /<(script|style|iframe|object|embed|template)\b[^>]*>[\s\S]*?<\/\1>/gi
const TAG_TOKEN_RE = /<(\/?)([a-zA-Z][a-zA-Z0-9_-]*)([^>]*)>/g
const ATTR_TOKEN_RE = /([a-zA-Z0-9_-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g
const RE_IF_BLOCK = /\{\{#if\s+([a-zA-Z0-9_]+)\}\}(?:\r?\n)?([\s\S]*?)(?:\{\{else\}\}(?:\r?\n)?([\s\S]*?))?\{\{\/if\}\}(\r?\n)?/g
const RE_EACH_BLOCK = /\{\{#each\s+([a-zA-Z0-9_]+)\}\}(?:\r?\n)?([\s\S]*?)\{\{\/each\}\}/g
const RE_LOOP_COUNT = /\{([a-zA-Z0-9_]+)(?:_count|\.length|\.count)\}/g
const RE_LOOP_FIELD = /\{(?:([a-zA-Z0-9_]+)\.)?([a-zA-Z0-9_]+)\}/g
const RE_VAR_TOKEN = /\{([a-zA-Z0-9_]+)\}/g
const RE_CODE_BLOCK = /<code>([\s\S]*?)<\/code>/gi
const RE_STANDALONE_CMD = /(^|[\s(>])(\/[a-zA-Z][a-zA-Z0-9_]{1,24})(?=[\s.,!?)<]|$)/g

export function getCustomIcon(slot?: number): CustomIconMeta | undefined {
  return slot ? CUSTOM_ICONS_MAP.get(slot) : undefined
}

/**
 * Автодетекция 12 брендированных сканеров эксплореров по URL (используется, если iconSlot не задан явно).
 * Важен порядок: optimistic.etherscan проверяется ДО etherscan, а blockchair.com/zcash — ДО blockchair.
 */
export function detectScannerSlot(url: string): number | undefined {
  const lower = url.toLowerCase()
  if (lower.includes('tronscan')) return 201
  if (lower.includes('optimistic.etherscan')) return 208
  if (lower.includes('etherscan')) return 202
  if (lower.includes('tonviewer') || lower.includes('tonscan')) return 203
  if (lower.includes('bscscan')) return 204
  if (lower.includes('arbiscan')) return 205
  if (lower.includes('polygonscan')) return 206
  if (lower.includes('basescan')) return 207
  if (lower.includes('blockchair.com/zcash') || lower.includes('zcha.in') || lower.includes('zcashblockexplorer')) return 211
  if (lower.includes('blockchair')) return 209
  if (lower.includes('xmrchain')) return 210
  if (lower.includes('snowtrace')) return 212
  if (lower.includes('purrsec')) return 213
  return undefined
}

export function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

export function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}

/** Разрешает только безопасные протоколы (https, http, tg, локальный якорь или шаблонную переменную до интерполяции). */
export function isSafeUrl(rawUrl: string): boolean {
  const trimmed = decodeHtmlEntities(rawUrl).replace(/[\u0000-\u0020]+/g, '').trim().toLowerCase()
  if (!trimmed) return false
  if (trimmed.startsWith('javascript:') || trimmed.startsWith('vbscript:') || trimmed.startsWith('data:')) {
    return false
  }
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('tg://') ||
    trimmed.startsWith('#') ||
    trimmed.startsWith('{')
  )
}

function parseTagAttrs(attrStr: string): Record<string, string> {
  const res: Record<string, string> = {}
  for (const m of attrStr.matchAll(ATTR_TOKEN_RE)) {
    const key = (m[1] ?? '').toLowerCase()
    if (!key) continue
    const val = m[2] ?? m[3] ?? m[4] ?? ''
    res[key] = decodeHtmlEntities(val)
  }
  return res
}

function buildSafeOpenTag(tag: string, rawAttrs: string): string {
  if (!rawAttrs.trim()) return '<' + tag + '>'
  const attrs = parseTagAttrs(rawAttrs)
  const out: string[] = []

  if (tag === 'a') {
    if (attrs.href && isSafeUrl(attrs.href)) out.push('href="' + escapeAttr(attrs.href) + '"')
  } else if (tag === 'blockquote') {
    if ('expandable' in attrs) out.push('expandable')
  } else if (tag === 'details') {
    if ('open' in attrs) out.push('open')
  } else if (tag === 'tg-emoji') {
    const eid = attrs['emoji-id']
    if (eid && /^\d+$/.test(eid)) out.push('emoji-id="' + eid + '"')
  } else if (tag === 'copy') {
    if (attrs.full !== undefined) out.push('full="' + escapeAttr(attrs.full) + '"')
    if (attrs.style) out.push('style="' + escapeAttr(attrs.style) + '"')
    if (attrs.icon && /^\d+$/.test(attrs.icon)) out.push('icon="' + attrs.icon + '"')
  } else if (tag === 'pill_cb') {
    if (attrs.data !== undefined) out.push('data="' + escapeAttr(attrs.data) + '"')
    if (attrs.style) out.push('style="' + escapeAttr(attrs.style) + '"')
    if (attrs.icon && /^\d+$/.test(attrs.icon)) out.push('icon="' + attrs.icon + '"')
  } else if (tag === 'pill_url') {
    if (attrs.url && isSafeUrl(attrs.url)) out.push('url="' + escapeAttr(attrs.url) + '"')
    if (attrs.style) out.push('style="' + escapeAttr(attrs.style) + '"')
    if (attrs.icon && /^\d+$/.test(attrs.icon)) out.push('icon="' + attrs.icon + '"')
  } else if (tag === 'pill_siq') {
    if (attrs.query !== undefined) out.push('query="' + escapeAttr(attrs.query) + '"')
    if (attrs.style) out.push('style="' + escapeAttr(attrs.style) + '"')
    if (attrs.icon && /^\d+$/.test(attrs.icon)) out.push('icon="' + attrs.icon + '"')
  }

  return out.length > 0 ? '<' + tag + ' ' + out.join(' ') + '>' : '<' + tag + '>'
}

/** Белый список тегов и атрибутов Telegram + Rich UI V2.6 для безопасного рендера v-html */
export function sanitizeRichMarkup(input: string): string {
  if (!input) return ''
  return input
    .replace(STRIP_WITH_CONTENT_RE, '')
    .replace(TAG_TOKEN_RE, (full: string, slash: string, rawName: string, rawAttrs: string) => {
      const tag = rawName.toLowerCase()
      if (!ALLOWED_INPUT_TAGS.has(tag)) {
        return escapeAttr(full)
      }
      if (slash) return '</' + tag + '>'
      return buildSafeOpenTag(tag, rawAttrs)
    })
}

/** Разворачивает блоки {{#each wallets}}...{{/each}} и счётчики {wallets_count} без аллокации RegExp в циклах */
export function expandLoops(
  raw: string,
  loops: Record<string, LoopVariableConfig>,
  escapeVals: boolean,
): string {
  if (!raw) return ''
  let out = raw.replace(RE_LOOP_COUNT, (full, lKey: string) => {
    const cfg = loops[lKey]
    return cfg ? String(cfg.items.length) : full
  })

  let guard = 0
  while (out.includes('{{#each ') && guard < 8) {
    guard++
    out = out.replace(RE_EACH_BLOCK, (_m, lKey: string, inner: string) => {
      const cfg = loops[lKey]
      if (!cfg || cfg.items.length === 0) return ''
      const trailingNl = /\r?\n$/.test(inner)
      const cleanInner = inner.replace(/\r?\n$/, '')
      return cfg.items
        .map((rowObj, idx) =>
          cleanInner
            .replace(/\{#\}/g, String(idx + 1))
            .replace(/\{index\}/g, String(idx + 1))
            .replace(RE_LOOP_FIELD, (full, prefix: string | undefined, fKey: string) => {
              if (prefix && prefix !== lKey) return full
              if (!Object.prototype.hasOwnProperty.call(rowObj, fKey)) return full
              const rawVal = rowObj[fKey] ?? ''
              return escapeVals ? escapeAttr(rawVal) : rawVal
            }),
        )
        .join(trailingNl ? '\n' : '')
    })
  }
  return out
}

function evaluateConditionals(raw: string, vars: Record<string, string>): string {
  return raw
    .replace(RE_IF_BLOCK, (_m, varName: string, truthy: string, falsy?: string, trailingNl?: string) => {
      const val = vars[varName]
      const ok = Boolean(val && val.trim() !== '' && val !== '0' && val !== 'false')
      const chosen = ok ? truthy : (falsy ?? '')
      return chosen ? chosen.replace(/\r?\n$/, '') + (trailingNl ?? '') : ''
    })
    .replace(/\\u2060/g, '\u2060')
}

export function interpolatePlain(
  raw: string,
  vars: Record<string, string>,
  loops: Record<string, LoopVariableConfig> = {},
): string {
  if (!raw) return ''
  const expanded = expandLoops(raw, loops, false)
  return evaluateConditionals(expanded, vars).replace(RE_VAR_TOKEN, (full, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? (vars[key] ?? '') : full,
  )
}

export function interpolateHtml(
  raw: string,
  vars: Record<string, string>,
  loops: Record<string, LoopVariableConfig> = {},
): string {
  if (!raw) return ''
  const expanded = expandLoops(raw, loops, true)
  return evaluateConditionals(expanded, vars).replace(RE_VAR_TOKEN, (full, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? escapeAttr(vars[key] ?? '') : full,
  )
}

export function renderCustomIconBadge(slot: number): string {
  const meta = getCustomIcon(slot)
  const label = meta ? meta.shortBadge : '#' + slot
  const color = meta ? meta.color : '#64748b'
  return '<span class="co-ico" style="--ico-bg:' + color + '18;--ico-fg:' + color + ';--ico-border:' + color + '40" data-slot="' + slot + '">' + label + '</span>'
}

function renderPillHtml(params: {
  action: 'copy' | 'callback' | 'url' | 'siq'
  value: string
  label: string
  style?: string
  iconSlot?: number
}): string {
  const style: ButtonStyle =
    params.style && VALID_STYLES.has(params.style as ButtonStyle)
      ? (params.style as ButtonStyle)
      : 'default'
  const safeValue = params.action === 'url' && !isSafeUrl(params.value) ? '#' : params.value
  const autoSlot =
    !params.iconSlot && params.action === 'url' ? detectScannerSlot(safeValue) : undefined
  const finalSlot = params.iconSlot || autoSlot
  const iconHtml = finalSlot ? renderCustomIconBadge(finalSlot) : ''
  const glyph = params.action === 'copy' && !finalSlot ? '<span>❐</span>' : ''
  return '<button type="button" class="co-pill co-pill--' + style + '" data-co-action="' + params.action + '" data-co-value="' + escapeAttr(safeValue) + '">' + iconHtml + glyph + '<span>' + params.label + '</span></button>'
}

/** Поддерживает и <tr><td>Лево</td><td_right>Право</td_right></tr>, и короткую запись Лево | Право */
function compileRichTables(source: string): string {
  return source.replace(
    /<(table_striped|table_borderless|table)>([\s\S]*?)<\/\1>/g,
    (_m, tag: 'table_striped' | 'table_borderless' | 'table', inner: string) => {
      const parsedRows: Array<[string, string]> = []
      if (/<tr\b/i.test(inner)) {
        for (const rm of inner.matchAll(/<tr>([\s\S]*?)<\/tr>/gi)) {
          const body = rm[1] ?? ''
          const tdMatches = Array.from(body.matchAll(/<td>([\s\S]*?)<\/td>/gi))
          const left = tdMatches[0]?.[1]?.trim() ?? ''
          const right =
            body.match(/<td_right>([\s\S]*?)<\/td_right>/i)?.[1]?.trim() ??
            tdMatches[1]?.[1]?.trim() ??
            ''
          if (left || right) parsedRows.push([left, right])
        }
      } else {
        for (const line of inner.split('\n')) {
          const trimmed = line.trim()
          if (!trimmed || !trimmed.includes('|')) continue
          const idx = trimmed.indexOf('|')
          parsedRows.push([trimmed.slice(0, idx).trim(), trimmed.slice(idx + 1).trim()])
        }
      }

      if (parsedRows.length === 0) return ''
      const isAuto2x2 = tag === 'table' && parsedRows.length === 2
      const variant =
        tag === 'table_striped' || isAuto2x2
          ? 'striped'
          : tag === 'table_borderless'
            ? 'borderless'
            : 'bordered'

      const rowsHtml = parsedRows
        .map(
          ([l, r]) =>
            '<div class="co-table__row"><div class="co-table__cell co-table__cell--left">' + l + '</div><div class="co-table__cell co-table__cell--right">' + r + '</div></div>',
        )
        .join('')

      return '<div class="co-table co-table--' + variant + '">' + rowsHtml + '</div>'
    },
  )
}

/** Главная функция рендера HTML для v-html в TelegramPreview и ConsistencyGroupsView. */
export function compileRichHtmlForPreview(
  raw: string,
  vars: Record<string, string>,
  loops: Record<string, LoopVariableConfig> = {},
): string {
  if (!raw.trim()) return '<span class="opacity-50 italic">Пустой текст состояния…</span>'

  let html = interpolateHtml(sanitizeRichMarkup(raw), vars, loops)

  // Защита href в <a> после подстановки переменных
  html = html.replace(/<a(?:\s+href="([^"]*)")?>/gi, (_m, href?: string) => {
    if (!href) return '<a>'
    const safeHref = isSafeUrl(href) ? escapeAttr(decodeHtmlEntities(href)) : '#'
    return '<a href="' + safeHref + '" rel="noopener noreferrer">'
  })

  const codeBlocks: string[] = []
  html = html.replace(RE_CODE_BLOCK, (_m, inner: string) => {
    const idx = codeBlocks.push('<code class="co-code">' + inner + '</code>') - 1
    return '@@CODE_BLK_' + idx + '@@'
  })

  html = html.replace(/<copy([^>]*)>([\s\S]*?)<\/copy>/g, (_m, a: string, lbl: string) => {
    const attrs = parseTagAttrs(a)
    return renderPillHtml({
      action: 'copy',
      value: attrs.full ?? lbl.replace(/<[^>]+>/g, ''),
      label: lbl,
      style: attrs.style,
      iconSlot: attrs.icon ? (Number(attrs.icon) === 22 ? 77 : Number(attrs.icon)) : undefined,
    })
  })

  html = html.replace(/<pill_cb([^>]*)>([\s\S]*?)<\/pill_cb>/g, (_m, a: string, lbl: string) => {
    const attrs = parseTagAttrs(a)
    return renderPillHtml({
      action: 'callback',
      value: attrs.data ?? 'noop',
      label: lbl,
      style: attrs.style,
      iconSlot: attrs.icon ? Number(attrs.icon) : undefined,
    })
  })

  html = html.replace(/<pill_url([^>]*)>([\s\S]*?)<\/pill_url>/g, (_m, a: string, lbl: string) => {
    const attrs = parseTagAttrs(a)
    return renderPillHtml({
      action: 'url',
      value: attrs.url ?? 'https://docs.example.com',
      label: lbl,
      style: attrs.style,
      iconSlot: attrs.icon ? Number(attrs.icon) : undefined,
    })
  })

  html = html.replace(/<pill_siq([^>]*)>([\s\S]*?)<\/pill_siq>/g, (_m, a: string, lbl: string) => {
    const attrs = parseTagAttrs(a)
    return renderPillHtml({
      action: 'siq',
      value: attrs.query ?? '',
      label: lbl,
      style: attrs.style,
      iconSlot: attrs.icon ? Number(attrs.icon) : undefined,
    })
  })

  html = compileRichTables(html)
  html = html.replace(/@@ICO_(\d+)@@/g, (_m, s: string) => renderCustomIconBadge(Number(s)))
  html = html.replace(/↳/g, () => renderCustomIconBadge(73))

  html = html.replace(
    /<tg-spoiler>([\s\S]*?)<\/tg-spoiler>/g,
    '<span class="co-spoiler" data-co-action="toggle-spoiler">$1</span>',
  )
  html = html.replace(
    /<blockquote\s+expandable>([\s\S]*?)<\/blockquote>/g,
    '<blockquote class="co-quote co-quote--expandable is-collapsed" data-co-action="toggle-quote"><div class="co-quote__body">$1</div><span class="co-quote__chevron">▾</span></blockquote>',
  )
  html = html.replace(/<blockquote>([\s\S]*?)<\/blockquote>/g, '<blockquote class="co-quote">$1</blockquote>')
  html = html.replace(
    /<details([^>]*)>\s*<summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/g,
    (_m, attrs: string, sum: string, body: string) =>
      '<details class="co-details"' + attrs + '><summary class="co-details__summary">' + sum + '</summary><div class="co-details__body">' + body.replace(/^\n+/, '').replace(/\n/g, '<br>') + '</div></details>',
  )

  html = html.replace(
    RE_STANDALONE_CMD,
    '$1<span class="co-cmd" data-co-action="command" data-co-value="$2">$2</span>',
  )
  html = html.replace(/@@CODE_BLK_(\d+)@@/g, (_m, i: string) => codeBlocks[Number(i)] ?? '')

  return html
    .replace(/\n+(<div class="co-table|<blockquote|<details)/g, '$1')
    .replace(/<\/div>\n+/g, '</div>')
    .replace(/<\/blockquote>\n+/g, '</blockquote>')
    .replace(/<\/details>\n+/g, '</details>')
    .replace(/\n/g, '<br>')
}
