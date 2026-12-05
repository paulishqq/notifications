<script setup lang="ts">
/**
 * @component DuplicateModal
 * Модалка умного дублирования шаблона из общей таблицы в выбранный микросервис и раздел.
 * Автоматически подставляет префикс целевого раздела, гарантирует уникальность event_key,
 * даёт выбрать переносимые фазы state и создаёт копию в статусе draft.
 */
import { computed, onBeforeUnmount, onMounted, reactive, watch } from 'vue'
import { useNotificationsStore } from '../composables/useNotificationsStore'
import type { NotificationTemplate } from '../types'

const props = defineProps<{
  source: NotificationTemplate
}>()

const emit = defineEmits<{
  close: []
  duplicated: [createdId: string, openInEditor: boolean]
}>()

const store = useNotificationsStore()

function makeUniqueEventKey(baseKey: string): string {
  const exists = (k: string) => store.templates.value.some((t) => t.eventKey === k)
  if (!exists(baseKey)) return baseKey
  let n = 2
  while (exists(baseKey + '_' + n)) n++
  return baseKey + '_' + n
}

const form = reactive({
  serviceId: props.source.serviceId,
  categoryId: props.source.categoryId,
  name: props.source.name + ' (копия)',
  eventKey: makeUniqueEventKey(props.source.eventKey + '_copy'),
  selectedStates: props.source.states.map((s) => s.state),
})

const availableCategories = computed(() =>
  store.categories.value.filter((c) => c.serviceId === form.serviceId),
)

watch(
  () => form.serviceId,
  () => {
    const first = availableCategories.value[0]
    if (first) form.categoryId = first.id
  },
)

watch(
  () => form.categoryId,
  (newCatId) => {
    const cat = store.categoryMap.value.get(newCatId)
    if (!cat) return
    const tail = props.source.eventKey.split('.').pop() || 'event'
    const candidate = cat.prefix + tail
    form.eventKey = makeUniqueEventKey(
      store.templates.value.some((t) => t.eventKey === candidate) ? candidate + '_copy' : candidate,
    )
  },
)

function toggleStateKey(stKey: string): void {
  const idx = form.selectedStates.indexOf(stKey)
  if (idx === -1) {
    form.selectedStates.push(stKey)
  } else if (form.selectedStates.length > 1) {
    form.selectedStates.splice(idx, 1)
  }
}

function submit(openEditor: boolean): void {
  const cleanKey = form.eventKey.trim()
  if (!cleanKey) {
    store.showToast('⚠️ Укажите event_key для копии')
    return
  }
  if (store.templates.value.some((t) => t.eventKey === cleanKey)) {
    store.showToast('⚠️ Ключ «' + cleanKey + '» уже занят в текущей ветке')
    return
  }
  const created = store.duplicateTemplateSmart({
    sourceId: props.source.id,
    targetServiceId: form.serviceId,
    targetCategoryId: form.categoryId,
    newName: form.name,
    newEventKey: cleanKey,
    stateKeys: form.selectedStates,
    navigateToTarget: !openEditor,
  })
  if (created) {
    emit('duplicated', created.id, openEditor)
  }
}

function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape') emit('close')
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <div class="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4" @click.self="emit('close')">
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-lg w-full p-5 space-y-4">
        <div class="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h3 class="text-base font-bold text-slate-900">❐ Дублирование уведомления в раздел</h3>
            <p class="text-xs text-slate-500 mt-0.5">Источник: <code class="font-mono text-slate-700">{{ source.eventKey }}</code></p>
          </div>
          <button type="button" class="text-slate-400 hover:text-slate-700 cursor-pointer" @click="emit('close')">✕</button>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label class="block font-semibold text-slate-600 mb-1">Целевой микросервис</label>
            <select v-model="form.serviceId" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-semibold">
              <option v-for="s in store.microservices.value" :key="s.id" :value="s.id">{{ s.name }}</option>
            </select>
          </div>
          <div>
            <label class="block font-semibold text-slate-600 mb-1">Целевой раздел</label>
            <select v-model="form.categoryId" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-semibold">
              <option v-for="c in availableCategories" :key="c.id" :value="c.id">{{ c.name }} ({{ c.prefix }}*)</option>
            </select>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label class="block font-semibold text-slate-600 mb-1">Название нового уведомления</label>
            <input v-model="form.name" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div>
            <label class="block font-semibold text-slate-600 mb-1">Новый ключ (event_key)</label>
            <input v-model="form.eventKey" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono text-emerald-800 bg-emerald-50/40" />
          </div>
        </div>

        <div class="space-y-1.5">
          <div class="text-xs font-semibold text-slate-600">Какие состояния (state) перенести в копию:</div>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="st in source.states"
              :key="st.state"
              type="button"
              class="px-2.5 py-1 rounded-xl border text-xs font-semibold cursor-pointer transition"
              :class="
                form.selectedStates.includes(st.state)
                  ? 'bg-emerald-50 border-emerald-400 text-emerald-800'
                  : 'bg-slate-50 border-slate-200 text-slate-400'
              "
              @click="toggleStateKey(st.state)"
            >
              {{ form.selectedStates.includes(st.state) ? '✓' : '○' }} {{ st.label }} ({{ st.state }})
            </button>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button type="button" class="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer" @click="emit('close')">
            Отмена
          </button>
          <button
            type="button"
            class="px-3.5 py-2 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold cursor-pointer"
            @click="submit(false)"
          >
            Дублировать и перейти в раздел
          </button>
          <button
            type="button"
            class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            @click="submit(true)"
          >
            Дублировать и открыть редактор ↗
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
