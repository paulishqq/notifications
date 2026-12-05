<script setup lang="ts">
/**
 * @component NotificationAdminView
 * Корневая оболочка изолированного модуля «Сервис нотификаций» (главная точка монтирования в хост-админку).
 *
 * Для интеграции в проект:
 * - TODO [API]: при монтировании раздела вызовите store.hydrateFromApi() для загрузки реальных данных с бэкенда.
 * - Тяжёлые модалки (StudioModal, BranchDiffModal, DuplicateModal) и вторичные экраны подгружаются лениво.
 * - studioSessionKey гарантирует чистый remount StudioModal при переходе к шаблону из BranchDiffModal.
 */
import { defineAsyncComponent, ref } from 'vue'
import GlobalTooltipHost from './components/GlobalTooltipHost.vue'
import ServiceCategorySidebar from './components/ServiceCategorySidebar.vue'
import TemplatesTable from './components/TemplatesTable.vue'
import { useNotificationsStore } from './composables/useNotificationsStore'
import type { EnvironmentKey, NotificationTemplate } from './types'

const StudioModal = defineAsyncComponent(() => import('./components/StudioModal.vue'))
const BranchDiffModal = defineAsyncComponent(() => import('./components/BranchDiffModal.vue'))
const ConsistencyGroupsView = defineAsyncComponent(() => import('./components/ConsistencyGroupsView.vue'))
const DevDocsView = defineAsyncComponent(() => import('./components/DevDocsView.vue'))
const DuplicateModal = defineAsyncComponent(() => import('./components/DuplicateModal.vue'))

const store = useNotificationsStore()

const isMobileSidebarOpen = ref(false)
const isDesktopSidebarCollapsed = ref(false)

const editingDraft = ref<NotificationTemplate | null>(null)
// Инкрементируется при каждом открытии карточки: сбрасывает внутренние локальные состояния StudioModal (вкладка, isDirty, поповеры).
const studioSessionKey = ref(0)
const initialStudioStateKey = ref<string | undefined>(undefined)
const duplicatingSource = ref<NotificationTemplate | null>(null)
const comparingEventKey = ref<string | null>(null)

function toggleSidebar(): void {
  if (typeof window !== 'undefined' && window.innerWidth < 1024) {
    isMobileSidebarOpen.value = !isMobileSidebarOpen.value
  } else {
    isDesktopSidebarCollapsed.value = !isDesktopSidebarCollapsed.value
  }
}

function handleCreate(): void {
  initialStudioStateKey.value = 'new'
  studioSessionKey.value++
  editingDraft.value = store.createDraftTemplate()
}

function handleOpen(id: string, stateKey?: string): void {
  const clone = store.getTemplateClone(id)
  if (!clone) return
  initialStudioStateKey.value = stateKey
  studioSessionKey.value++
  editingDraft.value = clone
}

function handleOpenFromBranchDiff(env: EnvironmentKey, eventKey: string, stateKey?: string): void {
  store.activeEnv.value = env
  comparingEventKey.value = null
  const clone = store.getTemplateCloneByEventKey(env, eventKey)
  if (clone) {
    initialStudioStateKey.value = stateKey ?? clone.states[0]?.state
    studioSessionKey.value++
    editingDraft.value = clone
  }
}

function openDuplicateModal(id: string): void {
  const found = store.getTemplateClone(id)
  if (found) {
    editingDraft.value = null
    duplicatingSource.value = found
  }
}

function onDuplicated(createdId: string, openEditor: boolean): void {
  duplicatingSource.value = null
  if (openEditor) {
    handleOpen(createdId)
  }
}
</script>

<template>
  <div class="h-screen w-full flex flex-col bg-slate-50 text-slate-900 overflow-hidden">
    <!-- ЧИСТАЯ ВЕРХНЯЯ ШАПКА -->
    <header class="h-14 px-3 sm:px-5 bg-white border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
      <div class="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          class="w-9 h-9 rounded-xl border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer shrink-0"
          @click="toggleSidebar"
        >
          ☰
        </button>
        <div class="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-600 to-teal-500 text-white font-bold text-xs flex items-center justify-center shadow-xs shrink-0">
          NS
        </div>
        <div class="min-w-0 hidden sm:block">
          <div class="text-sm font-bold text-slate-900 truncate">Сервис нотификаций</div>
          <div class="text-[10.5px] text-slate-400 truncate">Единый центр шаблонов и доставки V2.6</div>
        </div>
      </div>

      <!-- Правый блок: профиль -->
      <div class="flex items-center gap-2 shrink-0">
        <div class="flex items-center gap-2 text-xs">
          <div class="w-7 h-7 rounded-full bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center">A</div>
          <div class="leading-tight hidden sm:block">
            <div class="font-semibold text-slate-800">@admin</div>
            <div class="text-[10px] text-slate-400">ID: 3</div>
          </div>
        </div>
      </div>
    </header>

    <!-- РАБОЧАЯ ОБЛАСТЬ -->
    <main class="flex-1 flex min-h-0 overflow-hidden relative">
      <ServiceCategorySidebar
        :mobile-open="isMobileSidebarOpen"
        :desktop-collapsed="isDesktopSidebarCollapsed"
        @close-mobile="isMobileSidebarOpen = false"
      />

      <TemplatesTable
        v-if="store.sidebarMode.value === 'sections'"
        @create="handleCreate"
        @open="handleOpen"
          @compare-branches="comparingEventKey = $event"
      />
      <ConsistencyGroupsView
        v-else-if="store.sidebarMode.value === 'groups'"
        @open-template="handleOpen"
      />
      <DevDocsView
        v-else
        @back-to-app="store.sidebarMode.value = 'sections'"
      />
    </main>

    <!-- МОДАЛЬНЫЕ ОКНА -->
    <StudioModal
      v-if="editingDraft"
      :key="studioSessionKey"
      v-model="editingDraft"
      :initial-state-key="initialStudioStateKey"
      :suspended="Boolean(comparingEventKey)"
      @close="editingDraft = null"
      @saved="editingDraft = null"
      @duplicate="openDuplicateModal"
      @compare-branches="comparingEventKey = $event"
    />

    <BranchDiffModal
      v-if="comparingEventKey"
      :event-key="comparingEventKey"
      @close="comparingEventKey = null"
      @open-in-studio="handleOpenFromBranchDiff"
    />

    <DuplicateModal
      v-if="duplicatingSource"
      :source="duplicatingSource"
      @close="duplicatingSource = null"
      @duplicated="onDuplicated"
    />

    <GlobalTooltipHost />

    <Teleport to="body">
      <Transition
        enter-active-class="transition duration-150 ease-out"
        enter-from-class="opacity-0 translate-y-2"
        enter-to-class="opacity-100 translate-y-0"
        leave-active-class="transition duration-150 ease-in"
        leave-from-class="opacity-100 translate-y-0"
        leave-to-class="opacity-0 translate-y-2"
      >
        <div
          v-if="store.toastMessage.value"
          class="fixed bottom-4 right-4 z-[9998] px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold shadow-2xl border border-slate-700"
        >
          {{ store.toastMessage.value }}
        </div>
      </Transition>
    </Teleport>
  </div>
</template>
