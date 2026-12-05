<script setup lang="ts">
/**
 * @component DevDocsView
 * Встроенная Handoff-документация для команды разработки (5 вкладок: P0 Бэкенд, P1–P3, БД и API, Rich UI V2.6, План запуска).
 * Поддерживает экспорт всего ТЗ в Markdown в 1 клик, локальный чек-лист передачи и кнопку сброса демо-кэша браузера.
 * Правило поддержки: при изменении архитектуры, статусов, веток или API-контрактов обновлять этот файл синхронно с кодом.
 */
import { computed, ref, watch } from 'vue'
import { useNotificationsStore } from '../composables/useNotificationsStore'

const emit = defineEmits<{
  backToApp: []
}>()

const store = useNotificationsStore()
type DocTab = 'p0' | 'priority' | 'api' | 'rich' | 'launch'
const activeTab = ref<DocTab>('p0')
const confirmResetDemo = ref(false)

const TABS: Array<{ key: DocTab; label: string; badge?: string }> = [
  { key: 'p0', label: '🔥 1. Главное (P0 Бэкенд)', badge: '5 столпов' },
  { key: 'priority', label: '⚡ 2. По значимости (P1 → P3)' },
  { key: 'api', label: '🔌 3. БД и API-контракты' },
  { key: 'rich', label: '🎨 4. Rich UI V2.6 и ТГ' },
  { key: 'launch', label: '✅ 5. План запуска (4 этапа)' },
]

interface PillarItem {
  num: string
  title: string
  summary: string
  points: string[]
  criticalNote: string
}

const P0_PILLARS: PillarItem[] = [
  {
    num: '01',
    title: 'Единый event_key + динамический state + correlation_id',
    summary: 'Одна операция = один шаблон, внутри которого живут все её фазы жизни (new, pending, processing, success, error и кастомные).',
    points: [
      'Микросервисы никогда не хранят тексты — они шлют только event_key, state, correlation_id и словарь variables.',
      'По ключу (telegram_id + event_key + correlation_id) воркер хранит message_id первого сообщения (sendMessage).',
      'Последующие фазы с delivery_mode=edit перерисовывают это же сообщение через editMessageText/editMessageCaption вместо спама в чат.',
      'У каждого state свои названия (RU / ENG), кастом-иконка, тексты на 15 языках, 2D-клавиатура, медиа, превью ссылок и тумблер enabled.',
    ],
    criticalNote: 'Заложить уникальность (env, event_key) и (template_id, state_key) на уровне индексов БД с первого дня.',
  },
  {
    num: '02',
    title: '3 изолированные ветки (DEV / DEMO / PROD) и мульти-сохранение',
    summary: 'Ветки работают как независимые окружения: DEV для разработки, DEMO для проверки и презентаций, PROD как боевой релиз.',
    points: [
      'При сохранении из студии пользователь обязан выбрать от 1 до 3 целевых веток (targetEnvs[]) — бэкенд атомарно обновляет или создаёт шаблон в каждой.',
      'Выбор сразу всех 3 веток работает как мгновенный Hotfix с одновременной синхронизацией DEV, DEMO и PROD.',
      'Окно сравнения веток (BranchDiffModal) показывает отличия между любыми двумя ветками по каждому state и позволяет перенести версию в 1 клик.',
      'При сравнении веток подсвечиваются новые {переменные}, которых ещё нет в PROD — бэкенд должен отдавать их до выкатки.',
    ],
    criticalNote: 'Каждая перезапись шаблона в ветке инкрементирует version и сохраняет предыдущие states в template_versions для точечного отката внутри студии.',
  },
  {
    num: '03',
    title: 'Очередь доставки, приоритеты, дедупликация и TTL',
    summary: 'Сервис нотификаций работает как надёжный шлюз поверх Telegram Bot API с защитой от дублей и лимита 30 msg/sec.',
    points: [
      '3 полосы приоритетов: critical (коды 3DS, PIN, AML, депозиты — без очереди), high (транзакции), normal (отчёты и дайджесты).',
      'Окно дедупликации (dedup_window_sec) в Redis по ключу correlation_id + state отсекает ретраи Kafka/gRPC.',
      'Эфемерные сообщения (ttl_sec > 0, напр. 300 сек для 3D-Secure/PIN): отложенная джоба вызывает deleteMessage.',
      'Поддержка protect_content, disable_notification, pinChatMessage, message_effect_id и toastOnEdit.',
    ],
    criticalNote: 'Учитывать лимит Telegram: message_effect_id срабатывает только при sendMessage, при editMessageText его не передавать.',
  },
  {
    num: '04',
    title: 'Серверный компилятор Rich UI V2.6 + динамические циклы и кнопки',
    summary: 'Тот же синтаксис, что и в превью админки, компилируется на сервере в чистый HTML + InlineKeyboardMarkup.',
    points: [
      'Подстановка скаляров {var}, условий {{#if var}}...{{else}}...{{/if}} и массивов {{#each wallets}}...{{/each}} + {#} и {wallets_count}.',
      'Автозамена @@ICO_N@@ и символа ↳ (#73) в <tg-emoji emoji-id="..."> по реестру вечных 19-значных ID эмодзи.',
      'Компиляция <table_striped>, <table> (авто-зебра 2×2), <table_borderless> и пилюль <copy>, <pill_cb>, <pill_url>, <pill_siq>.',
      'Динамическое скрытие кнопок по булевой переменной hideVar (напр. is_hidden=true): кнопка удаляется, ряд перестраивается, пустой ряд скрывается.',
    ],
    criticalNote: 'Всегда экранировать HTML-спецсимволы в пользовательских значениях variables и валидировать схемы URL (https/http/tg).',
  },
  {
    num: '05',
    title: '15 языков, Fallback, мягкое удаление и ревизии',
    summary: 'У каждого пользователя берётся preferred_locale, а удаление уведомлений работает мягко через статус deleted без потери истории.',
    points: [
      'Поддерживаются 15 локалей: RU, ENG, UK, KZ, UZ, ES, PT, DE, FR, IT, TR, AR, ZH, HI, VI.',
      'Резолв языка идёт на уровне конкретного state: preferred_locale → fallback_locale (ENG или RU) → RU.',
      'Физического удаления шаблонов нет: перевод в статус deleted скрывает уведомление в отдельную вкладку фильтра и отключает доставку.',
      'Версионирование независимое в каждой ветке (DEV/DEMO/PROD): сохранение увеличивает version (+1) и кладёт предыдущий statesSnapshot в template_versions (мин. 15 ревизий) для отката через ⏱ vN.',
    ],
    criticalNote: 'Хранить активные шаблоны в in-memory / Redis кэше с мгновенной инвалидацией при сохранении или смене статуса.',
  },
]

const DATA_FLOW_STEPS = [
  { step: '1', title: 'Микросервис', desc: 'Ядро / Карты / Кредиты шлёт event_key + state + correlation_id + variables' },
  { step: '2', title: 'Резолвер ветки', desc: 'Берёт активный шаблон ветки (DEV/DEMO/PROD), проверяет enabled и dedup-окно в Redis' },
  { step: '3', title: 'Компилятор V2.6', desc: 'Выбирает язык/Fallback, разворачивает {{#each}} / {{#if}}, иконки и кнопки' },
  { step: '4', title: 'Очередь Priority', desc: 'Critical / High / Normal + троттлинг 30 msg/sec + ретраи при 429' },
  { step: '5', title: 'Telegram Bot API', desc: 'sendMessage / editMessageText + эффекты + автоудаление по TTL' },
]

interface PriorityGroup {
  tier: string
  badgeCls: string
  title: string
  subtitle: string
  items: Array<{ owner: string; title: string; detail: string }>
}

const PRIORITY_GROUPS: PriorityGroup[] = [
  {
    tier: 'P1 • MVP',
    badgeCls: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    title: 'Первый боевой релиз (делаем сразу)',
    subtitle: 'Полный цикл создания, сквозной сверки, редактирования и доставки уведомлений в Telegram.',
    items: [
      { owner: 'Backend', title: 'CRUD микросервисов, разделов и шаблонов с массивом states', detail: 'Подключение новых микросервисов (автосоздание раздела «Общее»), перенос разделов с миграцией service_id во всех 3 ветках, фильтрация по ветке, статусу (active/draft/disabled/deleted), галочке «Изменения» и поиск.' },
      { owner: 'Backend', title: 'Сквозные «Группы сверки» с эталоном (consistency_groups)', detail: 'Хранение групп, состава templateIds и benchmarkTemplateId для контроля единого стиля уведомлений между микросервисами.' },
      { owner: 'Backend', title: 'gRPC / REST эндпоинт POST /v1/notify/send', detail: 'Приём события от Ядра/Карт/Кредитов, дедупликация по correlation_id+state, маршрутизация send/edit.' },
      { owner: 'Backend', title: 'Компилятор Rich UI V2.6 + реестр эмодзи', detail: 'Подстановка переменных, циклов, условий, вечных ID иконок, авто-сканеров URL и скрытия кнопок is_hidden.' },
      { owner: 'Backend', title: 'Тестовая отправка POST /v1/notifications/test-send', detail: 'Отправка выбранного state и локали напрямую в Telegram тестировщику с песочными переменными.' },
      { owner: 'Frontend', title: 'Подключение готового Vue-модуля к реальному API', detail: 'Замена заглушек // TODO [API] в src/modules/notifications/api/notificationsApi.ts + передача JWT/ролей.' },
    ],
  },
  {
    tier: 'P2 • Ветки и безопасность',
    badgeCls: 'bg-sky-100 text-sky-800 border-sky-200',
    title: 'Удобная работа с ветками и контроль качества',
    subtitle: 'Ускоряет выкатку правок между DEV, DEMO и PROD и защищает боевой контур.',
    items: [
      { owner: 'Backend', title: 'Атомарное мульти-сохранение в 1–3 ветки (save-multi)', detail: 'Сохранение шаблона сразу в выбранные targetEnvs[] с сохранением предыдущей ревизии каждого шаблона в template_versions.' },
      { owner: 'Backend', title: 'Сравнение 3 веток + детектор новых {переменных}', detail: 'Расчёт отличий по каждому state между DEV, DEMO и PROD и перенос выбранной версии в другие ветки в 1 клик.' },
      { owner: 'Backend', title: 'Умное дублирование между разделами и микросервисами', detail: 'Копирование выбранных state с заменой префикса event_key и стартовым статусом draft.' },
      { owner: 'DevOps', title: 'Права доступа (RBAC) и аудит-лог записей в PROD', detail: 'Роли редактор / администратор, аудит автора каждого изменения и уведомления о правках PROD в рабочий чат.' },
    ],
  },
  {
    tier: 'P3 • Эксплуатация',
    badgeCls: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    title: 'Наблюдаемость и массовая локализация',
    subtitle: 'Подключается после запуска основного контура.',
    items: [
      { owner: 'Backend', title: 'Логи доставки и метрики (Prometheus / Grafana)', detail: 'Процент доставки, ошибки Telegram (403 blocked / 400 parse error / 429 rate limit), задержка в очереди.' },
      { owner: 'Frontend', title: 'Экспорт / импорт переводов (CSV / JSON) для переводчиков', detail: 'Выгрузка пустых слотов по 15 языкам и массовая заливка готовых локализаций.' },
    ],
  },
]

const DB_TABLES = [
  { name: 'microservices', cols: 'id, name, slug, proto, color', note: 'Реестр источников событий (core, cards, credits и новые).' },
  { name: 'categories', cols: 'id, service_id, name, prefix, icon', note: '24 раздела и префиксы event_key (wallet.*, cards.tx.*).' },
  { name: 'templates', cols: 'id, env, service_id, category_id, event_key, name, status, fallback_locale, custom_vars, version, author, updated_at', note: 'UNIQUE(env, event_key). Статусы: active / draft / disabled / deleted (мягкое удаление).' },
  { name: 'template_states', cols: 'id, template_id, state_key, label_ru, label_en, icon_slot, enabled, texts_jsonb, keyboard_jsonb, media_jsonb, link_preview_jsonb, delivery_jsonb', note: 'UNIQUE(template_id, state_key). Вся конфигурация конкретной фазы.' },
  { name: 'template_versions', cols: 'id, template_id, version, author, note, states_snapshot_jsonb, created_at', note: 'Архив ревизий конкретного шаблона для отката внутри студии (⏱ vN).' },
  { name: 'consistency_groups', cols: 'id, name, color, description, template_ids[], benchmark_template_id', note: 'Сквозные группы сверки с эталоном (входят в P1 • MVP).' },
  { name: 'delivery_correlations', cols: 'telegram_id, event_key, correlation_id, chat_id, message_id, ttl_delete_at', note: 'TTL-таблица (или Redis + PostgreSQL) для склейки sendMessage → editMessageText и автоудаления.' },
]

const API_ENDPOINTS = [
  { method: 'POST', path: '/v1/notify/send', purpose: 'Боевой приём события от микросервиса (gRPC/REST): event_key, state, correlation_id, variables.' },
  { method: 'GET', path: '/v1/notifications/bootstrap?env=dev', purpose: 'Загрузка микросервисов, разделов, шаблонов 3 веток (DEV/DEMO/PROD) и групп сверки.' },
  { method: 'POST', path: '/v1/notifications/templates/save-multi', purpose: 'Атомарное сохранение шаблона сразу в targetEnvs[] (1–3 ветки) + запись предыдущей ревизии в историю.' },
  { method: 'GET', path: '/v1/notifications/templates/:id/versions', purpose: 'История версий конкретного шаблона в ветке (⏱ vN) для просмотра и отката к предыдущей ревизии.' },
  { method: 'POST', path: '/v1/notifications/test-send', purpose: 'Отправка тестового сообщения из студии в Telegram с подстановкой песочных переменных и циклов.' },
  { method: 'POST', path: '/v1/notifications/microservices', purpose: 'Подключение и обновление микросервисов-источников событий.' },
  { method: 'POST', path: '/v1/notifications/categories', purpose: 'Создание и обновление разделов и префиксов event_key.' },
  { method: 'POST', path: '/v1/notifications/consistency-groups', purpose: 'Создание, обновление состава и выбор эталона в сквозных группах сверки.' },
]

const CONTRACT_NOTIFY_SEND = JSON.stringify(
  {
    event_key: 'wallet.send',
    state: 'success',
    correlation_id: 'tx_wallet_send_948201',
    recipient: { telegram_id: 100200300, preferred_locale: 'RU' },
    variables: {
      amount: '1 250,00',
      token: 'USDT',
      wallet_name: 'Основной сейф',
      network: 'TRON',
      tx_hash: '8f94e7c210b491a774c90311f89c4180ab51baf',
      tx_short: '8f94e7...b51baf',
      is_hidden: false,
      wallets: [{ address: 'TUMY...9a2K', amount: '1 250,00', currency: 'USDT' }],
    },
  },
  null,
  2,
)

const CONTRACT_SAVE_MULTI = JSON.stringify(
  {
    targetEnvs: ['dev', 'demo', 'prod'],
    template: {
      eventKey: 'wallet.send',
      serviceId: 'core',
      categoryId: 'wallet',
      status: 'active',
      fallbackLocale: 'ENG',
      states: ['...массив состояний (new, pending, processing, success, error)'],
    },
  },
  null,
  2,
)

const RICH_RULES = [
  { tag: '@@ICO_N@@ и ↳', rule: 'Компилируются в <tg-emoji emoji-id="..."> по вечным 19-значным ID эмодзи. Символ ↳ авто-маппится в слот #73; <copy icon="22"> заменяется на #77; карандаш ✏️ запрещён (использовать #29).' },
  { tag: 'TON #141 vs GRAM #140', rule: 'Критично не путать: сеть TON использует слот #141 (5224448083424751520), токен GRAM — слот #140 (5287309430927436591).' },
  { tag: '12 сканеров SCAN_*', rule: 'Ссылки на tronscan, etherscan, bscscan, arbiscan, tonviewer/tonscan, polygonscan, basescan, optimistic.etherscan, blockchair, xmrchain автоматически получают брендированную иконку сканера вместо общей #12.' },
  { tag: 'Таблицы V2.6', rule: '<table_striped>, <table> (карточка 2×2 автоматически становится зеброй), <table_borderless>. Поддерживать и <tr><td>...<td_right>...</td></tr>, и короткую запись Лево | Право. Не более 1 пилюли в <td_right>.' },
  { tag: 'Циклы и условия', rule: '{{#each wallets}}...{{/each}} с подстановкой {#} (индекс с 1), вложенных полей элемента и счётчика {wallets_count}; условные блоки {{#if var}}...{{else}}...{{/if}}.' },
  { tag: 'Лимиты Bot API 2026', rule: 'Текст ≤ 4096 симв., подпись к медиа ≤ 1024 симв. (каждый @@ICO_N@@ считается за 2 UTF-16 символа). callback_data ≤ 64 байт UTF-8. Одиночные /команды не оборачивать в <code>.' },
  { tag: 'Скрытие кнопок is_hidden', rule: 'Если у кнопки задан hideVar и бэкенд передал true/1, кнопка исключается из inline_keyboard до отправки, а соседние кнопки растягиваются.' },
  { tag: 'Безопасность (XSS allowlist)', rule: 'В превью админки действует строгий белый список тегов Telegram/V2.6 и валидация URL (https/http/tg). На сервере значения variables также обязательно экранируются.' },
]

const LAUNCH_STAGES = [
  {
    stage: 'Этап 1 • Дни 1–3',
    title: 'База данных, CRUD API, группы сверки и приём событий',
    tasks: [
      'Поднять таблицы microservices, categories, templates, template_states, template_versions, consistency_groups и delivery_correlations.',
      'Реализовать bootstrap, save-multi (атомарная запись в 1–3 ветки + запись истории ревизий) и CRUD групп сверки.',
      'Поднять эндпоинт POST /v1/notify/send с дедупликацией в Redis и очередями critical/high/normal.',
    ],
  },
  {
    stage: 'Этап 2 • Дни 4–6',
    title: 'Серверный компилятор Rich UI V2.6 и воркер Telegram',
    tasks: [
      'Портировать логику richParser.ts и payloadCompiler.ts на бэкенд (1-в-1 с превью админки).',
      'Подключить вечный словарь 19-значных custom_emoji_id (custom emoji) и авто-детектор 12 сканеров.',
      'Реализовать склейку sendMessage → editMessageText по correlation_id, TTL deleteMessage и test-send.',
    ],
  },
  {
    stage: 'Этап 3 • Дни 7–8',
    title: 'Интеграция готового Frontend-модуля',
    tasks: [
      'Забрать папку src/modules/notifications/ из этого репозитория (Vue 3.5 + TypeScript + Tailwind CSS).',
      'Заменить заглушки // TODO [API] в api/notificationsApi.ts на реальные HTTP-вызовы + авторизацию админки.',
      'Проверить на DEMO полный цикл: правка в студии → тест в ТГ → «Сверка» с эталоном → сравнение веток → запись в PROD.',
    ],
  },
  {
    stage: 'Этап 4 • День 9–10',
    title: 'Миграция боевых микросервисов и запуск',
    tasks: [
      'Переключить первые события Ядра (wallet.send, wallet.deposit) на POST /v1/notify/send.',
      'Проверить откат шаблона по истории ревизий (⏱ vN) и алерты по ошибкам 400/429 в мониторинге.',
      'Поэтапно перевести остальные разделы Ядра, Карт и Кредитов.',
    ],
  },
]

const HANDOFF_CHECKLIST = [
  { id: 'c1', text: 'Утверждён контракт POST /v1/notify/send (event_key + state + correlation_id + variables)' },
  { id: 'c2', text: 'Согласованы 3 ветки (DEV / DEMO / PROD), мульти-сохранение (save-multi) и мягкое удаление (status=deleted)' },
  { id: 'c3', text: 'Подтверждён скоуп P1 • MVP включая сквозные «Группы сверки» с эталоном' },
  { id: 'c4', text: 'Проверена привязка вечных ID кастом-иконок (TON #141 vs GRAM #140 и 12 сканеров) и 24 раздела' },
  { id: 'c5', text: 'Передан репозиторий paulishqq/notifications и ссылка на live-стенд команде разработки' },
]

const CHECKLIST_STORAGE_KEY = 'ns_notifications_handoff_checks_v1'
function loadChecks(): Record<string, boolean> {
  if (typeof window === 'undefined' || !window.localStorage) return {}
  try {
    return JSON.parse(window.localStorage.getItem(CHECKLIST_STORAGE_KEY) || '{}') as Record<string, boolean>
  } catch {
    return {}
  }
}

const checkedMap = ref<Record<string, boolean>>(loadChecks())
watch(
  checkedMap,
  (val) => {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(val))
      } catch {
        // ignore
      }
    }
  },
  { deep: true },
)

const checkedCount = computed(() => HANDOFF_CHECKLIST.filter((i) => checkedMap.value[i.id]).length)

function copyText(text: string, label: string): void {
  void store.copyToClipboard(text, label)
}

function buildFullMarkdown(): string {
  const out: string[] = [
    '# Сервис нотификаций (V2.6) — Документация для разработчиков',
    '',
    '## 1. Фундамент бэкенда (P0 — заложить в первую очередь)',
    '',
  ]
  for (const p of P0_PILLARS) {
    out.push('### ' + p.num + '. ' + p.title)
    out.push(p.summary)
    for (const pt of p.points) out.push('- ' + pt)
    out.push('> **Критично:** ' + p.criticalNote)
    out.push('')
  }
  out.push('## 2. Приоритеты реализации (P1 → P3)')
  out.push('')
  for (const g of PRIORITY_GROUPS) {
    out.push('### ' + g.tier + ': ' + g.title)
    for (const it of g.items) out.push('- **[' + it.owner + '] ' + it.title + '** — ' + it.detail)
    out.push('')
  }
  out.push('## 3. Таблицы БД и API-контракты')
  out.push('')
  for (const t of DB_TABLES) out.push('- **' + t.name + '** (`' + t.cols + '`) — ' + t.note)
  out.push('')
  for (const ep of API_ENDPOINTS) out.push('- `' + ep.method + ' ' + ep.path + '` — ' + ep.purpose)
  out.push('')
  out.push('```json')
  out.push(CONTRACT_NOTIFY_SEND)
  out.push('```')
  out.push('')
  out.push('```json')
  out.push(CONTRACT_SAVE_MULTI)
  out.push('```')
  out.push('')
  out.push('## 4. Правила компилятора Rich UI V2.6 и Telegram Bot API 2026')
  out.push('')
  for (const r of RICH_RULES) out.push('- **' + r.tag + ':** ' + r.rule)
  out.push('')
  out.push('## 5. План запуска (Этапы 1 → 4)')
  out.push('')
  for (const st of LAUNCH_STAGES) {
    out.push('### ' + st.stage + ' — ' + st.title)
    for (const t of st.tasks) out.push('- [ ] ' + t)
    out.push('')
  }
  return out.join('\n')
}
</script>

<template>
  <section class="flex-1 flex flex-col min-w-0 bg-slate-50/70 overflow-hidden">
    <!-- Шапка документации -->
    <div class="px-4 sm:px-7 pt-4 pb-3 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
      <div>
        <div class="flex items-center gap-2 flex-wrap">
          <span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-900 text-white">📐 Handoff V2.6</span>
          <h1 class="text-lg sm:text-xl font-bold text-slate-900">Документация для разработчиков</h1>
        </div>
        <p class="text-xs text-slate-500 mt-0.5">
          Структурированное ТЗ по приоритетам: с чего начинать бэкенд, контракты, компилятор Rich UI V2.6 и интеграция Vue-модуля
        </p>
      </div>

      <div class="flex items-center gap-2 flex-wrap">
        <button
          type="button"
          class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-2xs cursor-pointer"
          @click="copyText(buildFullMarkdown(), 'Полное ТЗ в формате Markdown')"
        >
          📋 Скопировать всё ТЗ (Markdown)
        </button>
        <button
          type="button"
          class="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          @click="emit('backToApp')"
        >
          ← К уведомлениям
        </button>
      </div>
    </div>

    <!-- Навигация по 5 разделам -->
    <div class="px-4 sm:px-7 py-2.5 bg-white/90 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto shrink-0">
      <button
        v-for="tab in TABS"
        :key="tab.key"
        type="button"
        class="px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer inline-flex items-center gap-1.5 border"
        :class="
          activeTab === tab.key
            ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
        "
        @click="activeTab = tab.key"
      >
        <span>{{ tab.label }}</span>
        <span
          v-if="tab.badge"
          class="px-1.5 py-0.5 rounded-md text-[10px] font-bold"
          :class="activeTab === tab.key ? 'bg-emerald-500 text-slate-950' : 'bg-emerald-100 text-emerald-800'"
        >
          {{ tab.badge }}
        </span>
      </button>
    </div>

    <!-- Основной контент -->
    <div class="flex-1 overflow-y-auto px-4 sm:px-7 py-5">
      <div class="max-w-6xl mx-auto space-y-5">

        <!-- ВКЛАДКА 1: P0 ФУНДАМЕНТ БЭКЕНДА (1 -> 5) -->
        <template v-if="activeTab === 'p0'">
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div class="bg-white rounded-2xl border border-slate-200 p-3.5">
              <div class="text-[11px] font-semibold text-slate-400 uppercase">Охват системы</div>
              <div class="text-lg font-extrabold text-slate-900 mt-0.5">3 сервиса • 24 раздела</div>
              <div class="text-[11px] text-slate-500">Ядро (14), Карты (5), Кредиты (5)</div>
            </div>
            <div class="bg-white rounded-2xl border border-slate-200 p-3.5">
              <div class="text-[11px] font-semibold text-slate-400 uppercase">Ветки окружений</div>
              <div class="text-lg font-extrabold text-slate-900 mt-0.5">3 ветки</div>
              <div class="text-[11px] text-slate-500">DEV → DEMO → PROD (Релиз)</div>
            </div>
            <div class="bg-white rounded-2xl border border-slate-200 p-3.5">
              <div class="text-[11px] font-semibold text-slate-400 uppercase">Локализация</div>
              <div class="text-lg font-extrabold text-slate-900 mt-0.5">15 языков + Fallback</div>
              <div class="text-[11px] text-slate-500">Резолв на уровне каждого state</div>
            </div>
            <div class="bg-white rounded-2xl border border-slate-200 p-3.5">
              <div class="text-[11px] font-semibold text-slate-400 uppercase">Готовый Frontend</div>
              <div class="text-lg font-extrabold text-emerald-700 mt-0.5">Vue 3.5 + TS</div>
              <div class="text-[11px] text-slate-500">Изолированный модуль + API-адаптер</div>
            </div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <div class="text-xs font-bold uppercase tracking-wider text-slate-400">Поток доставки уведомления (End-to-End)</div>
            <div class="grid grid-cols-1 md:grid-cols-5 gap-2.5">
              <div
                v-for="s in DATA_FLOW_STEPS"
                :key="s.step"
                class="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-col gap-1"
              >
                <div class="flex items-center gap-2">
                  <span class="w-5 h-5 rounded-full bg-slate-900 text-white text-[10px] font-bold flex items-center justify-center shrink-0">{{ s.step }}</span>
                  <span class="text-xs font-bold text-slate-900">{{ s.title }}</span>
                </div>
                <p class="text-[11px] text-slate-600 leading-snug">{{ s.desc }}</p>
              </div>
            </div>
          </div>

          <div class="space-y-3">
            <div class="flex items-center justify-between">
              <h2 class="text-sm font-bold text-slate-900">Архитектурно самое главное — заложить на бэкенде (1 → 5)</h2>
              <span class="px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold">P0 • Обязательный фундамент</span>
            </div>

            <div
              v-for="pillar in P0_PILLARS"
              :key="pillar.num"
              class="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-3"
            >
              <div class="flex items-start gap-3">
                <span class="w-9 h-9 rounded-xl bg-slate-900 text-emerald-400 font-mono font-extrabold text-sm flex items-center justify-center shrink-0">
                  {{ pillar.num }}
                </span>
                <div class="min-w-0">
                  <h3 class="text-sm sm:text-base font-bold text-slate-900">{{ pillar.title }}</h3>
                  <p class="text-xs text-slate-600 mt-0.5">{{ pillar.summary }}</p>
                </div>
              </div>

              <ul class="grid grid-cols-1 md:grid-cols-2 gap-2 pl-0 sm:pl-12 text-xs text-slate-700">
                <li
                  v-for="(pt, idx) in pillar.points"
                  :key="idx"
                  class="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 leading-relaxed flex items-start gap-2"
                >
                  <span class="text-emerald-600 font-bold shrink-0">✓</span>
                  <span>{{ pt }}</span>
                </li>
              </ul>

              <div class="sm:ml-12 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
                ⚠️ <b>Не забыть заложить:</b> {{ pillar.criticalNote }}
              </div>
            </div>
          </div>
        </template>

        <!-- ВКЛАДКА 2: ПО ЗНАЧИМОСТИ (P1 -> P3) -->
        <template v-else-if="activeTab === 'priority'">
          <div
            v-for="grp in PRIORITY_GROUPS"
            :key="grp.tier"
            class="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-3.5"
          >
            <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="px-2.5 py-0.5 rounded-lg border text-xs font-extrabold" :class="grp.badgeCls">{{ grp.tier }}</span>
                  <h2 class="text-sm sm:text-base font-bold text-slate-900">{{ grp.title }}</h2>
                </div>
                <p class="text-xs text-slate-500 mt-0.5">{{ grp.subtitle }}</p>
              </div>
              <span class="text-xs font-semibold text-slate-400">{{ grp.items.length }} задач</span>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              <div
                v-for="(item, idx) in grp.items"
                :key="idx"
                class="p-3.5 rounded-xl bg-slate-50 border border-slate-200/90 space-y-1.5"
              >
                <div class="flex items-center justify-between gap-2">
                  <span class="text-xs font-bold text-slate-900">{{ item.title }}</span>
                  <span
                    class="px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0"
                    :class="item.owner === 'Backend' ? 'bg-slate-900 text-white' : item.owner === 'Frontend' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'"
                  >
                    {{ item.owner }}
                  </span>
                </div>
                <p class="text-[11.5px] text-slate-600 leading-relaxed">{{ item.detail }}</p>
              </div>
            </div>
          </div>
        </template>

        <!-- ВКЛАДКА 3: БД И API-КОНТРАКТЫ -->
        <template v-else-if="activeTab === 'api'">
          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
            <div class="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 class="text-sm font-bold text-slate-900">🗄 Рекомендуемая схема БД (PostgreSQL + Redis)</h2>
              <span class="text-[11px] font-mono text-slate-400">7 сущностей</span>
            </div>
            <div class="divide-y divide-slate-100 text-xs">
              <div v-for="t in DB_TABLES" :key="t.name" class="px-5 py-3 grid grid-cols-1 md:grid-cols-12 gap-2 items-start">
                <div class="md:col-span-3 font-mono font-bold text-emerald-800">{{ t.name }}</div>
                <div class="md:col-span-5 font-mono text-[11px] text-slate-600 break-words">{{ t.cols }}</div>
                <div class="md:col-span-4 text-slate-600">{{ t.note }}</div>
              </div>
            </div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
            <div class="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 class="text-sm font-bold text-slate-900">🔌 Ключевые REST / gRPC эндпоинты</h2>
              <span class="text-[11px] font-mono text-slate-400">см. api/notificationsApi.ts</span>
            </div>
            <div class="divide-y divide-slate-100 text-xs">
              <div v-for="ep in API_ENDPOINTS" :key="ep.path" class="px-5 py-3 flex flex-col sm:flex-row sm:items-center gap-2">
                <div class="flex items-center gap-2 sm:w-96 shrink-0">
                  <span
                    class="px-2 py-0.5 rounded font-mono text-[10px] font-extrabold"
                    :class="ep.method === 'GET' ? 'bg-sky-100 text-sky-800' : 'bg-emerald-100 text-emerald-800'"
                  >
                    {{ ep.method }}
                  </span>
                  <code class="font-mono font-semibold text-slate-800 text-[11.5px]">{{ ep.path }}</code>
                </div>
                <div class="text-slate-600">{{ ep.purpose }}</div>
              </div>
            </div>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
            <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col">
              <div class="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <span class="font-bold text-slate-900 font-mono">POST /v1/notify/send</span>
                <button type="button" class="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold cursor-pointer" @click="copyText(CONTRACT_NOTIFY_SEND, 'JSON /v1/notify/send')">❐ Копировать</button>
              </div>
              <pre class="p-4 bg-slate-900 text-slate-100 font-mono text-[11px] leading-relaxed overflow-x-auto flex-1">{{ CONTRACT_NOTIFY_SEND }}</pre>
            </div>

            <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col">
              <div class="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <span class="font-bold text-slate-900 font-mono">POST /v1/notifications/templates/save-multi</span>
                <button type="button" class="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold cursor-pointer" @click="copyText(CONTRACT_SAVE_MULTI, 'JSON save-multi')">❐ Копировать</button>
              </div>
              <pre class="p-4 bg-slate-900 text-slate-100 font-mono text-[11px] leading-relaxed overflow-x-auto flex-1">{{ CONTRACT_SAVE_MULTI }}</pre>
            </div>
          </div>
        </template>

        <!-- ВКЛАДКА 4: RICH UI V2.6 И TELEGRAM BOT API 2026 -->
        <template v-else-if="activeTab === 'rich'">
          <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-3">
            <div>
              <h2 class="text-sm sm:text-base font-bold text-slate-900">🎨 Что должен уметь серверный компилятор Rich UI V2.6</h2>
              <p class="text-xs text-slate-500 mt-0.5">
                Эталонная TypeScript-реализация с белым списком тегов (XSS-защита) уже написана в <code class="font-mono text-emerald-700">utils/richParser.ts</code>, <code class="font-mono text-emerald-700">utils/payloadCompiler.ts</code> и <code class="font-mono text-emerald-700">utils/uxLinter.ts</code> — бэкенд должен повторять эту логику 1-в-1.
              </p>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div v-for="r in RICH_RULES" :key="r.tag" class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div class="font-mono font-bold text-emerald-800">{{ r.tag }}</div>
                <p class="text-slate-700 leading-relaxed">{{ r.rule }}</p>
              </div>
            </div>
          </div>
        </template>

        <!-- ВКЛАДКА 5: ПЛАН ЗАПУСКА (4 ЭТАПА) + СБРОС ДЕМО + ЧЕК-ЛИСТ -->
        <template v-else>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div
              v-for="st in LAUNCH_STAGES"
              :key="st.stage"
              class="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-2.5"
            >
              <div>
                <span class="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10.5px] font-bold">{{ st.stage }}</span>
                <h3 class="text-sm font-bold text-slate-900 mt-1.5">{{ st.title }}</h3>
              </div>
              <ul class="space-y-1.5 text-xs text-slate-700">
                <li v-for="(t, i) in st.tasks" :key="i" class="flex items-start gap-2">
                  <span class="text-slate-400 font-mono">{{ i + 1 }}.</span>
                  <span>{{ t }}</span>
                </li>
              </ul>
            </div>
          </div>

          <!-- Сброс локального демо-кэша браузера -->
          <div class="bg-white rounded-2xl border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>💾 Локальные изменения прототипа сохраняются в <code>localStorage</code> браузера. Горячая клавиша сохранения: <b>Ctrl + S</b>.</span>
            <div class="flex items-center gap-1.5">
              <button
                v-if="!confirmResetDemo"
                type="button"
                class="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-rose-50 hover:text-rose-700 font-semibold text-slate-600 cursor-pointer"
                @click="confirmResetDemo = true"
              >
                ↺ Сбросить демо-данные
              </button>
              <template v-else>
                <button
                  type="button"
                  class="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-semibold cursor-pointer"
                  @click="store.resetDemoData(); confirmResetDemo = false"
                >
                  Точно сбросить
                </button>
                <button
                  type="button"
                  class="px-2 py-1 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                  @click="confirmResetDemo = false"
                >
                  Отмена
                </button>
              </template>
            </div>
          </div>

          <!-- Интерактивный чек-лист перед передачей -->
          <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-3 text-xs">
            <div class="flex items-center justify-between flex-wrap gap-2">
              <div>
                <h2 class="text-sm font-bold text-slate-900">✅ Чек-лист перед передачей в разработку</h2>
                <p class="text-slate-500">Отметки сохраняются локально в браузере</p>
              </div>
              <span class="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">
                Готово: {{ checkedCount }} / {{ HANDOFF_CHECKLIST.length }}
              </span>
            </div>
            <div class="space-y-1.5">
              <label
                v-for="item in HANDOFF_CHECKLIST"
                :key="item.id"
                class="p-2.5 rounded-xl border flex items-center gap-2.5 cursor-pointer transition"
                :class="checkedMap[item.id] ? 'bg-emerald-50/60 border-emerald-200 text-slate-500 line-through' : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-white'"
              >
                <input v-model="checkedMap[item.id]" type="checkbox" class="w-4 h-4 accent-emerald-600 shrink-0" />
                <span>{{ item.text }}</span>
              </label>
            </div>
          </div>
        </template>

      </div>
    </div>
  </section>
</template>
