/**
 * @module notifications/utils/uxLinter
 * Автоматический UX-линтер редполитики V2.6 и технических лимитов Telegram Bot API 2026.
 * Работает в реальном времени в подвале редактора (RichTextTab) и в отчётах сверки (ConsistencyGroupsView).
 */

import type { LinterIssue, LocaleCode, TemplateStateItem } from '../types'

const utf8Encoder = new TextEncoder()

const BALANCED_TAGS = new Set<string>([
  'b', 'strong', 'i', 'em', 'u', 'ins', 'code', 'pre', 'a', 'tg-spoiler', 'blockquote',
  'details', 'summary', 'table', 'table_striped', 'table_borderless', 'tr', 'td', 'td_right',
  'copy', 'pill_cb', 'pill_url', 'pill_siq',
])

export function getUtf8Bytes(input: string): number {
  return utf8Encoder.encode(input).length
}

/** Считает длину сообщения по правилам Telegram: теги/директивы не учитываются, каждый @@ICO_N@@ = 2 UTF-16 символа. */
export function countTelegramChars(raw: string): number {
  return raw
    .replace(/\{\{[#\/](?:each|if|else)[^}]*\}\}/g, '')
    .replace(/@@ICO_\d+@@/g, '🔔')
    .replace(/<[^>]+>/g, '')
    .replace(/\\u2060/g, '\u2060').length
}

/** Стековая проверка парности и порядка закрытия HTML-тегов (защита от ошибки 400 Bad Request Telegram API). */
function checkBalancedHtmlTags(text: string): string | null {
  const stack: string[] = []
  for (const m of text.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9_-]*)(?:\s[^>]*)?>/g)) {
    const isClose = m[1] === '/'
    const tag = (m[2] ?? '').toLowerCase()
    if (!BALANCED_TAGS.has(tag)) continue
    if (!isClose) {
      stack.push(tag)
    } else {
      const last = stack.pop()
      if (last !== tag) {
        return last
          ? 'Нарушен порядок закрытия тегов: ожидался </' + last + '>, найден </' + tag + '>.'
          : 'Найден лишний закрывающий тег </' + tag + '> без открывающего.'
      }
    }
  }
  if (stack.length > 0) {
    return 'Не закрыт тег <' + stack[stack.length - 1] + '> — Telegram Bot API вернёт ошибку 400.'
  }
  return null
}

/** Запускает полный набор проверок состояния: лимиты символов/байт, парность HTML, словарь RU, циклы и кнопки. */
export function lintStateItem(stateObj: TemplateStateItem, locale: LocaleCode): LinterIssue[] {
  const issues: LinterIssue[] = []
  const text = stateObj.texts[locale] ?? ''

  const plainLength = countTelegramChars(text)
  const maxLen = stateObj.media.type === 'none' ? 4096 : 1024
  if (plainLength > maxLen) {
    issues.push({
      id: 'len_exceeded',
      severity: 'error',
      message: `Превышен лимит символов Telegram: ${plainLength} из ${maxLen}.`,
      fixable: false,
    })
  }

  const balanceErr = checkBalancedHtmlTags(text)
  if (balanceErr) {
    issues.push({
      id: 'html_unbalanced',
      severity: 'error',
      message: balanceErr,
      fixable: false,
    })
  }

  if (text.includes('✏️') || text.includes('✏')) {
    issues.push({
      id: 'no_pencil',
      severity: 'warning',
      message: 'Карандаш ✏️ запрещён в V2.6 — замените на синюю шестерёнку @@ICO_29@@.',
      fixable: true,
    })
  }

  if (locale === 'RU') {
    if (/блокчейн/i.test(text)) {
      issues.push({ id: 'dict_bc', severity: 'warning', message: 'Словарь V2.6: пишите «сеть» вместо техножаргона «блокчейн».', fixable: true })
    }
    if (/имя\s+кошелька/i.test(text)) {
      issues.push({ id: 'dict_wn', severity: 'warning', message: 'Словарь V2.6: у кошелька «название», а не «имя».', fixable: true })
    }
    if (/пока\s+нет/i.test(text)) {
      issues.push({ id: 'dict_pn', severity: 'warning', message: 'Редполитика V2.6: пишите лаконично «нет» вместо «пока нет».', fixable: true })
    }
    if (/вывод\s+средств\s+возможен/i.test(text)) {
      issues.push({ id: 'dict_wd', severity: 'warning', message: 'Редполитика V2.6: пишите «вывод доступен» вместо «вывод средств возможен».', fixable: true })
    }
    if (/токен\s+транзакции/i.test(text)) {
      issues.push({ id: 'dict_tok', severity: 'warning', message: 'Словарь V2.6: пишите «токен операции» вместо «токен транзакции».', fixable: true })
    }
    if (/(?<!\d)[-−]3%/.test(text)) {
      issues.push({ id: 'dict_disc', severity: 'warning', message: 'Словарь V2.6: пишите «скидка 3%» вместо «−3%».', fixable: true })
    }
    for (const m of text.matchAll(/<summary>([\s\S]*?)<\/summary>/gi)) {
      const clean = (m[1] ?? '').replace(/<[^>]+>/g, '').trim()
      if (clean && !/^Показать\b/i.test(clean)) {
        issues.push({ id: 'sum_verb', severity: 'warning', message: `Заголовок шторки «${clean}» должен начинаться со слова «Показать».`, fixable: true })
        break
      }
    }
  }

  const openEach = (text.match(/\{\{#each\s+[a-zA-Z0-9_]+\}\}/g) ?? []).length
  const closeEach = (text.match(/\{\{\/each\}\}/g) ?? []).length
  if (openEach !== closeEach) {
    issues.push({
      id: 'each_mismatch',
      severity: 'error',
      message: `Не совпадает число открывающих {{#each}} (${openEach}) и закрывающих {{/each}} (${closeEach}).`,
      fixable: false,
    })
  }

  const openIf = (text.match(/\{\{#if\s+[a-zA-Z0-9_]+\}\}/g) ?? []).length
  const closeIf = (text.match(/\{\{\/if\}\}/g) ?? []).length
  if (openIf !== closeIf) {
    issues.push({
      id: 'if_mismatch',
      severity: 'error',
      message: `Не совпадает число открывающих {{#if}} (${openIf}) и закрывающих {{/if}} (${closeIf}).`,
      fixable: false,
    })
  }

  for (const tdMatch of text.matchAll(/<td_right>([\s\S]*?)<\/td_right>/gi)) {
    const pillsInCell = ((tdMatch[1] ?? '').match(/<(?:copy|pill_cb|pill_url|pill_siq)\b/gi) ?? []).length
    if (pillsInCell > 1) {
      issues.push({
        id: 'multi_pill_cell',
        severity: 'warning',
        message: 'В ячейке <td_right> допускается не более 1 интерактивной пилюли на строку.',
        fixable: false,
      })
      break
    }
  }

  for (const detMatch of text.matchAll(/<details\b[^>]*>([\s\S]*?)<\/details>/gi)) {
    if (/<pre\b/i.test(detMatch[1] ?? '')) {
      issues.push({ id: 'pre_in_det', severity: 'error', message: 'Тег <pre> внутри <details> ломает мобильную вёрстку Telegram.', fixable: false })
      break
    }
  }

  if (/<code>\s*\/[a-zA-Z][a-zA-Z0-9_]{1,24}\s*<\/code>/i.test(text)) {
    issues.push({
      id: 'cmd_in_code',
      severity: 'warning',
      message: 'Одиночные /команды без аргументов не оборачивайте в <code> — так в Telegram они нажимаются в 1 тап.',
      fixable: true,
    })
  }

  if (/<(s|strike|del)\b[^>]*>[\s\S]*?<\/\1>/i.test(text)) {
    issues.push({ id: 'no_s', severity: 'warning', message: 'Зачёркнутый текст <s> запрещён редполитикой V2.6.', fixable: false })
  }

  let pillIdx = 0
  for (const pm of text.matchAll(/<pill_cb[^>]*\bdata="([^"]*)"[^>]*>/gi)) {
    const cb = pm[1] ?? ''
    const bytes = getUtf8Bytes(cb)
    if (bytes > 64) {
      issues.push({ id: 'pill_' + pillIdx + '_' + bytes, severity: 'error', message: `Callback пилюли весит ${bytes} байт (лимит Telegram — 64 байта).`, fixable: false })
    }
    pillIdx++
  }

  for (const row of stateObj.keyboard) {
    for (const btn of row) {
      if (!btn.text.trim()) {
        issues.push({
          id: `btn_empty_txt_${btn.id}`,
          severity: 'error',
          message: 'Обнаружена инлайн-кнопка без текста — Telegram API отклонит сообщение.',
          fixable: false,
        })
      }
      const val = btn.value.trim()
      if (!val) {
        issues.push({
          id: `btn_empty_val_${btn.id}`,
          severity: 'error',
          message: `Кнопка «${btn.text || 'без названия'}»: не заполнено значение (${btn.actionType}).`,
          fixable: false,
        })
      }
      if (btn.actionType === 'url' && val && !/^(https?:\/\/|tg:\/\/|\{)/i.test(val)) {
        issues.push({
          id: `btn_bad_url_${btn.id}`,
          severity: 'warning',
          message: `Кнопка «${btn.text}»: ссылка должна начинаться с https://, tg:// или {переменной}.`,
          fixable: false,
        })
      }
      if (btn.actionType === 'callback' && getUtf8Bytes(btn.value) > 64) {
        issues.push({
          id: `btn_${btn.id}`,
          severity: 'error',
          message: `Кнопка «${btn.text}»: callback_data весит ${getUtf8Bytes(btn.value)} байт (макс. 64 байта UTF-8).`,
          fixable: false,
        })
      }
    }
  }

  return issues
}

/** Безопасное авто-исправление типовых нарушений редполитики V2.6 (вызывается кнопкой «🪄 Авто-исправить»). */
export function autoFixRichText(raw: string): string {
  return raw
    .replace(/✏️|✏/g, '@@ICO_29@@')
    .replace(/Блокчейн[а-яё]*/g, 'Сеть')
    .replace(/блокчейн[а-яё]*/g, 'сеть')
    .replace(/Имя\s+кошелька/g, 'Название кошелька')
    .replace(/имя\s+кошелька/g, 'название кошелька')
    .replace(/Пока\s+нет/g, 'Нет')
    .replace(/пока\s+нет/g, 'нет')
    .replace(/Вывод\s+средств\s+возможен/g, 'Вывод доступен')
    .replace(/вывод\s+средств\s+возможен/g, 'вывод доступен')
    .replace(/Токен\s+транзакции/g, 'Токен операции')
    .replace(/токен\s+транзакции/g, 'токен операции')
    .replace(/(?<!\d)[-−]3%/g, 'скидка 3%')
    .replace(/<code>\s*(\/[a-zA-Z][a-zA-Z0-9_]{1,24})\s*<\/code>/gi, '$1')
    .replace(/<summary>(\s*(?:<b>)?)(?!Показать\b)/gi, '<summary>$1Показать ')
}
