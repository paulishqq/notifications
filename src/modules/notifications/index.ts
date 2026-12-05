/**
 * @module notifications/index
 * Публичная точка входа изолированного модуля «Сервис нотификаций» (Vue 3.5 + TypeScript).
 *
 * Подключение в хост-админку:
 * 1. Смонтируйте <NotificationAdminView /> на нужном маршруте.
 * 2. Замените заглушки // TODO [API] в api/notificationsApi.ts на реальный HTTP-клиент.
 * 3. При инициализации раздела вызовите useNotificationsStore().hydrateFromApi().
 */

export { default as NotificationAdminView } from './NotificationAdminView.vue'
export {
  notificationsApi,
  type BootstrapPayload,
  type SaveTemplateMultiRequest,
  type SaveTemplateMultiResponse,
  type SendTestMessageRequest,
  type SendTestMessageResponse,
} from './api/notificationsApi'
export { useNotificationsStore } from './composables/useNotificationsStore'
export * from './types'
