/**
 * @module notifications/constants
 * Статические справочники прототипа и дизайн-системы Rich UI V2.6:
 * - 3 ветки окружений (DEV / DEMO / PROD)
 * - 15 продуктовых локалей и 24 раздела по 3 микросервисам (Ядро, Карты, Кредиты)
 * - Реестр вечных 19-значных custom_emoji_id (custom emoji): критично разделять TON #141 и GRAM #140
 * - Демо-каталог начальных шаблонов (используется, пока bootstrap() в notificationsApi возвращает null)
 */

import type {
  CategoryIconKey,
  CategoryItem,
  ConsistencyGroup,
  DeliveryOptions,
  EnvironmentMeta,
  LocaleCode,
  LocaleMeta,
  LoopVariableConfig,
  MessageEffectMeta,
  MicroserviceItem,
  NotificationTemplate,
  CustomIconMeta,
  StateColorKey,
  TemplateStateItem,
} from './types'

/** Конфигурация 3 веток окружений для фильтров таблицы, модалки сохранения и окна сравнения веток. */
export const ENVIRONMENTS: EnvironmentMeta[] = [
  { key: 'dev', label: 'DEV • Разработка', short: 'DEV', dotClass: 'bg-sky-500', description: 'Рабочая ветка создания новых уведомлений, переменных и вычитки текстов.' },
  { key: 'demo', label: 'DEMO • Демо-стенд', short: 'DEMO', dotClass: 'bg-purple-500', description: 'Демонстрационная ветка для проверки, ревью и презентаций.' },
  { key: 'prod', label: 'PROD • Продакшен (Релиз)', short: 'PROD', dotClass: 'bg-emerald-600', description: 'Боевая релизная ветка реальных пользователей.' },
]

/**
 * Автоматически подбирает цвет бейджа фазы state в таблице по смыслу системного ключа.
 * Используется вместо ручного селектора цвета (на рендер в Telegram не влияет).
 */
export function resolveStateColor(stateKey: string, fallback: StateColorKey = 'slate'): StateColorKey {
  const k = stateKey.toLowerCase()
  if (k.includes('success') || k.includes('done') || k.includes('ok') || k.includes('paid')) return 'emerald'
  if (k.includes('err') || k.includes('fail') || k.includes('reject') || k.includes('risk') || k.includes('alert')) return 'rose'
  if (k.includes('pend') || k.includes('wait') || k.includes('warn') || k.includes('margin')) return 'amber'
  if (k.includes('proc') || k.includes('progress')) return 'indigo'
  if (k.includes('new') || k.includes('create') || k.includes('init')) return 'blue'
  return fallback
}

export const PRODUCT_LOCALES: LocaleMeta[] = [
  { code: 'RU', label: 'Русский', nativeName: 'Русский' },
  { code: 'ENG', label: 'Английский', nativeName: 'English' },
  { code: 'UK', label: 'Украинский', nativeName: 'Українська' },
  { code: 'KZ', label: 'Казахский', nativeName: 'Қазақша' },
  { code: 'UZ', label: 'Узбекский', nativeName: 'Oʻzbekcha' },
  { code: 'ES', label: 'Испанский', nativeName: 'Español' },
  { code: 'PT', label: 'Португальский', nativeName: 'Português' },
  { code: 'DE', label: 'Немецкий', nativeName: 'Deutsch' },
  { code: 'FR', label: 'Французский', nativeName: 'Français' },
  { code: 'IT', label: 'Итальянский', nativeName: 'Italiano' },
  { code: 'TR', label: 'Турецкий', nativeName: 'Türkçe' },
  { code: 'AR', label: 'Арабский', nativeName: 'العربية' },
  { code: 'ZH', label: 'Китайский', nativeName: '中文' },
  { code: 'HI', label: 'Хинди', nativeName: 'हिन्दी' },
  { code: 'VI', label: 'Вьетнамский', nativeName: 'Tiếng Việt' },
]

export const CUSTOM_ICONS: CustomIconMeta[] = [
  { slot: 3, label: 'Кошельки', category: 'ui', shortBadge: '👛', color: '#047857', customEmojiId: '5206313142363135515' },
  { slot: 4, label: 'Обмен', category: 'ui', shortBadge: '🔄', color: '#4338ca', customEmojiId: '5246774727883652347' },
  { slot: 5, label: 'AML / Щит', category: 'ui', shortBadge: '🛡', color: '#b91c1c', customEmojiId: '5247100668656781899' },
  { slot: 7, label: 'Поддержка', category: 'ui', shortBadge: '💬', color: '#0369a1', customEmojiId: '5314763403049340388' },
  { slot: 8, label: 'Создать+', category: 'ui', shortBadge: '➕', color: '#047857', customEmojiId: '5278551434265133654' },
  { slot: 9, label: 'Чек / Счёт', category: 'ui', shortBadge: '🧾', color: '#b45309', customEmojiId: '5246746174941065006' },
  { slot: 10, label: 'Энергия', category: 'ui', shortBadge: '⚡', color: '#a16207', customEmojiId: '5233709523268568026' },
  { slot: 12, label: 'Инструкция', category: 'ui', shortBadge: '📘', color: '#1d4ed8', customEmojiId: '5314392502558559183' },
  { slot: 17, label: 'Отправка', category: 'ui', shortBadge: '📤', color: '#4338ca', customEmojiId: '5276273486690549088' },
  { slot: 18, label: 'Депозит / Вход', category: 'ui', shortBadge: '📥', color: '#047857', customEmojiId: '5278288002446032357' },
  { slot: 24, label: 'Замок / Безопасность', category: 'ui', shortBadge: '🔒', color: '#be123c', customEmojiId: '5247111470499525980' },
  { slot: 28, label: 'Уведомление', category: 'ui', shortBadge: '🔔', color: '#0f766e', customEmojiId: '5278333005113363330' },
  { slot: 29, label: 'Опции / Шестерёнка', category: 'ui', shortBadge: '⚙️', color: '#1d4ed8', customEmojiId: '5233284007973652242' },
  { slot: 30, label: 'Детали / Поиск', category: 'ui', shortBadge: '🔍', color: '#334155', customEmojiId: '5231071081908962475' },
  { slot: 31, label: 'Готово / Успешно', category: 'ui', shortBadge: '✅', color: '#047857', customEmojiId: '5231284601913115176' },
  { slot: 32, label: 'Внимание', category: 'ui', shortBadge: '⚠️', color: '#b45309', customEmojiId: '5246864406800791859' },
  { slot: 33, label: 'Отмена / Ошибка', category: 'ui', shortBadge: '✖️', color: '#be123c', customEmojiId: '5233195626136638620' },
  { slot: 46, label: 'Таймер / Ожидание', category: 'ui', shortBadge: '⏳', color: '#b45309', customEmojiId: '5293994852466335529' },
  { slot: 73, label: 'Статус ↳', category: 'ui', shortBadge: '↳', color: '#475569', customEmojiId: '5221973499362457691' },
  { slot: 74, label: 'Группы кошельков', category: 'ui', shortBadge: '🗂', color: '#0f766e', customEmojiId: '5222161395591722028' },
  { slot: 75, label: 'Управление доступом', category: 'ui', shortBadge: '🔑', color: '#4338ca', customEmojiId: '5222112248280951422' },
  { slot: 76, label: 'История операций', category: 'ui', shortBadge: '🕘', color: '#334155', customEmojiId: '5222211745493331778' },
  { slot: 77, label: 'Копировать', category: 'ui', shortBadge: '📋', color: '#3730a3', customEmojiId: '5222131945000972063' },
  { slot: 78, label: 'QR-код', category: 'ui', shortBadge: '▦', color: '#0f172a', customEmojiId: '5222465509341049001' },
  { slot: 107, label: 'Bitcoin (BTC)', category: 'network', shortBadge: '₿', color: '#c2410c', customEmojiId: '5226909146929986539' },
  { slot: 113, label: 'Ethereum (ETH)', category: 'network', shortBadge: 'Ξ', color: '#4338ca', customEmojiId: '5224530417947801871' },
  { slot: 121, label: 'BNB Chain (BNB)', category: 'network', shortBadge: 'BNB', color: '#ca8a04', customEmojiId: '5226706600567274829' },
  { slot: 122, label: 'TRON (TRX)', category: 'network', shortBadge: 'TRX', color: '#dc2626', customEmojiId: '5224459439318268931' },
  { slot: 123, label: 'Solana (SOL)', category: 'network', shortBadge: 'SOL', color: '#7c3aed', customEmojiId: '5224221665633795001' },
  { slot: 124, label: 'Polygon (POL)', category: 'network', shortBadge: 'POL', color: '#7e22ce', customEmojiId: '5224244141197654442' },
  { slot: 126, label: 'Litecoin (LTC)', category: 'network', shortBadge: 'LTC', color: '#475569', customEmojiId: '5226732288766675271' },
  { slot: 133, label: 'Monero (XMR)', category: 'network', shortBadge: 'XMR', color: '#ea580c', customEmojiId: '5226550963837368720' },
  { slot: 134, label: 'Base (BASE)', category: 'network', shortBadge: 'BASE', color: '#2563eb', customEmojiId: '5289827978274971939' },
  { slot: 138, label: 'Arbitrum (ARB)', category: 'network', shortBadge: 'ARB', color: '#0284c7', customEmojiId: '5226542047485262361' },
  { slot: 139, label: 'Optimism (OP)', category: 'network', shortBadge: 'OP', color: '#dc2626', customEmojiId: '5287726223143776300' },
  { slot: 140, label: 'GRAM токен', category: 'network', shortBadge: 'GRM', color: '#334155', customEmojiId: '5287309430927436591' },
  { slot: 141, label: 'TON сеть', category: 'network', shortBadge: '💎', color: '#0284c7', customEmojiId: '5224448083424751520' },
  { slot: 201, label: 'Tronscan', category: 'scanner', shortBadge: '🔎', color: '#dc2626', customEmojiId: '5224459439318268931' },
  { slot: 202, label: 'Etherscan', category: 'scanner', shortBadge: '🔎', color: '#3730a3', customEmojiId: '5235912991815270744' },
  { slot: 203, label: 'Tonviewer', category: 'scanner', shortBadge: '🔎', color: '#0284c7', customEmojiId: '5222255953591713745' },
  { slot: 204, label: 'BscScan', category: 'scanner', shortBadge: '🔎', color: '#ca8a04', customEmojiId: '5235560997770529824' },
  { slot: 205, label: 'Arbiscan', category: 'scanner', shortBadge: '🔎', color: '#0284c7', customEmojiId: '5222381521255572272' },
  { slot: 206, label: 'Polygonscan', category: 'scanner', shortBadge: '🔎', color: '#7e22ce', customEmojiId: '5222316078838885501' },
  { slot: 207, label: 'Basescan', category: 'scanner', shortBadge: '🔎', color: '#2563eb', customEmojiId: '5222226052029392703' },
  { slot: 208, label: 'Optimism Scan', category: 'scanner', shortBadge: '🔎', color: '#dc2626', customEmojiId: '5222302300583799570' },
  { slot: 209, label: 'Blockchair / LTC', category: 'scanner', shortBadge: '🔎', color: '#475569', customEmojiId: '5222054399366440666' },
  { slot: 210, label: 'XMRChain', category: 'scanner', shortBadge: '🔎', color: '#ea580c', customEmojiId: '5222461038280095608' },
  { slot: 211, label: 'Zcash Explorer', category: 'scanner', shortBadge: '🔎', color: '#ca8a04', customEmojiId: '5222254836900212028' },
  { slot: 212, label: 'Snowtrace (AVAX)', category: 'scanner', shortBadge: '🔎', color: '#dc2626', customEmojiId: '5224527389995870974' },
  { slot: 213, label: 'Purrsec (Hyper)', category: 'scanner', shortBadge: '🔎', color: '#0d9488', customEmojiId: '5222388109735406219' },
]

export const MESSAGE_EFFECTS: MessageEffectMeta[] = [
  { id: '', key: '', label: 'Без эффекта', emoji: '—' },
  { id: '5046509860389126442', key: 'confetti', label: 'Конфетти', emoji: '🎉' },
  { id: '5104841245755180586', key: 'fire', label: 'Огонь', emoji: '🔥' },
  { id: '5159385139981059251', key: 'heart', label: 'Сердце', emoji: '❤️' },
  { id: '5107584321108051014', key: 'like', label: 'Супер', emoji: '👍' },
  { id: '5046589136895476101', key: 'diamond', label: 'Алмаз', emoji: '💎' },
]

export const CATEGORY_SVGS: Record<CategoryIconKey, string> = {
  wallet: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/><path d="M16 12h2"/></svg>',
  swap: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m17 3 4 4-4 4"/><path d="M3 7h18"/><path d="m7 21-4-4 4-4"/><path d="M21 17H3"/></svg>',
  transit: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M15 12h6"/><circle cx="15" cy="12" r="1.5"/></svg>',
  mass: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="14" height="11" rx="2"/><path d="M7 19h12a2 2 0 0 0 2-2V9"/><path d="M9 10h2"/></svg>',
  aml: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3 4 7v5c0 5 3.5 8.5 8 9 4.5-.5 8-4 8-9V7l-8-4Z"/><path d="m9.5 12 2 2 3.5-3.5"/></svg>',
  check: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z"/><path d="M9 8h6M9 12h6"/></svg>',
  energy: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z"/></svg>',
  monitor: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>',
  contacts: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="10" r="2.5"/><path d="M8 16c1-1.8 7-1.8 8 0"/></svg>',
  book: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M12 12v2"/></svg>',
  ref: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="8" r="3"/><path d="M3 19c1.2-3 10.8-3 12 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 18c1-.8 4-.8 5 1"/></svg>',
  settings: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41"/></svg>',
  card: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/></svg>',
  credit: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M9 15 15 9"/><circle cx="9.5" cy="9.5" r=".8" fill="currentColor"/><circle cx="14.5" cy="14.5" r=".8" fill="currentColor"/></svg>',
  common: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
  other: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/></svg>',
}

export const INITIAL_MICROSERVICES: MicroserviceItem[] = [
  { id: 'core', name: 'Ядро', slug: 'core-service', proto: 'gRPC • Активен', color: '#10b981' },
  { id: 'cards', name: 'Карты', slug: 'cards-service', proto: 'REST • Активен', color: '#3b82f6' },
  { id: 'credits', name: 'Кредиты', slug: 'credits-service', proto: 'gRPC • Активен', color: '#8b5cf6' },
]

export const INITIAL_CATEGORIES: CategoryItem[] = [
  // 14 разделов микросервиса «Ядро» (строго по меню бота)
  { id: 'wallet', serviceId: 'core', name: 'Кошелёк', prefix: 'wallet.', icon: 'wallet' },
  { id: 'swap', serviceId: 'core', name: 'Обмены', prefix: 'swap.', icon: 'swap' },
  { id: 'transit', serviceId: 'core', name: 'Транзитные кошельки', prefix: 'transit.', icon: 'transit' },
  { id: 'mass', serviceId: 'core', name: 'Массовые операции', prefix: 'mass.', icon: 'mass' },
  { id: 'aml', serviceId: 'core', name: 'AML-проверка', prefix: 'aml.', icon: 'aml' },
  { id: 'pay', serviceId: 'core', name: 'Чеки и счета', prefix: 'pay.', icon: 'check' },
  { id: 'energy', serviceId: 'core', name: 'Покупка энергии', prefix: 'energy.', icon: 'energy' },
  { id: 'mon', serviceId: 'core', name: 'Мониторинг', prefix: 'mon.', icon: 'monitor' },
  { id: 'cnt', serviceId: 'core', name: 'Контакты', prefix: 'cnt.', icon: 'contacts' },
  { id: 'bk', serviceId: 'core', name: 'Бухгалтерия', prefix: 'bk.', icon: 'book' },
  { id: 'ref', serviceId: 'core', name: 'Реферальная система', prefix: 'ref.', icon: 'ref' },
  { id: 'settings', serviceId: 'core', name: 'Настройки', prefix: 'settings.', icon: 'settings' },
  { id: 'common', serviceId: 'core', name: 'Общее', prefix: 'common.', icon: 'common' },
  { id: 'other', serviceId: 'core', name: 'Другое', prefix: 'other.', icon: 'other' },
  // 5 разделов микросервиса «Карты»
  { id: 'c_issue', serviceId: 'cards', name: 'Выпуск и обслуживание', prefix: 'cards.issue.', icon: 'card' },
  { id: 'c_tx', serviceId: 'cards', name: 'Операции и 3D-Secure', prefix: 'cards.tx.', icon: 'aml' },
  { id: 'c_limit', serviceId: 'cards', name: 'Лимиты и пополнение', prefix: 'cards.limit.', icon: 'wallet' },
  { id: 'c_common', serviceId: 'cards', name: 'Общее', prefix: 'cards.common.', icon: 'common' },
  { id: 'c_other', serviceId: 'cards', name: 'Другое', prefix: 'cards.other.', icon: 'other' },
  // 5 разделов микросервиса «Кредиты»
  { id: 'cr_orig', serviceId: 'credits', name: 'Заявки и выдача', prefix: 'credits.orig.', icon: 'credit' },
  { id: 'cr_pay', serviceId: 'credits', name: 'График и погашение', prefix: 'credits.pay.', icon: 'check' },
  { id: 'cr_ltv', serviceId: 'credits', name: 'Залог и LTV', prefix: 'credits.ltv.', icon: 'aml' },
  { id: 'cr_common', serviceId: 'credits', name: 'Общее', prefix: 'credits.common.', icon: 'common' },
  { id: 'cr_other', serviceId: 'credits', name: 'Другое', prefix: 'credits.other.', icon: 'other' },
]

function makeSvgBanner(title: string, sub: string, c1: string, c2: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="280" viewBox="0 0 760 280"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs><rect width="760" height="280" fill="url(#g)"/><circle cx="660" cy="45" r="105" fill="rgba(255,255,255,0.08)"/><text x="38" y="125" font-family="sans-serif" font-size="28" font-weight="bold" fill="#fff">${title}</text><text x="38" y="166" font-family="sans-serif" font-size="16" fill="rgba(255,255,255,0.88)">${sub}</text><text x="38" y="246" font-family="monospace" font-size="12" fill="rgba(255,255,255,0.65)">NovaPay V2.6 • NOTIFICATION SERVICE</text></svg>`
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg)
}

export const PRESET_BANNERS = [
  { label: '⚡ Энергия −3%', url: makeSvgBanner('Экономия 3% на энергии TRON', 'Автопополнение с Комиссионного кошелька без сжигания TRX', '#065f46', '#0f172a') },
  { label: '📥 Пополнение', url: makeSvgBanner('Пополнение зачислено', 'Средства подтверждены в сети и доступны на балансе', '#047857', '#0d9488') },
  { label: '🛡 AML Контроль', url: makeSvgBanner('AML-контроль транзакции', 'Проверка чистоты активов и источника средств', '#991b1b', '#1e293b') },
]

export const DEFAULT_SANDBOX_VARS: Record<string, string> = {
  amount: '1 250,00',
  token: 'USDT',
  usd_amount: '1 250,00',
  wallet_name: 'Основной сейф',
  network: 'TRON',
  tx_hash: '8f94e7c210b491a774c90311f89c4180ab51baf',
  tx_short: '8f94e7...b51baf',
  error_reason: 'Недостаточно энергии в сети для вызова контракта',
  fee_saved: '3,40 USDT',
  risk_score: '84',
  ip_address: '185.220.101.44',
  card_last4: '4829',
  code_3ds: '739 104',
  ltv_percent: '81,5',
  is_hidden: 'false',
}

export const INITIAL_LOOP_VARS: Record<string, LoopVariableConfig> = {
  wallets: {
    key: 'wallets',
    label: 'Кошельки',
    fields: ['address', 'amount', 'currency'],
    items: [
      { address: 'TUMY...9a2K', amount: '1 250,00', currency: 'USDT' },
      { address: 'TR7N...4x1P', amount: '48 500,00', currency: 'TRX' },
      { address: 'UQBk...8m0Q', amount: '310,40', currency: 'TON' },
    ],
  },
}

function packLangs(ru: string, eng: string, extras: LocaleCode[] = []): Partial<Record<LocaleCode, string>> {
  const res: Partial<Record<LocaleCode, string>> = { RU: ru, ENG: eng }
  for (const code of extras) {
    res[code] = eng.replace(/<b>([^<]+)<\/b>/, `<b>$1 [${code}]</b>`)
  }
  return res
}

function baseDelivery(overrides: Partial<DeliveryOptions> = {}): DeliveryOptions {
  return {
    effectId: '',
    disableNotification: false,
    protectContent: false,
    streamDraft: false,
    toastOnEdit: false,
    deliveryMode: 'send',
    ttlSeconds: 0,
    dedupWindowSeconds: 30,
    priority: 'high',
    ...overrides,
  }
}

const DEFAULT_STATE_LABELS_EN: Record<string, string> = {
  new: 'New',
  pending: 'Pending',
  processing: 'Processing',
  success: 'Success',
  error: 'Error',
  cancelled: 'Cancelled',
}

function makeState(params: {
  state: string
  label: string
  labelEn?: string
  color: StateColorKey
  iconSlot: number
  ru: string
  eng: string
  extras?: LocaleCode[]
  keyboard?: TemplateStateItem['keyboard']
  media?: Partial<TemplateStateItem['media']>
  delivery?: Partial<DeliveryOptions>
}): TemplateStateItem {
  return {
    state: params.state,
    label: params.label,
    labelEn: params.labelEn ?? DEFAULT_STATE_LABELS_EN[params.state] ?? params.state,
    color: params.color,
    iconSlot: params.iconSlot,
    enabled: true,
    texts: packLangs(params.ru, params.eng, params.extras ?? ['UK', 'KZ', 'ES', 'DE', 'TR']),
    keyboard: params.keyboard ?? [],
    media: { type: 'none', url: '', showCaptionAboveMedia: false, hasSpoiler: false, ...params.media },
    linkPreview: { mode: 'disabled', url: '', showAboveText: false },
    delivery: baseDelivery(params.delivery),
  }
}

const ALL_13_EXTRAS: LocaleCode[] = ['UK', 'KZ', 'UZ', 'ES', 'PT', 'DE', 'FR', 'IT', 'TR', 'AR', 'ZH', 'HI', 'VI']

const CORE_FLAGSHIP_TEMPLATES: NotificationTemplate[] = [
  {
    id: 'tpl_wallet_send',
    serviceId: 'core',
    categoryId: 'wallet',
    name: 'Отправка средств с кошелька',
    eventKey: 'wallet.send',
    status: 'active',
    fallbackLocale: 'ENG',
    customVars: ['amount', 'token', 'wallet_name', 'network', 'tx_hash', 'tx_short', 'error_reason'],
    version: 4,
    author: '@admin',
    updatedAt: '05.12.2026 00:10',
    history: [
      {
        version: 3,
        updatedAt: '03.12.2026 18:20',
        author: '@admin',
        note: 'Предыдущая ревизия до унификации таблицы отправки',
        statesSnapshot: [],
      },
    ],
    states: [
      makeState({
        state: 'new',
        label: 'Новое',
        color: 'blue',
        iconSlot: 17,
        extras: ALL_13_EXTRAS,
        ru: '@@ICO_17@@ <b>Заявка на отправку создана</b> <pill_url url="https://docs.example.com/send" style="primary" icon="12">Инструкция ↗</pill_url>\n@@ICO_73@@ <b>проверка реквизитов</b>\n\n<table_striped>\n<tr><td>Сумма</td><td_right><b>{amount} {token}</b></td_right></tr>\n<tr><td>Кошелёк</td><td_right><b>{wallet_name}</b></td_right></tr>\n<tr><td>Сеть</td><td_right>{network} @@ICO_122@@</td_right></tr>\n</table_striped>',
        eng: '@@ICO_17@@ <b>Withdrawal Created</b> <pill_url url="https://docs.example.com/en/send" style="primary" icon="12">Guide ↗</pill_url>\n@@ICO_73@@ <b>validating details</b>\n\n<table_striped>\n<tr><td>Amount</td><td_right><b>{amount} {token}</b></td_right></tr>\n<tr><td>Wallet</td><td_right><b>{wallet_name}</b></td_right></tr>\n<tr><td>Network</td><td_right>{network} @@ICO_122@@</td_right></tr>\n</table_striped>',
        keyboard: [[{ id: 'b_cancel', text: 'Отменить отправку', style: 'danger', actionType: 'callback', value: 'send:cancel', iconSlot: 24 }]],
        delivery: { deliveryMode: 'send', priority: 'high' },
      }),
      makeState({
        state: 'pending',
        label: 'В ожидании',
        color: 'amber',
        iconSlot: 17,
        extras: ALL_13_EXTRAS,
        ru: '@@ICO_17@@ <b>Отправка в очереди</b>\n@@ICO_73@@ <b>ожидание подтверждения подписи</b>\n\n<table_striped>\n<tr><td>Сумма</td><td_right><b>{amount} {token}</b></td_right></tr>\n<tr><td>Кошелёк</td><td_right><b>{wallet_name}</b></td_right></tr>\n<tr><td>Сеть</td><td_right>{network} @@ICO_122@@</td_right></tr>\n</table_striped>',
        eng: '@@ICO_17@@ <b>Withdrawal Queued</b>\n@@ICO_73@@ <b>awaiting signature</b>\n\n<table_striped>\n<tr><td>Amount</td><td_right><b>{amount} {token}</b></td_right></tr>\n<tr><td>Wallet</td><td_right><b>{wallet_name}</b></td_right></tr>\n<tr><td>Network</td><td_right>{network} @@ICO_122@@</td_right></tr>\n</table_striped>',
        delivery: { deliveryMode: 'edit', disableNotification: true },
      }),
      makeState({
        state: 'processing',
        label: 'В процессе',
        color: 'indigo',
        iconSlot: 17,
        extras: ALL_13_EXTRAS,
        ru: '@@ICO_17@@ <b>Отправка выполняется в сети</b>\n@@ICO_73@@ <b>транзакция транслирована (1/19)</b>\n\n<table_striped>\n<tr><td>Сумма</td><td_right><b>{amount} {token}</b></td_right></tr>\n<tr><td>Кошелёк</td><td_right><b>{wallet_name}</b></td_right></tr>\n<tr><td>Сеть</td><td_right>{network} @@ICO_122@@</td_right></tr>\n<tr><td>Хэш</td><td_right><copy full="{tx_hash}" style="default" icon="77">{tx_short}</copy></td_right></tr>\n</table_striped>',
        eng: '@@ICO_17@@ <b>Broadcasting Transaction</b>\n@@ICO_73@@ <b>confirming on network (1/19)</b>\n\n<table_striped>\n<tr><td>Amount</td><td_right><b>{amount} {token}</b></td_right></tr>\n<tr><td>Wallet</td><td_right><b>{wallet_name}</b></td_right></tr>\n<tr><td>Network</td><td_right>{network} @@ICO_122@@</td_right></tr>\n<tr><td>Hash</td><td_right><copy full="{tx_hash}" style="default" icon="77">{tx_short}</copy></td_right></tr>\n</table_striped>',
        keyboard: [[{ id: 'b_scan_p', text: 'Tronscan', style: 'default', actionType: 'url', value: 'https://tronscan.org/#/transaction/{tx_hash}', hideVar: 'is_hidden' }]],
        delivery: { deliveryMode: 'edit', toastOnEdit: true },
      }),
      makeState({
        state: 'success',
        label: 'Успешно',
        color: 'emerald',
        iconSlot: 17,
        extras: ALL_13_EXTRAS,
        ru: '@@ICO_17@@ <b>Отправка выполнена</b> <pill_url url="https://docs.example.com/send" style="primary" icon="12">Инструкция ↗</pill_url>\n@@ICO_73@@ <b>подтверждено в сети</b>\n\n<table_striped>\n<tr><td>Сумма</td><td_right><b>{amount} {token}</b></td_right></tr>\n<tr><td>Кошелёк</td><td_right><b>{wallet_name}</b></td_right></tr>\n<tr><td>Сеть</td><td_right>{network} @@ICO_122@@</td_right></tr>\n<tr><td>Хэш</td><td_right><copy full="{tx_hash}" style="default" icon="77">{tx_short}</copy></td_right></tr>\n</table_striped>',
        eng: '@@ICO_17@@ <b>Withdrawal Completed</b> <pill_url url="https://docs.example.com/en/send" style="primary" icon="12">Guide ↗</pill_url>\n@@ICO_73@@ <b>confirmed on network</b>\n\n<table_striped>\n<tr><td>Amount</td><td_right><b>{amount} {token}</b></td_right></tr>\n<tr><td>Wallet</td><td_right><b>{wallet_name}</b></td_right></tr>\n<tr><td>Network</td><td_right>{network} @@ICO_122@@</td_right></tr>\n<tr><td>Hash</td><td_right><copy full="{tx_hash}" style="default" icon="77">{tx_short}</copy></td_right></tr>\n</table_striped>',
        keyboard: [[
          { id: 'b_w_open', text: 'Открыть кошелёк', style: 'primary', actionType: 'callback', value: 'wallets:open', iconSlot: 3 },
          { id: 'b_scan_s', text: 'Tronscan', style: 'default', actionType: 'url', value: 'https://tronscan.org/#/transaction/{tx_hash}', hideVar: 'is_hidden' },
        ]],
        delivery: { deliveryMode: 'edit', effectId: '5046509860389126442', toastOnEdit: true },
      }),
      makeState({
        state: 'error',
        label: 'С ошибкой',
        color: 'rose',
        iconSlot: 24,
        extras: ALL_13_EXTRAS,
        ru: '@@ICO_24@@ <b>Отправка отклонена</b>\n@@ICO_73@@ <b>средства возвращены на баланс</b>\n\n<table_striped>\n<tr><td>Сумма</td><td_right><b>{amount} {token}</b></td_right></tr>\n<tr><td>Кошелёк</td><td_right><b>{wallet_name}</b></td_right></tr>\n<tr><td>Причина</td><td_right>{error_reason}</td_right></tr>\n</table_striped>',
        eng: '@@ICO_24@@ <b>Withdrawal Failed</b>\n@@ICO_73@@ <b>funds returned to balance</b>\n\n<table_striped>\n<tr><td>Amount</td><td_right><b>{amount} {token}</b></td_right></tr>\n<tr><td>Wallet</td><td_right><b>{wallet_name}</b></td_right></tr>\n<tr><td>Reason</td><td_right>{error_reason}</td_right></tr>\n</table_striped>',
        keyboard: [[
          { id: 'b_retry', text: 'Повторить отправку', style: 'primary', actionType: 'callback', value: 'send:retry', iconSlot: 4 },
          { id: 'b_sup', text: 'Поддержка', style: 'default', actionType: 'url', value: 'https://t.me/office_support' },
        ]],
        delivery: { deliveryMode: 'edit', priority: 'critical' },
      }),
    ],
  },
  {
    id: 'tpl_wallet_deposit',
    serviceId: 'core',
    categoryId: 'wallet',
    name: 'Пополнение кошелька зачислено',
    eventKey: 'wallet.deposit',
    status: 'active',
    fallbackLocale: 'ENG',
    customVars: ['amount', 'token', 'usd_amount', 'wallet_name', 'tx_hash', 'tx_short', 'is_hidden'],
    version: 3,
    author: '@admin',
    updatedAt: '04.12.2026 19:40',
    history: [],
    states: [
      makeState({
        state: 'processing',
        label: 'В процессе',
        color: 'indigo',
        iconSlot: 18,
        extras: ALL_13_EXTRAS,
        ru: '@@ICO_18@@ <b>Обнаружено входящее пополнение</b>\n@@ICO_73@@ <b>ожидание подтверждений сети</b>\n\n<table_striped>\n<tr><td>Сумма</td><td_right><b>{amount} {token}</b></td_right></tr>\n<tr><td>Кошелёк</td><td_right><b>{wallet_name}</b></td_right></tr>\n</table_striped>',
        eng: '@@ICO_18@@ <b>Incoming Deposit Detected</b>\n@@ICO_73@@ <b>awaiting network confirmations</b>\n\n<table_striped>\n<tr><td>Amount</td><td_right><b>{amount} {token}</b></td_right></tr>\n<tr><td>Wallet</td><td_right><b>{wallet_name}</b></td_right></tr>\n</table_striped>',
      }),
      makeState({
        state: 'success',
        label: 'Успешно',
        color: 'emerald',
        iconSlot: 18,
        extras: ALL_13_EXTRAS,
        ru: '@@ICO_18@@ <b>Пополнение зачислено</b> <pill_url url="https://docs.example.com/dep" style="primary" icon="12">Инструкция ↗</pill_url>\n@@ICO_73@@ <b>доступно на балансе</b>\n\n<table_striped>\n<tr><td>Сумма</td><td_right><b>{amount} {token}</b> (≈ {usd_amount} $)</td_right></tr>\n<tr><td>Кошелёк</td><td_right><b>{wallet_name}</b></td_right></tr>\n<tr><td>Сеть</td><td_right>TRON @@ICO_122@@</td_right></tr>\n<tr><td>Хэш</td><td_right><copy full="{tx_hash}" style="default" icon="77">{tx_short}</copy></td_right></tr>\n</table_striped>',
        eng: '@@ICO_18@@ <b>Deposit Confirmed</b> <pill_url url="https://docs.example.com/en/dep" style="primary" icon="12">Guide ↗</pill_url>\n@@ICO_73@@ <b>credited to balance</b>\n\n<table_striped>\n<tr><td>Amount</td><td_right><b>{amount} {token}</b> (≈ {usd_amount} $)</td_right></tr>\n<tr><td>Wallet</td><td_right><b>{wallet_name}</b></td_right></tr>\n<tr><td>Network</td><td_right>TRON @@ICO_122@@</td_right></tr>\n<tr><td>Hash</td><td_right><copy full="{tx_hash}" style="default" icon="77">{tx_short}</copy></td_right></tr>\n</table_striped>',
        keyboard: [[
          { id: 'bd1', text: 'Открыть кошелёк', style: 'primary', actionType: 'callback', value: 'wallets:open', iconSlot: 3 },
          { id: 'bd2', text: 'Tronscan', style: 'default', actionType: 'url', value: 'https://tronscan.org/#/transaction/{tx_hash}', hideVar: 'is_hidden' },
        ]],
        delivery: { deliveryMode: 'edit', effectId: '5046509860389126442', priority: 'critical' },
      }),
    ],
  },
  {
    id: 'tpl_transit_sweep',
    serviceId: 'core',
    categoryId: 'transit',
    name: 'Автосбор с транзитных кошельков',
    eventKey: 'transit.auto_sweep',
    status: 'active',
    fallbackLocale: 'RU',
    customVars: ['wallet_name', 'tx_hash', 'tx_short'],
    version: 2,
    author: '@admin',
    updatedAt: '04.12.2026 16:15',
    history: [],
    // Намеренные расхождения с эталоном wallet.send в группе «Отправка и списание» + демонстрация цикла {{#each wallets}}
    states: [
      makeState({
        state: 'success',
        label: 'Успешно',
        color: 'emerald',
        iconSlot: 3,
        extras: ['UK', 'KZ', 'UZ'],
        ru: '@@ICO_3@@ <b>Автосбор с транзитных кошельков</b>\n@@ICO_73@@ <b>собрано кошельков: {wallets_count}</b>\n\n<table_borderless>\n{{#each wallets}}\n<tr><td>{#}. <copy full="{address}" style="default" icon="77">{address}</copy></td><td_right><b>{amount} {currency}</b></td_right></tr>\n{{/each}}\n<tr><td>Сумма отправки</td><td_right><b>{amount} {token}</b></td_right></tr>\n<tr><td>TXID</td><td_right><code>{tx_short}</code></td_right></tr>\n</table_borderless>',
        eng: '@@ICO_3@@ <b>Transit Auto-Sweep Completed</b>\n@@ICO_73@@ <b>wallets swept: {wallets_count}</b>\n\n<table_borderless>\n{{#each wallets}}\n<tr><td>{#}. <copy full="{address}" style="default" icon="77">{address}</copy></td><td_right><b>{amount} {currency}</b></td_right></tr>\n{{/each}}\n</table_borderless>',
        keyboard: [[{ id: 'bt1', text: 'Транзитные кошельки', style: 'primary', actionType: 'callback', value: 'transit:list', iconSlot: 3 }]],
      }),
    ],
  },
  {
    id: 'tpl_mass_payout',
    serviceId: 'core',
    categoryId: 'mass',
    name: 'Массовая выплата по реестру',
    eventKey: 'mass.batch_payout',
    status: 'active',
    fallbackLocale: 'ENG',
    customVars: ['amount', 'token', 'wallet_name'],
    version: 2,
    author: '@admin',
    updatedAt: '04.12.2026 15:00',
    history: [],
    states: [
      makeState({
        state: 'success',
        label: 'Успешно',
        color: 'emerald',
        iconSlot: 4,
        extras: ['UK', 'ES', 'DE'],
        // Намеренно содержит «Блокчейн» и «Имя кошелька» для демонстрации UX-Линтера и Сверки
        ru: '@@ICO_4@@ <b>Массовая отправка завершена</b>\n@@ICO_73@@ <b>реестр исполнен</b>\n\n<table_striped>\n<tr><td>Сумма</td><td_right><b>{amount} {token}</b></td_right></tr>\n<tr><td>Имя кошелька</td><td_right><b>{wallet_name}</b></td_right></tr>\n<tr><td>Блокчейн</td><td_right>TRON @@ICO_122@@</td_right></tr>\n</table_striped>',
        eng: '@@ICO_4@@ <b>Mass Payout Completed</b>\n@@ICO_73@@ <b>batch processed</b>\n\n<table_striped>\n<tr><td>Amount</td><td_right><b>{amount} {token}</b></td_right></tr>\n<tr><td>Wallet</td><td_right><b>{wallet_name}</b></td_right></tr>\n</table_striped>',
        keyboard: [[{ id: 'bm1', text: 'Скачать CSV-отчёт', style: 'primary', actionType: 'callback', value: 'mass:csv', iconSlot: 9 }]],
      }),
      makeState({
        state: 'error',
        label: 'С ошибкой',
        color: 'rose',
        iconSlot: 24,
        ru: '@@ICO_24@@ <b>Ошибка массовой выплаты</b>\n@@ICO_73@@ <b>проверьте формат реестра</b>\n\nПричина: <b>{error_reason}</b>',
        eng: '@@ICO_24@@ <b>Mass Payout Error</b>\n@@ICO_73@@ <b>check CSV format</b>',
      }),
    ],
  },
  {
    id: 'tpl_swap_order',
    serviceId: 'core',
    categoryId: 'swap',
    name: 'Обмен валют (Instant / Лимитный)',
    eventKey: 'swap.order',
    status: 'active',
    fallbackLocale: 'ENG',
    customVars: ['amount', 'token', 'tx_hash'],
    version: 2,
    author: '@admin',
    updatedAt: '04.12.2026 14:10',
    history: [],
    states: [
      makeState({
        state: 'new',
        label: 'Новое',
        color: 'blue',
        iconSlot: 4,
        ru: '@@ICO_4@@ <b>Заявка на обмен принята</b>\n@@ICO_73@@ <b>фиксация курса пула</b>\n\n<table_striped>\n<tr><td>Отдаёте</td><td_right><b>1 000,00 USDT</b></td_right></tr>\n<tr><td>К получению</td><td_right><b>≈ 230,40 TON</b> @@ICO_141@@</td_right></tr>\n</table_striped>',
        eng: '@@ICO_4@@ <b>Swap Order Created</b>\n@@ICO_73@@ <b>locking rate</b>',
      }),
      makeState({
        state: 'success',
        label: 'Успешно',
        color: 'emerald',
        iconSlot: 4,
        ru: '@@ICO_4@@ <b>Обмен валют исполнен</b>\n@@ICO_73@@ <b>завершён по лучшему курсу</b>\n\n<table_striped>\n<tr><td>Отдано</td><td_right><b>1 000,00 USDT</b></td_right></tr>\n<tr><td>Получено</td><td_right><b>230,40 TON</b> @@ICO_141@@</td_right></tr>\n</table_striped>\n\n<blockquote expandable>Курс исполнения: <b>1 TON = 4,34 USDT</b>\nСетевая комиссия списана со скидкой 3% с Комиссионного кошелька.</blockquote>',
        eng: '@@ICO_4@@ <b>Swap Executed</b>\n@@ICO_73@@ <b>completed at best rate</b>',
        keyboard: [[
          { id: 'bsw1', text: 'Повторить обмен', style: 'primary', actionType: 'callback', value: 'swap:repeat', iconSlot: 4 },
          { id: 'bsw2', text: 'Tonviewer', style: 'default', actionType: 'url', value: 'https://tonviewer.com/transaction/{tx_hash}' },
        ]],
        delivery: { deliveryMode: 'edit', toastOnEdit: true },
      }),
    ],
  },
  {
    id: 'tpl_aml_risk',
    serviceId: 'core',
    categoryId: 'aml',
    name: 'Результат AML-проверки транзакции',
    eventKey: 'aml.tx_check',
    status: 'active',
    fallbackLocale: 'ENG',
    customVars: ['amount', 'token', 'wallet_name', 'risk_score'],
    version: 2,
    author: '@admin',
    updatedAt: '03.12.2026 17:05',
    history: [],
    states: [
      makeState({
        state: 'success',
        label: 'Чистый актив',
        color: 'emerald',
        iconSlot: 5,
        ru: '@@ICO_5@@ <b>AML-проверка завершена</b>\n@@ICO_73@@ <b>низкий риск (12%)</b>\n\n<table_striped>\n<tr><td>Сумма</td><td_right><b>{amount} {token}</b></td_right></tr>\n<tr><td>Кошелёк</td><td_right><b>{wallet_name}</b></td_right></tr>\n</table_striped>',
        eng: '@@ICO_5@@ <b>AML Check Passed</b>\n@@ICO_73@@ <b>low risk (12%)</b>',
      }),
      makeState({
        state: 'error',
        label: 'Высокий риск',
        color: 'rose',
        iconSlot: 5,
        extras: ALL_13_EXTRAS,
        ru: '@@ICO_5@@ <b>Высокий AML-риск ({risk_score}%)</b>\n@@ICO_73@@ <b>требуется изолировать актив</b>\n\n⚠️ <b>Важно:</b> <i>Рекомендуем изолировать средства на транзитном адресе до завершения проверки.</i>\n\n<details><summary><b>Показать источники риска</b></summary>Санкционный пул: <b>48%</b>\nВысокорисковый миксер: <b>36%</b></details>',
        eng: '@@ICO_5@@ <b>AML High Risk ({risk_score}%)</b>\n@@ICO_73@@ <b>compliance review required</b>',
        keyboard: [[
          { id: 'baml1', text: 'Изолировать актив', style: 'danger', actionType: 'callback', value: 'aml:isolate', iconSlot: 24 },
          { id: 'baml2', text: 'PDF-отчёт', style: 'primary', actionType: 'callback', value: 'aml:pdf', iconSlot: 9 },
        ]],
        delivery: { protectContent: true, priority: 'critical' },
      }),
    ],
  },
  {
    id: 'tpl_pay_check',
    serviceId: 'core',
    categoryId: 'pay',
    name: 'Крипточек (создание и активация)',
    eventKey: 'pay.check',
    status: 'active',
    fallbackLocale: 'ENG',
    customVars: ['amount', 'token'],
    version: 3,
    author: '@admin',
    updatedAt: '03.12.2026 15:10',
    history: [],
    states: [
      makeState({
        state: 'success',
        label: 'Успешно',
        color: 'emerald',
        iconSlot: 9,
        extras: ALL_13_EXTRAS,
        ru: '@@ICO_9@@ <b>Крипточек активирован</b> <pill_url url="https://docs.example.com/checks" style="primary" icon="12">Инструкция ↗</pill_url>\n@@ICO_73@@ <b>средства зачислены</b>\n\n<table_striped>\n<tr><td>Сумма</td><td_right><b>{amount} {token}</b></td_right></tr>\n<tr><td>Статус</td><td_right><b>Погашен 1 / 1</b></td_right></tr>\n</table_striped>',
        eng: '@@ICO_9@@ <b>Crypto Check Claimed</b>\n@@ICO_73@@ <b>credited to balance</b>',
        keyboard: [[{ id: 'bp1', text: 'Создать новый чек', style: 'success', actionType: 'callback', value: 'pay:new_check', iconSlot: 8 }]],
        delivery: { effectId: '5046509860389126442' },
      }),
    ],
  },
  {
    id: 'tpl_energy_low',
    serviceId: 'core',
    categoryId: 'energy',
    name: 'Снижение запаса энергии TRON',
    eventKey: 'energy.low_balance',
    status: 'active',
    fallbackLocale: 'ENG',
    customVars: [],
    version: 1,
    author: '@admin',
    updatedAt: '02.12.2026 11:30',
    history: [],
    states: [
      makeState({
        state: 'new',
        label: 'Уведомление',
        color: 'amber',
        iconSlot: 10,
        ru: '@@ICO_10@@ <b>Запас энергии TRON снизился</b>\n@@ICO_73@@ <b>остаток пула менее 15%</b>\n\nПополните пул энергии заранее, чтобы переводить USDT в сети TRON со <b>скидкой 3%</b> без сжигания TRX.',
        eng: '@@ICO_10@@ <b>Low TRON Energy Balance</b>\n@@ICO_73@@ <b>less than 15% remaining</b>',
        media: { type: 'photo', url: PRESET_BANNERS[0]!.url, showCaptionAboveMedia: true, hasSpoiler: false },
        keyboard: [[{ id: 'ben1', text: 'Пополнить со скидкой 3%', style: 'success', actionType: 'callback', value: 'energy:topup', iconSlot: 10 }]],
        delivery: { disableNotification: true, dedupWindowSeconds: 300, priority: 'normal' },
      }),
    ],
  },
  {
    id: 'tpl_settings_pin',
    serviceId: 'core',
    categoryId: 'settings',
    name: 'Вход с нового IP / PIN-защита',
    eventKey: 'settings.pin_alert',
    status: 'active',
    fallbackLocale: 'ENG',
    customVars: ['ip_address'],
    version: 2,
    author: '@admin',
    updatedAt: '02.12.2026 09:20',
    history: [],
    states: [
      makeState({
        state: 'new',
        label: 'Тревога',
        color: 'rose',
        iconSlot: 24,
        extras: ALL_13_EXTRAS,
        ru: '@@ICO_24@@ <b>Запрос авторизации по PIN-коду</b>\n@@ICO_73@@ <b>обнаружен вход с нового IP</b>\n\nIP-адрес сессии: <tg-spoiler>{ip_address}</tg-spoiler>\nЕсли вы не запрашивали вход, немедленно завершите сессии.',
        eng: '@@ICO_24@@ <b>PIN Authorization Alert</b>\n@@ICO_73@@ <b>new IP detected: <tg-spoiler>{ip_address}</tg-spoiler></b>',
        keyboard: [[
          { id: 'bpin1', text: 'Завершить сессии', style: 'danger', actionType: 'callback', value: 'settings:kill_sessions', iconSlot: 24 },
          { id: 'bpin2', text: 'Это я', style: 'default', actionType: 'callback', value: 'settings:ack_ip', iconSlot: 29 },
        ]],
        delivery: { protectContent: true, ttlSeconds: 300, priority: 'critical' },
      }),
    ],
  },
  {
    id: 'tpl_cards_3ds',
    serviceId: 'cards',
    categoryId: 'c_tx',
    name: 'Код подтверждения покупки 3D-Secure',
    eventKey: 'cards.tx.3ds_code',
    status: 'active',
    fallbackLocale: 'ENG',
    customVars: ['card_last4', 'usd_amount', 'code_3ds'],
    version: 2,
    author: '@admin',
    updatedAt: '04.12.2026 12:45',
    history: [],
    states: [
      makeState({
        state: 'new',
        label: 'Код 3DS',
        color: 'rose',
        iconSlot: 24,
        extras: ALL_13_EXTRAS,
        ru: '@@ICO_24@@ <b>Код подтверждения 3D-Secure</b>\n@@ICO_73@@ <b>карта •••• {card_last4}</b>\n\n<table_striped>\n<tr><td>Сумма покупки</td><td_right><b>{usd_amount} $</b></td_right></tr>\n<tr><td>Одноразовый код</td><td_right><copy full="{code_3ds}" style="primary" icon="77">{code_3ds}</copy></td_right></tr>\n</table_striped>\n\n⚠️ <b>Важно:</b> <i>Никому не сообщайте код. Сообщение удалится через 5 минут.</i>',
        eng: '@@ICO_24@@ <b>3D-Secure Code</b>\n@@ICO_73@@ <b>card •••• {card_last4}</b>',
        keyboard: [[{ id: 'bc3d', text: 'Заморозить карту', style: 'danger', actionType: 'callback', value: 'cards:freeze', iconSlot: 24 }]],
        delivery: { protectContent: true, ttlSeconds: 300, priority: 'critical' },
      }),
    ],
  },
  {
    id: 'tpl_cards_debit',
    serviceId: 'cards',
    categoryId: 'c_tx',
    name: 'Списание по виртуальной карте',
    eventKey: 'cards.tx.purchase_debit',
    status: 'active',
    fallbackLocale: 'ENG',
    customVars: ['amount', 'token', 'card_last4'],
    version: 1,
    author: '@admin',
    updatedAt: '04.12.2026 11:20',
    history: [],
    states: [
      makeState({
        state: 'success',
        label: 'Успешно',
        color: 'emerald',
        iconSlot: 17,
        ru: '@@ICO_17@@ <b>Оплата картой выполнена</b> <pill_url url="https://docs.example.com/cards" style="primary" icon="12">Инструкция ↗</pill_url>\n@@ICO_73@@ <b>карта •••• {card_last4}</b>\n\n<table_striped>\n<tr><td>Сумма</td><td_right><b>{amount} {token}</b></td_right></tr>\n<tr><td>Кошелёк</td><td_right><b>Карточный счёт</b></td_right></tr>\n<tr><td>Сеть</td><td_right>Visa Virtual</td_right></tr>\n<tr><td>Хэш</td><td_right><copy full="{tx_hash}" style="default" icon="77">{tx_short}</copy></td_right></tr>\n</table_striped>',
        eng: '@@ICO_17@@ <b>Card Payment Completed</b>\n@@ICO_73@@ <b>card •••• {card_last4}</b>',
      }),
    ],
  },
  {
    id: 'tpl_credits_ltv',
    serviceId: 'credits',
    categoryId: 'cr_ltv',
    name: 'Предупреждение по уровню залога LTV',
    eventKey: 'credits.ltv.margin_call',
    status: 'active',
    fallbackLocale: 'ENG',
    customVars: ['ltv_percent', 'amount', 'token'],
    version: 2,
    author: '@admin',
    updatedAt: '03.12.2026 14:00',
    history: [],
    states: [
      makeState({
        state: 'new',
        label: 'Margin Call',
        color: 'amber',
        iconSlot: 5,
        extras: ['UK', 'KZ', 'ES', 'DE', 'TR', 'AR', 'ZH'],
        ru: '@@ICO_5@@ <b>Повышение LTV до {ltv_percent}%</b>\n@@ICO_73@@ <b>требуется пополнение залога</b>\n\n⚠️ <b>Важно:</b> <i>Коэффициент залога приблизился к порогу 85%. Пополните обеспечение или частично погасите займ.</i>',
        eng: '@@ICO_5@@ <b>Margin Call Alert: LTV {ltv_percent}%</b>\n@@ICO_73@@ <b>add collateral to avoid liquidation</b>',
        keyboard: [[
          { id: 'bltv1', text: 'Пополнить залог', style: 'success', actionType: 'callback', value: 'credits:add_collateral', iconSlot: 18 },
          { id: 'bltv2', text: 'Детали займа', style: 'primary', actionType: 'callback', value: 'credits:details', iconSlot: 30 },
        ]],
        delivery: { deliveryMode: 'pin', effectId: '5104841245755180586', priority: 'critical' },
      }),
    ],
  },
]

// Наполняем все 24 раздела реалистичными уведомлениями (по 3–4 штуки в каждом разделе)
function buildCompleteProdCatalog(): NotificationTemplate[] {
  const list: NotificationTemplate[] = JSON.parse(JSON.stringify(CORE_FLAGSHIP_TEMPLATES))
  const extraBlueprints: Array<{ catId: string; items: Array<[string, string, number]> }> = [
    { catId: 'wallet', items: [['Создание нового сейфа', 'wallet.vault_created', 3], ['Экспорт выписки по кошельку', 'wallet.statement_ready', 9]] },
    { catId: 'swap', items: [['Сработал лимитный ордер обмена', 'swap.limit_triggered', 4], ['Возврат средств при проскальзывании', 'swap.slippage_refund', 4]] },
    { catId: 'transit', items: [['Создан транзитный адрес приёма', 'transit.address_created', 3], ['Поступление на транзитный кошелёк', 'transit.deposit_received', 18]] },
    { catId: 'mass', items: [['Реестр выплат прошёл валидацию', 'mass.csv_validated', 9], ['Подписание пакета транзакций', 'mass.batch_signed', 17]] },
    { catId: 'aml', items: [['Списан пакет AML-проверок', 'aml.quota_used', 5], ['Готов PDF-сертификат чистоты', 'aml.pdf_ready', 9]] },
    { catId: 'pay', items: [['Выставлен счёт на оплату', 'pay.invoice_created', 9], ['Счёт успешно оплачен клиентом', 'pay.invoice_paid', 18]] },
    { catId: 'energy', items: [['Аренда энергии TRON активирована', 'energy.rent_active', 10], ['Автопродление пула энергии', 'energy.auto_renewed', 10]] },
    { catId: 'mon', items: [['Движение средств на адресе', 'mon.balance_change', 30], ['Крупная транзакция кита', 'mon.whale_alert', 30], ['Отслеживаемый адрес активирован', 'mon.watch_added', 3]] },
    { catId: 'cnt', items: [['Добавлен доверенный реквизит', 'cnt.trusted_added', 3], ['Изменён белый список адресов', 'cnt.whitelist_updated', 24], ['Удалён контакт из книги', 'cnt.contact_removed', 29]] },
    { catId: 'bk', items: [['Сформирован суточный Z-отчёт', 'bk.daily_report', 9], ['Экспорт проводок в CSV / 1С', 'bk.export_done', 9], ['Сверка комиссионного кошелька', 'bk.fee_reconciled', 3]] },
    { catId: 'ref', items: [['Начислено реферальное вознаграждение', 'ref.reward_credited', 18], ['Новый партнёр 1-й линии', 'ref.partner_joined', 8], ['Выплата реферального баланса', 'ref.payout_sent', 17]] },
    { catId: 'settings', items: [['Изменён язык интерфейса бота', 'settings.lang_updated', 29], ['Обновлён резервный кошелёк комиссий', 'settings.fee_wallet_set', 29]] },
    { catId: 'common', items: [['Плановое обновление узлов сети', 'common.maintenance', 29], ['Подключена новая сеть в экосистеме', 'common.new_network', 141], ['Дайджест обновлений V2.6', 'common.release_notes', 12]] },
    { catId: 'other', items: [['Ответ службы поддержки по тикету', 'other.support_reply', 12], ['Запрос верификации корпоративного лимита', 'other.kyb_status', 5], ['Системное тестовое событие', 'other.ping_check', 29]] },
    { catId: 'c_issue', items: [['Виртуальная карта выпущена', 'cards.issue.ready', 3], ['Карта добавлена в Apple Pay', 'cards.issue.wallet_linked', 18], ['Перевыпуск карты выполнен', 'cards.issue.reissued', 4]] },
    { catId: 'c_tx', items: [['Возврат покупки (Refund) зачислен', 'cards.tx.refund', 18]] },
    { catId: 'c_limit', items: [['Пополнение карточного счёта', 'cards.limit.topup', 18], ['Изменён суточный лимит трат', 'cards.limit.updated', 29], ['Достигнут 80% месячного лимита', 'cards.limit.threshold', 5]] },
    { catId: 'c_common', items: [['Обновление тарифов обслуживания карт', 'cards.common.tariff', 12], ['Профилактика шлюза эмитента', 'cards.common.gateway', 29], ['Выписка по карте за месяц', 'cards.common.statement', 9]] },
    { catId: 'c_other', items: [['Спорная операция (Chargeback)', 'cards.other.dispute', 5], ['Временная заморозка по запросу', 'cards.other.frozen', 24], ['Разблокировка карты подтверждена', 'cards.other.unfrozen', 18]] },
    { catId: 'cr_orig', items: [['Кредитный лимит одобрен', 'credits.orig.approved', 18], ['Средства по кредитной линии выданы', 'credits.orig.disbursed', 18], ['Заявка на увеличение лимита', 'credits.orig.limit_review', 30]] },
    { catId: 'cr_pay', items: [['Плановый платёж по графику через 2 дня', 'credits.pay.upcoming', 9], ['Ежемесячный платёж списан', 'credits.pay.charged', 18], ['Кредитная линия полностью погашена', 'credits.pay.closed', 18]] },
    { catId: 'cr_ltv', items: [['Залог успешно пополнен (LTV в норме)', 'credits.ltv.restored', 18], ['Частичная разблокировка залога', 'credits.ltv.released', 3]] },
    { catId: 'cr_common', items: [['Изменение базовой ставки пула', 'credits.common.rate_update', 12], ['Ежемесячная справка по процентам', 'credits.common.interest_doc', 9], ['Обновление условий залоговых активов', 'credits.common.terms', 29]] },
    { catId: 'cr_other', items: [['Индивидуальные условия для VIP', 'credits.other.vip_offer', 8], ['Реструктуризация графика одобрена', 'credits.other.restructured', 4], ['Уведомление риск-мониторинга', 'credits.other.risk_ping', 5]] },
  ]

  for (const group of extraBlueprints) {
    const cat = INITIAL_CATEGORIES.find((c) => c.id === group.catId)!
    group.items.forEach(([title, key, ico], idx) => {
      list.push({
        id: `tpl_${group.catId}_${idx + 1}`,
        serviceId: cat.serviceId,
        categoryId: cat.id,
        name: title,
        eventKey: key,
        status: idx === 2 ? 'draft' : 'active',
        fallbackLocale: 'ENG',
        customVars: ['amount', 'token', 'wallet_name'],
        version: 1,
        author: '@admin',
        updatedAt: '02.12.2026 13:00',
        history: [],
        states: [
          makeState({
            state: 'new',
            label: 'Новое',
            color: 'blue',
            iconSlot: ico,
            ru: `@@ICO_${ico}@@ <b>${title}</b>\n@@ICO_73@@ <b>принято в обработку</b>\n\n<table_striped>\n<tr><td>Сумма</td><td_right><b>{amount} {token}</b></td_right></tr>\n<tr><td>Кошелёк</td><td_right><b>{wallet_name}</b></td_right></tr>\n</table_striped>`,
            eng: `@@ICO_${ico}@@ <b>${key}</b>\n@@ICO_73@@ <b>processing</b>\n\n<table_striped>\n<tr><td>Amount</td><td_right><b>{amount} {token}</b></td_right></tr>\n<tr><td>Wallet</td><td_right><b>{wallet_name}</b></td_right></tr>\n</table_striped>`,
          }),
          makeState({
            state: 'success',
            label: 'Успешно',
            color: 'emerald',
            iconSlot: ico,
            ru: `@@ICO_${ico}@@ <b>${title}</b>\n@@ICO_73@@ <b>выполнено успешно</b>\n\n<table_striped>\n<tr><td>Сумма</td><td_right><b>{amount} {token}</b></td_right></tr>\n<tr><td>Кошелёк</td><td_right><b>{wallet_name}</b></td_right></tr>\n</table_striped>`,
            eng: `@@ICO_${ico}@@ <b>${key}</b>\n@@ICO_73@@ <b>completed</b>\n\n<table_striped>\n<tr><td>Amount</td><td_right><b>{amount} {token}</b></td_right></tr>\n<tr><td>Wallet</td><td_right><b>{wallet_name}</b></td_right></tr>\n</table_striped>`,
            delivery: { deliveryMode: 'edit' },
          }),
        ],
      })
    })
  }

  return list
}

/** Базовый слепок PROD/STAGE/DEMO/PREPROD */
export const INITIAL_PROD_TEMPLATES: NotificationTemplate[] = buildCompleteProdCatalog()

/**
 * Стартовый слепок контура DEV: уже содержит 2 подготовленных изменения к Релизу 2.14,
 * чтобы сразу продемонстрировать дифф DEV <-> PROD и предупреждение о новой переменной {fee_saved}!
 */
export function buildInitialDevTemplates(): NotificationTemplate[] {
  const devList: NotificationTemplate[] = JSON.parse(JSON.stringify(INITIAL_PROD_TEMPLATES))

  // 1) Обновлённый текст в wallet.send (добавлена строка экономии энергии с новой переменной {fee_saved})
  const sendTpl = devList.find((t) => t.eventKey === 'wallet.send')
  if (sendTpl) {
    sendTpl.version = 5
    sendTpl.updatedAt = '05.12.2026 00:20 (DEV)'
    sendTpl.customVars.push('fee_saved')
    const suc = sendTpl.states.find((s) => s.state === 'success')
    if (suc && suc.texts.RU) {
      suc.texts.RU = suc.texts.RU.replace(
        '</table_striped>',
        '<tr><td>Экономия энергии</td><td_right><b>{fee_saved}</b> @@ICO_10@@</td_right></tr>\n</table_striped>',
      )
    }
  }

  // 2) Совершенно новый шаблон на DEV, которого ещё нет на PROD
  devList.unshift({
    id: 'tpl_dev_multichain_sweep',
    serviceId: 'core',
    categoryId: 'transit',
    name: 'Мультивалютный автосбор V2 (Новая фича 2.14)',
    eventKey: 'transit.multichain_sweep',
    status: 'active',
    fallbackLocale: 'ENG',
    customVars: ['wallet_name', 'fee_saved'],
    version: 1,
    author: '@admin',
    updatedAt: '05.12.2026 00:22 (DEV)',
    history: [],
    states: [
      makeState({
        state: 'success',
        label: 'Успешно',
        color: 'emerald',
        iconSlot: 18,
        extras: ALL_13_EXTRAS,
        ru: '@@ICO_18@@ <b>Мультивалютный автосбор завершён</b> <pill_url url="https://docs.example.com/transit" style="primary" icon="12">Инструкция ↗</pill_url>\n@@ICO_73@@ <b>собрано кошельков: {wallets_count}</b>\n\n<table_striped>\n{{#each wallets}}\n<tr><td>{#}. <copy full="{address}" style="default" icon="77">{address}</copy></td><td_right><b>{amount} {currency}</b></td_right></tr>\n{{/each}}\n<tr><td>Целевой сейф</td><td_right><b>{wallet_name}</b></td_right></tr>\n<tr><td>Экономия комиссии</td><td_right><b>{fee_saved}</b></td_right></tr>\n</table_striped>',
        eng: '@@ICO_18@@ <b>Multichain Auto-Sweep Completed</b>\n@@ICO_73@@ <b>wallets swept: {wallets_count}</b>',
      }),
    ],
  })

  return devList
}

export const INITIAL_CONSISTENCY_GROUPS: ConsistencyGroup[] = [
  {
    id: 'grp_send',
    name: '📤 Отправка и списание средств',
    color: '#10b981',
    description: 'Сквозная сверка всех уведомлений списания и отправки между Кошельком, Транзитом, Массовыми выплатами и Картами.',
    templateIds: ['tpl_wallet_send', 'tpl_transit_sweep', 'tpl_mass_payout', 'tpl_cards_debit'],
    benchmarkTemplateId: 'tpl_wallet_send',
  },
  {
    id: 'grp_deposit',
    name: '📥 Пополнение и зачисление',
    color: '#3b82f6',
    description: 'Единый стандарт входящих депозитов и активированных крипточеков.',
    templateIds: ['tpl_wallet_deposit', 'tpl_pay_check'],
    benchmarkTemplateId: 'tpl_wallet_deposit',
  },
  {
    id: 'grp_sec',
    name: '🔐 Коды, PIN и безопасность',
    color: '#f59e0b',
    description: 'Критичные уведомления с защитой контента protect_content и таймером автоудаления TTL.',
    templateIds: ['tpl_settings_pin', 'tpl_cards_3ds', 'tpl_aml_risk'],
    benchmarkTemplateId: 'tpl_settings_pin',
  },
]
