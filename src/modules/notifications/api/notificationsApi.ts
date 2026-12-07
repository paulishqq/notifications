/**
 * @module notifications/api/notificationsApi
 * ЕДИНСТВЕННАЯ точка сетевой интеграции модуля нотификаций с бэкендом.
 *
 * Инструкция для frontend-разработчика:
 * 1. Замените заглушки // TODO [API] ниже на вызовы общего HTTP-клиента (axios / fetch) с JWT-авторизацией.
 * 2. При ошибке бэкенда (400 / 403 / 409 / 500) выбрасывайте Error(message) — стор и модалки уже
 *    обёрнуты в try/catch, покажут тост с ошибкой и НЕ закроют окно редактирования, чтобы не потерять правки.
 * 3. Пока bootstrap() возвращает null, модуль работает на локальном демо-каталоге из localStorage.
 *    Как только bootstrap() начнёт возвращать реальный BootstrapPayload, вызовите
 *    useNotificationsStore().hydrateFromApi() при входе в раздел.
 */
import type {
  CategoryItem,
  ConsistencyGroup,
  LocaleCode,
  LoopVariableConfig,
  MicroserviceItem,
  NotificationTemplate,
} from '../types'

/** Полный снимок справочников, реестра шаблонов и групп сверки при старте раздела. */
export interface BootstrapPayload {
  microservices: MicroserviceItem[]
  categories: CategoryItem[]
  templates: NotificationTemplate[]
  consistencyGroups: ConsistencyGroup[]
}

/** Запрос тестовой отправки конкретного state и локали напрямую в Telegram тестировщику. */
export interface SendTestMessageRequest {
  eventKey: string
  state: string
  locale: LocaleCode
  recipient: string
  variables?: Record<string, string>
  loopVariables?: Record<string, LoopVariableConfig>
}

export interface SendTestMessageResponse {
  ok: boolean
  sentAt: string
  messageId?: number
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export const notificationsApi = {
  /**
   * Загружает справочники, группы сверки и реестр шаблонов.
   * TODO [API]: GET /v1/notifications/bootstrap
   * Верните реальный BootstrapPayload вместо null после подключения бэкенда.
   */
  async bootstrap(): Promise<BootstrapPayload | null> {
    await delay(40)
    return null
  },

  /**
   * Сохраняет (создаёт или обновляет) шаблон в 1 клик.
   * На сервере при обновлении инкрементируется version и пишется предыдущая ревизия в template_versions.
   * TODO [API]: POST /v1/notifications/templates
   */
  async saveTemplate(tpl: NotificationTemplate): Promise<NotificationTemplate> {
    await delay(90)
    return JSON.parse(JSON.stringify(tpl)) as NotificationTemplate
  },

  /**
   * Отправляет тестовое сообщение через dev-бота Telegram с текущими песочными переменными и циклами.
   * TODO [API]: POST /v1/notifications/test-send
   */
  async sendTestMessage(payload: SendTestMessageRequest): Promise<SendTestMessageResponse> {
    await delay(160)
    void payload
    return { ok: true, sentAt: new Date().toISOString() }
  },

  /**
   * Подключает новый микросервис-источник событий (на бэкенде также создаёт дефолтный раздел «Общее»).
   * TODO [API]: POST /v1/notifications/microservices
   */
  async saveMicroservice(item: MicroserviceItem): Promise<MicroserviceItem> {
    await delay(60)
    return JSON.parse(JSON.stringify(item)) as MicroserviceItem
  },

  /**
   * Создаёт или обновляет раздел. Если у раздела сменился serviceId, бэкенд мигрирует шаблоны раздела.
   * TODO [API]: POST /v1/notifications/categories
   */
  async saveCategory(item: CategoryItem): Promise<CategoryItem> {
    await delay(60)
    return JSON.parse(JSON.stringify(item)) as CategoryItem
  },

  /**
   * Сохраняет состав и выбранный эталон (benchmarkTemplateId) сквозной группы сверки (P1 • MVP).
   * TODO [API]: POST /v1/notifications/consistency-groups
   */
  async saveConsistencyGroup(group: ConsistencyGroup): Promise<ConsistencyGroup> {
    await delay(60)
    return JSON.parse(JSON.stringify(group)) as ConsistencyGroup
  },
}
