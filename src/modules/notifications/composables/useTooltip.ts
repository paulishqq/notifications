/**
 * @module notifications/composables/useTooltip
 * Глобальный синглтон-контроллер всплывающих подсказок (<InfoTooltip> + <GlobalTooltipHost>).
 * Заменяет нативные HTML title: рендерится через Teleport в <body>, не обрезается overflow:hidden
 * и автоматически переворачивается вниз, если триггер находится близко к верхнему краю экрана.
 */

import { shallowRef } from 'vue'

export interface ActiveTooltipState {
  triggerEl: HTMLElement
  title: string
  text: string
  top: number
  left: number
  placeBelow: boolean
}

const TOOLTIP_WIDTH = 296
const VIEWPORT_MARGIN = 12
const activeTooltip = shallowRef<ActiveTooltipState | null>(null)
let listenersBound = false

function dismissGlobal(): void {
  if (activeTooltip.value !== null) {
    activeTooltip.value = null
  }
  if (listenersBound && typeof window !== 'undefined') {
    window.removeEventListener('scroll', dismissGlobal, true)
    window.removeEventListener('resize', dismissGlobal)
    window.removeEventListener('mousedown', dismissGlobal)
    listenersBound = false
  }
}

export function useTooltip() {
  function showTooltip(targetEl: HTMLElement, title: string, text: string): void {
    if (!text) return
    const rect = targetEl.getBoundingClientRect()
    let left = rect.left + rect.width / 2 - TOOLTIP_WIDTH / 2
    left = Math.max(VIEWPORT_MARGIN, Math.min(left, window.innerWidth - TOOLTIP_WIDTH - VIEWPORT_MARGIN))

    const estLines = Math.ceil(text.length / 42)
    const estHeight = (title ? 34 : 18) + estLines * 18 + 24
    const placeBelow = rect.top < estHeight + 16
    const top = placeBelow ? rect.bottom + 8 : rect.top - 8

    activeTooltip.value = { triggerEl: targetEl, title, text, top, left, placeBelow }

    if (!listenersBound && typeof window !== 'undefined') {
      window.addEventListener('scroll', dismissGlobal, true)
      window.addEventListener('resize', dismissGlobal)
      window.addEventListener('mousedown', dismissGlobal)
      listenersBound = true
    }
  }

  function hideTooltip(sourceEl?: HTMLElement | null): void {
    if (sourceEl && activeTooltip.value && activeTooltip.value.triggerEl !== sourceEl) return
    dismissGlobal()
  }

  return { activeTooltip, tooltipWidth: TOOLTIP_WIDTH, showTooltip, hideTooltip }
}
