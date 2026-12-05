/**
 * @module notifications/types
 * Единый реестр TypeScript-контрактов модуля нотификаций.
 * Поля моделей выровнены под структуру БД (см. DevDocsView.vue -> «БД и API-контракты»).
 */

/** Коды 15 поддерживаемых языков экосистемы NovaPay */
export type LocaleCode =
  | 'RU' | 'ENG' | 'UK' | 'KZ' | 'UZ'
  | 'ES' | 'PT' | 'DE' | 'FR' | 'IT'
  | 'TR' | 'AR' | 'ZH' | 'HI' | 'VI'

export interface LocaleMeta {
  code: LocaleCode
  label: string
  nativeName: string
}

/** Пять контуров доставки и выкатки релизов текстов */
/** 3 изолированные ветки окружений: DEV (разработка), DEMO (демо/ревью), PROD (боевой релиз). */
export type EnvironmentKey = 'dev' | 'demo' | 'prod'

export interface EnvironmentMeta {
  key: EnvironmentKey
  label: string
  short: string
  dotClass: string
  description: string
}

/**
 * Статус шаблона. Физическое удаление намеренно отсутствует:
 * удалённые уведомления переводятся в status="deleted" (мягкое удаление с возможностью возврата).
 */
export type TemplateStatus = 'active' | 'draft' | 'disabled' | 'deleted'
export type ButtonStyle = 'default' | 'primary' | 'success' | 'danger'
export type ButtonActionType = 'callback' | 'url' | 'copy_text' | 'web_app' | 'switch_inline_query'

/** Кнопка в 2D-сетке inline_keyboard */
export interface InlineButtonItem {
  id: string
  text: string
  style: ButtonStyle
  actionType: ButtonActionType
  /** Payload / URL / текст копирования (для callback лимит <= 64 байт UTF-8) */
  value: string
  /** Номер вечного слота кастомного эмодзи custom-emoji */
  iconSlot?: number
  /** Имя булевой переменной (например is_hidden): если true — кнопка скрывается */
  hideVar?: string
}

export type MediaType = 'none' | 'photo' | 'video' | 'document'

export interface MediaConfig {
  type: MediaType
  url: string
  showCaptionAboveMedia: boolean
  hasSpoiler: boolean
}

export type LinkPreviewMode = 'disabled' | 'compact' | 'large'

export interface LinkPreviewConfig {
  mode: LinkPreviewMode
  url: string
  showAboveText: boolean
}

export type DeliveryMode = 'send' | 'edit' | 'pin'
export type QueuePriority = 'critical' | 'high' | 'normal'

export interface DeliveryOptions {
  effectId: string
  disableNotification: boolean
  protectContent: boolean
  streamDraft: boolean
  toastOnEdit: boolean
  deliveryMode: DeliveryMode
  ttlSeconds: number
  dedupWindowSeconds: number
  priority: QueuePriority
}

export type StateColorKey = 'blue' | 'amber' | 'indigo' | 'emerald' | 'rose' | 'slate'

/**
 * Конфигурация отдельного динамического состояния `state` внутри `event_key`
 * (например: new, pending, processing, success, error).
 */
/**
 * Одна фаза жизненного цикла уведомления (new, pending, processing, success, error и кастомные).
 * Внутри event_key может быть произвольное число state — каждый хранит свои 15 локалей, кнопки, медиа и доставку.
 */
export interface TemplateStateItem {
  /** Системный идентификатор состояния, передаваемый бэкендом в поле `state` */
  state: string
  /** Название фазы в админке (RU) */
  label: string
  /** Название фазы в админке (ENG) */
  labelEn?: string
  color: StateColorKey
  iconSlot: number
  enabled: boolean
  texts: Partial<Record<LocaleCode, string>>
  keyboard: InlineButtonItem[][]
  media: MediaConfig
  linkPreview: LinkPreviewConfig
  delivery: DeliveryOptions
}

export interface TemplateVersion {
  version: number
  updatedAt: string
  author: string
  note: string
  statesSnapshot: TemplateStateItem[]
}

export interface MicroserviceItem {
  id: string
  name: string
  slug: string
  proto: string
  color: string
}

export type CategoryIconKey =
  | 'wallet' | 'swap' | 'transit' | 'mass' | 'aml' | 'check'
  | 'energy' | 'monitor' | 'contacts' | 'book' | 'ref' | 'settings'
  | 'card' | 'credit' | 'common' | 'other'

export interface CategoryItem {
  id: string
  serviceId: string
  name: string
  prefix: string
  icon: CategoryIconKey
}

/** Шаблон нотификации (объединяет event_key и все его динамические состояния state) */
/**
 * Карточка уведомления (уникальна в рамках пары env + eventKey).
 * Предыдущие ревизии хранятся в history[] для точечного отката внутри студии (⏱ vN).
 */
export interface NotificationTemplate {
  id: string
  serviceId: string
  categoryId: string
  name: string
  eventKey: string
  status: TemplateStatus
  fallbackLocale: LocaleCode
  /** Набор состояний жизненного цикла уведомления */
  states: TemplateStateItem[]
  /** Пользовательские одиночные переменные шаблона */
  customVars: string[]
  version: number
  author: string
  updatedAt: string
  history: TemplateVersion[]
}

/** Списочная переменная-цикл {{#each wallets}}...{{/each}} */
export interface LoopVariableConfig {
  key: string
  label: string
  fields: string[]
  items: Array<Record<string, string>>
}

/** Сквозная группа сверки однотипных уведомлений из разных сервисов/разделов */
export interface ConsistencyGroup {
  id: string
  name: string
  color: string
  description: string
  templateIds: string[]
  benchmarkTemplateId: string
}

export interface CustomIconMeta {
  slot: number
  label: string
  category: 'ui' | 'network' | 'scanner'
  shortBadge: string
  color: string
  customEmojiId: string
}

export interface MessageEffectMeta {
  id: string
  key: string
  label: string
  emoji: string
}

export interface LinterIssue {
  id: string
  severity: 'warning' | 'error'
  message: string
  fixable: boolean
}

export interface DiscrepancyReport {
  hasState: boolean
  issues: string[]
  localeCount: number
  hasActiveLocale: boolean
}
