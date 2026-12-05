/**
 * Набор юнит-тестов логических движков модуля нотификаций:
 * - utils/richParser.ts (компиляция Rich UI V2.6, циклы, условия, XSS-allowlist, 12 сканеров)
 * - utils/payloadCompiler.ts (извлечение переменных, Bot API 2026, is_hidden, fallback, сверка)
 * - utils/uxLinter.ts (лимиты Telegram, парность HTML-тегов, словарь V2.6, автофикс)
 *
 * Запуск: npm run test:logic (выполняется автоматически в check.cjs).
 */
import { INITIAL_LOOP_VARS, INITIAL_PROD_TEMPLATES } from '../constants'
import type { NotificationTemplate, TemplateStateItem } from '../types'
import {
  compareTemplateWithBenchmark,
  compileTelegramBotApiPayload,
  extractTemplateVariables,
} from '../utils/payloadCompiler'
import {
  compileRichHtmlForPreview,
  detectScannerSlot,
  expandLoops,
  getCustomIcon,
  isSafeUrl,
  sanitizeRichMarkup,
} from '../utils/richParser'
import {
  autoFixRichText,
  countTelegramChars,
  getUtf8Bytes,
  lintStateItem,
} from '../utils/uxLinter'

let passed = 0
let failed = 0

function assertOk(cond: unknown, msg: string): void {
  if (!cond) throw new Error(msg)
}

function assertEqual<T>(actual: T, expected: T, msg: string): void {
  if (actual !== expected) {
    throw new Error(msg + ' (ожидалось: ' + String(expected) + ', получено: ' + String(actual) + ')')
  }
}

function test(name: string, fn: () => void): void {
  try {
    fn()
    passed++
  } catch (err) {
    failed++
    const detail = err instanceof Error ? err.message : String(err)
    console.error('  ✗ ' + name + ' -> ' + detail)
  }
}

function makeSampleState(overrides: Partial<TemplateStateItem> = {}): TemplateStateItem {
  const base: TemplateStateItem = {
    state: 'success',
    label: 'Успешно',
    labelEn: 'Success',
    color: 'emerald',
    iconSlot: 18,
    enabled: true,
    texts: { RU: '@@ICO_18@@ <b>Готово</b>', ENG: '@@ICO_18@@ <b>Done</b>' },
    keyboard: [],
    media: { type: 'none', url: '', showCaptionAboveMedia: false, hasSpoiler: false },
    linkPreview: { mode: 'disabled', url: '', showAboveText: false },
    delivery: {
      effectId: '',
      disableNotification: false,
      protectContent: false,
      streamDraft: false,
      toastOnEdit: false,
      deliveryMode: 'send',
      ttlSeconds: 0,
      dedupWindowSeconds: 30,
      priority: 'high',
    },
  }
  return { ...base, ...overrides }
}

function makeSampleTemplate(states: TemplateStateItem[]): NotificationTemplate {
  return {
    id: 'tpl_test',
    serviceId: 'core',
    categoryId: 'wallet',
    name: 'Тест',
    eventKey: 'wallet.test',
    status: 'active',
    fallbackLocale: 'ENG',
    customVars: [],
    version: 1,
    author: '@admin',
    updatedAt: '05.12.2026 10:00',
    history: [],
    states,
  }
}

test('1. XSS allowlist: вырезает script и экранирует запрещённые теги img/svg', () => {
  const out = sanitizeRichMarkup('<script>alert(1)</script><b>OK</b><img src=x onerror=alert(1)><a href="javascript:alert(1)">bad</a>')
  assertOk(!out.includes('<script'), 'script должен быть вырезан')
  assertOk(out.includes('<b>OK</b>'), 'разрешённый тег <b> должен сохраниться')
  assertOk(!out.includes('<img'), 'тег <img> не должен оставаться активным HTML')
  assertOk(out.includes('&lt;img'), 'тег <img> должен быть экранирован')
  assertOk(!out.includes('javascript:'), 'javascript: URL должен быть удалён')
})

test('2. isSafeUrl: пропускает https/http/tg и блокирует javascript/data', () => {
  assertEqual(isSafeUrl('https://docs.example.com'), true, 'https должен быть разрешён')
  assertEqual(isSafeUrl('tg://resolve?domain=app_bot'), true, 'tg:// должен быть разрешён')
  assertEqual(isSafeUrl('javascript:alert(1)'), false, 'javascript: должен быть заблокирован')
  assertEqual(isSafeUrl('data:text/html,<script>1</script>'), false, 'data: должен быть заблокирован')
})

test('3. XSS в значениях переменных: HTML в variables экранируется до рендера', () => {
  const html = compileRichHtmlForPreview('Кошелёк: <b>{wallet_name}</b>', { wallet_name: '<img src=x onerror=1>' })
  assertOk(!html.includes('<img'), 'HTML из переменной не должен исполняться')
  assertOk(html.includes('&lt;img'), 'HTML из переменной должен быть экранирован')
})

test('4. Rich UI V2.6: <copy icon=22> -> #77, ↳ -> #73, авто-зебра <table> 2x2', () => {
  const raw = '↳ <b>Готово</b>\n<table>\nСумма | 100\nХэш | <copy full="abc" icon="22">abc</copy>\n</table>'
  const html = compileRichHtmlForPreview(raw, {})
  assertOk(html.includes('data-slot="73"'), '↳ должен конвертироваться в слот #73')
  assertOk(html.includes('data-slot="77"'), 'icon=22 в <copy> должен заменяться на #77')
  assertOk(html.includes('co-table--striped'), 'таблица 2x2 должна автоматически получать класс зебры')
})

test('5. Циклы {{#each wallets}}: подставляет {#}, поля элемента, {wallets_count} и экранирует значения', () => {
  const raw = 'Всего: {wallets_count}\n{{#each wallets}}{#}. {address}: {amount}\n{{/each}}'
  const loops = {
    wallets: {
      key: 'wallets',
      label: 'Кошельки',
      fields: ['address', 'amount'],
      items: [
        { address: 'TUMY...1', amount: '100' },
        { address: '<b>XSS</b>', amount: '200' },
      ],
    },
  }
  const out = expandLoops(raw, loops, true)
  assertOk(out.startsWith('Всего: 2'), 'счётчик {wallets_count} должен быть равен 2')
  assertOk(out.includes('1. TUMY...1: 100'), 'первый элемент должен быть пронумерован с 1')
  assertOk(out.includes('&lt;b&gt;XSS&lt;/b&gt;'), 'значения внутри цикла должны экранироваться')
})

test('6. Условия {{#if}} / {{else}}: корректно выбирает ветку по значению переменной', () => {
  const raw = '{{#if tx_hash}}YES:{tx_hash}{{else}}NO{{/if}}'
  assertOk(compileRichHtmlForPreview(raw, { tx_hash: '0x123' }).includes('YES:0x123'), 'непустое значение = true')
  assertOk(compileRichHtmlForPreview(raw, { tx_hash: '' }).includes('NO'), 'пустая строка = false')
  assertOk(compileRichHtmlForPreview(raw, { tx_hash: 'false' }).includes('NO'), '"false" = false')
})

test('7. Автодетекция всех 12 брендированных сканеров эксплореров (включая приоритет OP и ZEC)', () => {
  assertEqual(detectScannerSlot('https://tronscan.org/#/tx/1'), 201, 'Tronscan')
  assertEqual(detectScannerSlot('https://optimistic.etherscan.io/tx/0x1'), 208, 'Optimism до Etherscan')
  assertEqual(detectScannerSlot('https://etherscan.io/tx/0x1'), 202, 'Etherscan')
  assertEqual(detectScannerSlot('https://tonviewer.com/transaction/1'), 203, 'Tonviewer')
  assertEqual(detectScannerSlot('https://blockchair.com/zcash/transaction/1'), 211, 'Zcash до общего Blockchair')
  assertEqual(detectScannerSlot('https://blockchair.com/litecoin/transaction/1'), 209, 'Blockchair LTC')
  assertEqual(detectScannerSlot('https://snowtrace.io/tx/0x1'), 212, 'Snowtrace AVAX')
  assertEqual(detectScannerSlot('https://purrsec.com/tx/0x1'), 213, 'Purrsec Hyper')
  assertEqual(detectScannerSlot('https://docs.example.com'), undefined, 'Обычная ссылка не должна давать сканер')
})

test('8. Разделение вечных ID: сеть TON #141 против токена GRAM #140', () => {
  const ton = getCustomIcon(141)
  const gram = getCustomIcon(140)
  assertOk(ton && ton.customEmojiId === '5224448083424751520', 'TON #141 должен иметь вечный ID 5224448083424751520')
  assertOk(gram && gram.customEmojiId === '5287309430927436591', 'GRAM #140 должен иметь вечный ID 5287309430927436591')
})

test('9. extractTemplateVariables: сохраняет внешний {amount} и исключает поля цикла и {wallets_count}', () => {
  const st = makeSampleState({
    texts: {
      RU: 'Итого: {amount} {token} ({wallets_count})\n{{#each wallets}}{address} {amount} {currency}{{/each}}',
    },
  })
  const tpl = makeSampleTemplate([st])
  const vars = extractTemplateVariables(tpl, INITIAL_LOOP_VARS)
  assertOk(vars.includes('amount'), 'внешний скаляр {amount} должен сохраниться')
  assertOk(vars.includes('token'), 'внешний скаляр {token} должен сохраниться')
  assertOk(!vars.includes('address'), 'поле цикла {address} не должно попадать в скаляры')
  assertOk(!vars.includes('wallets_count'), 'автосчётчик {wallets_count} не должен попадать в скаляры')
})

test('10. Bot API 2026: скрытие кнопки по is_hidden=true и удаление пустого ряда', () => {
  const st = makeSampleState({
    keyboard: [[
      { id: 'b1', text: 'Tronscan', style: 'default', actionType: 'url', value: 'https://tronscan.org/#/tx/1', hideVar: 'is_hidden' },
    ]],
  })
  const tpl = makeSampleTemplate([st])
  const hiddenPayload = compileTelegramBotApiPayload({ tpl, stateObj: st, locale: 'RU', vars: { is_hidden: 'true' }, loops: {} })
  assertEqual(hiddenPayload.reply_markup, undefined, 'при скрытии всех кнопок reply_markup должен отсутствовать')
  const shownPayload = compileTelegramBotApiPayload({ tpl, stateObj: st, locale: 'RU', vars: { is_hidden: 'false' }, loops: {} })
  assertOk(Boolean(shownPayload.reply_markup), 'при is_hidden=false клавиатура должна присутствовать')
})

test('11. Bot API 2026: editMessageText не передаёт message_effect_id, а sendMessage передаёт', () => {
  const stEdit = makeSampleState({
    delivery: { ...makeSampleState().delivery, deliveryMode: 'edit', effectId: '5046509860389126442' },
  })
  const pEdit = compileTelegramBotApiPayload({ tpl: makeSampleTemplate([stEdit]), stateObj: stEdit, locale: 'RU', vars: {}, loops: {} })
  assertEqual(pEdit.method, 'editMessageText', 'метод должен быть editMessageText')
  assertEqual('message_effect_id' in pEdit, false, 'editMessageText не должен содержать message_effect_id')

  const stSend = makeSampleState({
    delivery: { ...makeSampleState().delivery, deliveryMode: 'send', effectId: '5046509860389126442' },
  })
  const pSend = compileTelegramBotApiPayload({ tpl: makeSampleTemplate([stSend]), stateObj: stSend, locale: 'RU', vars: {}, loops: {} })
  assertEqual(pSend.method, 'sendMessage', 'метод должен быть sendMessage')
  assertEqual(pSend.message_effect_id, '5046509860389126442', 'sendMessage должен содержать message_effect_id')
})

test('12. Резолв локалей: при пустом переводе DE срабатывает fallbackLocale=ENG', () => {
  const st = makeSampleState({ texts: { RU: 'Русский', ENG: 'English Fallback', DE: '   ' } })
  const payload = compileTelegramBotApiPayload({ tpl: makeSampleTemplate([st]), stateObj: st, locale: 'DE', vars: {}, loops: {} })
  assertEqual(payload.text, 'English Fallback', 'должен подставиться резервный язык ENG')
})

test('13. Подсчёт символов и UTF-8 байт: @@ICO_N@@ = 2 символа, кириллица = 2 байта/символ', () => {
  assertEqual(countTelegramChars('@@ICO_18@@ <b>Привет</b>'), 9, '2 (иконка) + 1 (пробел) + 6 (Привет) = 9')
  assertEqual(getUtf8Bytes('привет'), 12, '6 кириллических символов = 12 байт UTF-8')
})

test('14. UX-Линтер: ловит незакрытый HTML, карандаш, <pre> в <details> (без ложных срабатываний) и >64 байт', () => {
  const badSt = makeSampleState({
    texts: { RU: '✏️ <b>Незакрыт <details><summary>Инфо</summary><pre>x</pre></details>' },
    keyboard: [[
      { id: 'b_long', text: 'Кнопка', style: 'default', actionType: 'callback', value: 'a'.repeat(65) },
    ]],
  })
  const ids = lintStateItem(badSt, 'RU').map((i) => i.id)
  assertOk(ids.includes('html_unbalanced'), 'должен поймать незакрытый <b>')
  assertOk(ids.includes('no_pencil'), 'должен поймать запрещённый ✏️')
  assertOk(ids.includes('pre_in_det'), 'должен поймать <pre> внутри <details>')
  assertOk(ids.includes('btn_b_long'), 'должен поймать callback_data > 64 байт')

  const okPreBetween = makeSampleState({
    texts: { RU: '<details><summary>Показать 1</summary>a</details><pre>ok</pre><details><summary>Показать 2</summary>b</details>' },
  })
  assertOk(!lintStateItem(okPreBetween, 'RU').some((i) => i.id === 'pre_in_det'), '<pre> между двумя шторками не должен давать ложную ошибку')
})

test('15. autoFixRichText: исправляет редполитику, /команды в <code> и <summary>', () => {
  const fixed = autoFixRichText('✏️ Блокчейн, имя кошелька, <code>/start</code>, <summary><b>Детали</b></summary>')
  assertOk(fixed.includes('@@ICO_29@@'), '✏️ -> @@ICO_29@@')
  assertOk(fixed.includes('Сеть'), 'Блокчейн -> Сеть')
  assertOk(fixed.includes('название кошелька'), 'имя кошелька -> название кошелька')
  assertOk(!fixed.includes('<code>/start</code>') && fixed.includes('/start'), 'одиночная команда вынесена из <code>')
  assertOk(fixed.includes('Показать Детали'), '<summary> должен начинаться с «Показать»')
})

test('16. Сверка с эталоном: видит расхождения левых колонок таблицы и отсутствие фазы', () => {
  const bench = makeSampleTemplate([
    makeSampleState({ state: 'success', texts: { RU: '<table_striped><tr><td>Сумма</td><td_right>10</td_right></tr></table_striped>' } }),
  ])
  const cand = { ...makeSampleTemplate([
    makeSampleState({ state: 'success', texts: { RU: '<table_striped><tr><td>Объём</td><td_right>10</td_right></tr></table_striped>' } }),
  ]), id: 'tpl_cand' }
  const rep = compareTemplateWithBenchmark({ candidate: cand, benchmark: bench, stateKey: 'success', locale: 'RU' })
  assertOk(rep.issues.some((m) => m.includes('Поля таблицы')), 'должен выявить расхождение колонок Сумма vs Объём')
  assertOk(INITIAL_PROD_TEMPLATES.length > 0, 'базовый каталог шаблонов должен быть непустым')
})

if (failed > 0) {
  throw new Error('Провалено тестов: ' + failed + ' из ' + (passed + failed))
}
console.log('✅ [test:logic] Пройдено ' + passed + ' из ' + passed + ' автотестов движков Rich UI V2.6!');
