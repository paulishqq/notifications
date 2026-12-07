/**
 * @module notifications/composables/useDebouncedValue
 * Реактивный дебаунс на базе Vue 3.5 onWatcherCleanup().
 * Используется для поиска по таблице, живого превью Telegram и UX-линтера без лагов при быстром вводе.
 */

import { onWatcherCleanup, ref, watch, type Ref } from 'vue'

export function useDebouncedValue<T>(getter: () => T, delayMs = 140): Ref<T> {
  const state = ref(getter()) as Ref<T>

  watch(getter, (nextVal) => {
    const timer = setTimeout(() => {
      state.value = nextVal
    }, delayMs)

    onWatcherCleanup(() => clearTimeout(timer))
  })

  return state
}
