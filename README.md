# Сервис нотификаций (Rich UI V2.6)

Изолированный модуль веб-админки управления Telegram-уведомлениями на **Vue 3.5 + TypeScript + Tailwind CSS** с живым симулятором Telegram Bot API 2026, динамическими состояниями `state`, сквозной сверкой с эталоном, историей ревизий и встроенной документацией для разработки.

- **Демо-стенд:** https://paulishqq.github.io/notifications/
- **Изолированный модуль:** `src/modules/notifications/`
- **Встроенное ТЗ (P0–P3, БД, API, чек-лист):** кнопка **`📐 Документация Dev`** внизу левого меню (с экспортом полного ТЗ в Markdown)
- **Эталонные тест-кейсы компилятора V2.6:** `src/modules/notifications/COMPILER_TEST_CASES.md`

## Быстрый старт

```bash
npm install
npm run dev          # Локальный запуск (Vite)
npm run test:logic   # Юнит-тесты компилятора Rich UI V2.6, payloadCompiler и UX-линтера
npm run build        # Продакшен-сборка
```

## Интеграция модуля

1. Перенесите папку `src/modules/notifications/` в хост-приложение и смонтируйте компонент `NotificationAdminView` (экспортируется из `src/modules/notifications/index.ts`), а также перенесите стили превью из `src/style.css`.
2. В файле `src/modules/notifications/api/notificationsApi.ts` замените заглушки `// TODO [API]` на реальные HTTP-вызовы (`bootstrap`, `saveTemplate`, `sendTestMessage`, `saveMicroservice`, `saveCategory`, `saveConsistencyGroup`).
3. Вызовите `useNotificationsStore().hydrateFromApi()` при инициализации раздела.
