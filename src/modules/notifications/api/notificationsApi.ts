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
  EnvironmentKey,
  LocaleCode,
  LoopVariableConfig,
  MicroserviceItem,
  NotificationTemplate,
} from '../types'

/** Полный снимок справочников и 3 веток, возвращаемый при старте раздела. */
export interface BootstrapPayload {
  microservices: MicroserviceItem[]
  categories: CategoryItem[]
  envTemplates: Record<EnvironmentKey, NotificationTemplate[]>
  consistencyGroups: ConsistencyGroup[]
}

/** Запрос атомарного сохранения шаблона одновременно в 1–3 выбранные ветки (DEV / DEMO / PROD). */
export interface SaveTemplateMultiRequest {
  targetEnvs: EnvironmentKey[]
  template: NotificationTemplate
}

export interface SaveTemplateMultiResponse {
  ok: boolean
  updatedAt: string
}

/** Запрос тестовой отправки конкретного state и локали напрямую в Telegram тестировщику. */
export interface SendTestMessageRequest {
  environment: EnvironmentKey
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
   * Загружает справочники, группы сверки и реестр шаблонов всех 3 веток.
   * TODO [API]: GET /v1/notifications/bootstrap?env={env}
   * Верните реальный BootstrapPayload вместо null после подключения бэкенда.
   */
  async bootstrap(env: EnvironmentKey): Promise<BootstrapPayload | null> {
    await delay(40)
    void env
    return null
  },

  /**
   * Атомарно сохраняет (создаёт или обновляет) шаблон в каждой ветке из targetEnvs[].
   * На сервере для каждой обновлённой ветки инкрементируется version и пишется ревизия в template_versions.
   * TODO [API]: POST /v1/notifications/templates/save-multi
   */
  async saveTemplateMulti(req: SaveTemplateMultiRequest): Promise<SaveTemplateMultiResponse> {
    await delay(90)
    void req
    return { ok: true, updatedAt: new Date().toISOString() }
  },

  /** Обёртка одиночного сохранения в одну ветку (используется для быстрой правки в «Сверке»). */
  async saveTemplate(env: EnvironmentKey, tpl: NotificationTemplate): Promise<NotificationTemplate> {
    await this.saveTemplateMulti({ targetEnvs: [env], template: tpl })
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
   * Создаёт или обновляет раздел. Если у раздела сменился serviceId, бэкенд мигрирует шаблоны во всех 3 ветках.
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
