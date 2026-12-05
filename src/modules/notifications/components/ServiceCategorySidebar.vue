<script setup lang="ts">
/**
 * @component ServiceCategorySidebar
 * Левая навигационная панель: переключение режимов (Разделы / Сверка / Документация Dev),
 * выбор конкретного микросервиса-источника событий, дерево разделов с префиксами event_key
 * и встроенные модалки управления микросервисами, разделами и сквозными группами сверки.
 * Адаптив: выезжающий drawer на <lg, сворачиваемая колонка на >=lg, закрытие модалок по Escape.
 */
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useNotificationsStore } from '../composables/useNotificationsStore'
import { CATEGORY_SVGS } from '../constants'
import type { CategoryIconKey, CategoryItem, ConsistencyGroup } from '../types'
import InfoTooltip from './InfoTooltip.vue'

defineProps<{
  mobileOpen: boolean
  desktopCollapsed: boolean
}>()

const emit = defineEmits<{
  closeMobile: []
}>()

const store = useNotificationsStore()
const isMsMenuOpen = ref(false)
const isMsModalOpen = ref(false)
const isCatModalOpen = ref(false)
const isGroupModalOpen = ref(false)

const msForm = reactive({ name: '', slug: '', color: '#10b981' })
const catForm = reactive<{
  id?: string
  serviceId: string
  name: string
  prefix: string
  icon: CategoryIconKey
}>({
  id: undefined,
  serviceId: 'core',
  name: '',
  prefix: '',
  icon: 'wallet',
})

const groupForm = reactive<{ id?: string; name: string; color: string; description: string }>({
  id: undefined,
  name: '',
  color: '#10b981',
  description: '',
})

const canDeleteCategory = computed(() => {
  if (!catForm.id) return false
  return store.categories.value.filter((c) => c.serviceId === catForm.serviceId && c.id !== catForm.id).length > 0
})

function chooseService(id: string): void {
  store.setActiveService(id)
  isMsMenuOpen.value = false
}

function chooseCategory(id: string): void {
  store.setActiveCategory(id)
  emit('closeMobile')
}

function chooseGroup(id: string): void {
  store.sidebarMode.value = 'groups'
  store.activeGroupId.value = id
  emit('closeMobile')
}

function openDevDocs(): void {
  store.sidebarMode.value = 'docs'
  emit('closeMobile')
}

function openCatModal(cat?: CategoryItem): void {
  if (cat) {
    catForm.id = cat.id
    catForm.serviceId = cat.serviceId
    catForm.name = cat.name
    catForm.prefix = cat.prefix
    catForm.icon = cat.icon
  } else {
    catForm.id = undefined
    catForm.serviceId = store.activeService.value.id
    catForm.name = ''
    catForm.prefix = ''
    catForm.icon = 'wallet'
  }
  isCatModalOpen.value = true
}

function submitCat(): void {
  if (!catForm.name.trim() || !catForm.prefix.trim()) return
  const saved = store.saveCategory({
    id: catForm.id,
    serviceId: catForm.serviceId,
    name: catForm.name,
    prefix: catForm.prefix,
    icon: catForm.icon,
  })
  store.setActiveCategory(saved.id)
  isCatModalOpen.value = false
}

function submitMs(): void {
  if (!msForm.name.trim() || !msForm.slug.trim()) return
  store.addMicroservice({ name: msForm.name, slug: msForm.slug, color: msForm.color })
  msForm.name = ''
  msForm.slug = ''
  isMsModalOpen.value = false
}

function openGrpModal(grp?: ConsistencyGroup): void {
  if (grp) {
    groupForm.id = grp.id
    groupForm.name = grp.name
    groupForm.color = grp.color
    groupForm.description = grp.description
  } else {
    groupForm.id = undefined
    groupForm.name = ''
    groupForm.color = '#10b981'
    groupForm.description = ''
  }
  isGroupModalOpen.value = true
}

function onKeydown(e: KeyboardEvent): void {
  if (e.key !== 'Escape') return
  if (isMsModalOpen.value) isMsModalOpen.value = false
  else if (isCatModalOpen.value) isCatModalOpen.value = false
  else if (isGroupModalOpen.value) isGroupModalOpen.value = false
  else if (isMsMenuOpen.value) isMsMenuOpen.value = false
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

function submitGrp(): void {
  if (!groupForm.name.trim()) return
  store.saveConsistencyGroup(groupForm)
  store.sidebarMode.value = 'groups'
  isGroupModalOpen.value = false
}
</script>

<template>
  <!-- Затемнение для мобильного Off-canvas меню -->
  <div
    v-if="mobileOpen"
    class="fixed inset-0 z-30 bg-slate-900/45 backdrop-blur-xs lg:hidden"
    @click="emit('closeMobile')"
  />

  <aside
    class="fixed lg:static inset-y-0 left-0 z-40 w-80 max-w-[86vw] bg-white border-r border-slate-200 flex flex-col shrink-0 transition-transform duration-200"
    :class="[
      mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
      desktopCollapsed ? 'lg:hidden' : 'lg:flex',
    ]"
  >
    <!-- Верхний переключатель режима: Разделы / Сквозные группы сверки -->
    <div class="p-3 border-b border-slate-200 bg-slate-50/70">
      <div class="grid grid-cols-2 bg-slate-200/75 p-1 rounded-xl text-xs font-semibold">
        <button
          type="button"
          class="py-1.5 rounded-lg transition cursor-pointer"
          :class="store.sidebarMode.value === 'sections' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'"
          @click="store.sidebarMode.value = 'sections'"
        >
          📂 Разделы
        </button>
        <button
          type="button"
          class="py-1.5 rounded-lg transition cursor-pointer flex items-center justify-center gap-1"
          :class="store.sidebarMode.value === 'groups' ? 'bg-white text-emerald-800 shadow-xs' : 'text-slate-600 hover:text-slate-900'"
          @click="store.sidebarMode.value = 'groups'"
        >
          <span>🧩 Сверка ({{ store.consistencyGroups.value.length }})</span>
        </button>
      </div>
    </div>

    <!-- РЕЖИМ 1: МИКРОСЕРВИСЫ И РАЗДЕЛЫ -->
    <template v-if="store.sidebarMode.value !== 'groups'">
      <div class="p-3.5 border-b border-slate-200 relative">
        <div class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5 flex items-center justify-between">
          <span class="inline-flex items-center gap-1.5">
            <span>Источник событий</span>
            <InfoTooltip
              title="Выбор микросервиса"
              text="Переключайтесь между микросервисами (Ядро, Карты, Кредиты) для изолированной работы с их разделами и уведомлениями."
            />
          </span>
        </div>

        <button
          type="button"
          class="w-full px-3 py-2.5 rounded-xl bg-slate-50 hover:bg-white border border-slate-200 hover:border-emerald-500 flex items-center justify-between gap-2 text-left transition cursor-pointer"
          @click="isMsMenuOpen = !isMsMenuOpen"
        >
          <div class="flex items-center gap-2.5 min-w-0">
            <span
              class="w-2.5 h-2.5 rounded-full shrink-0"
              :style="{ backgroundColor: store.activeService.value.color }"
            />
            <div class="min-w-0">
              <div class="text-xs font-bold text-slate-900 truncate">
                {{ store.activeService.value.name }}
              </div>
              <div class="text-[10.5px] text-slate-400 truncate">
                {{ store.activeService.value.slug + ' • ' + store.activeService.value.proto }}
              </div>
            </div>
          </div>
          <span class="text-xs text-slate-400">▾</span>
        </button>

        <div v-if="isMsMenuOpen" class="fixed inset-0 z-40" @click="isMsMenuOpen = false" />
        <div
          v-if="isMsMenuOpen"
          class="absolute left-3.5 right-3.5 top-[86px] z-50 bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden"
        >
          <div class="p-1.5 space-y-0.5">
            <button
              v-for="svc in store.microservices.value"
              :key="svc.id"
              type="button"
              class="w-full px-3 py-2 rounded-xl flex items-center justify-between text-xs font-semibold cursor-pointer"
              :class="store.activeServiceId.value === svc.id ? 'bg-emerald-50 text-emerald-800' : 'hover:bg-slate-50 text-slate-700'"
              @click="chooseService(svc.id)"
            >
              <span class="flex items-center gap-2">
                <span class="w-2.5 h-2.5 rounded-full" :style="{ backgroundColor: svc.color }" />
                <span>{{ svc.name }}</span>
              </span>
              <span class="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600">{{ store.serviceCounts.value[svc.id] ?? 0 }}</span>
            </button>
          </div>
          <div class="p-2 bg-slate-50 border-t border-slate-200">
            <button
              type="button"
              class="w-full py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold cursor-pointer"
              @click="isMsMenuOpen = false; isMsModalOpen = true"
            >
              + Подключить микросервис
            </button>
          </div>
        </div>
      </div>

      <div class="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
        <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400 inline-flex items-center gap-1.5">
          <span>Разделы</span>
          <InfoTooltip
            title="Разделы и префиксы"
            text="Логические папки внутри микросервиса (Кошелёк, Обмены, AML и др.). Префикс автоматически подставляется в event_key при создании или дублировании."
          />
        </span>
        <button
          type="button"
          class="text-xs font-semibold text-emerald-600 hover:bg-emerald-50 px-2 py-1 rounded-lg cursor-pointer"
          @click="openCatModal()"
        >
          + Раздел
        </button>
      </div>

      <nav class="flex-1 overflow-y-auto p-2.5 space-y-0.5">
        <button
          type="button"
          class="w-full px-3 py-2 rounded-xl flex items-center justify-between text-xs font-bold transition cursor-pointer"
          :class="store.activeCategoryId.value === 'all' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'hover:bg-slate-50 text-slate-700 border border-transparent'"
          @click="chooseCategory('all')"
        >
          <span class="flex items-center gap-2"><span class="w-2 h-2 rounded-full bg-emerald-500" />Все разделы</span>
          <span class="px-2 py-0.5 rounded-full text-[11px] bg-slate-100 text-slate-600">{{ store.categoryCounts.value.all ?? 0 }}</span>
        </button>

        <div
          v-for="cat in store.visibleCategories.value"
          :key="cat.id"
          class="group px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 cursor-pointer transition border"
          :class="store.activeCategoryId.value === cat.id ? 'bg-emerald-50 text-emerald-900 border-emerald-200' : 'hover:bg-slate-50 text-slate-700 border-transparent'"
          @click="chooseCategory(cat.id)"
        >
          <div class="flex items-center gap-2.5 min-w-0">
            <span
              class="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
              :class="store.activeCategoryId.value === cat.id ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-500'"
              v-html="CATEGORY_SVGS[cat.icon] || CATEGORY_SVGS.common"
            />
            <div class="min-w-0">
              <div class="text-xs font-semibold truncate">{{ cat.name }}</div>
              <div class="font-mono text-[10px] text-slate-400 truncate">{{ cat.prefix }}*</div>
            </div>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <button
              type="button"
              class="lg:opacity-0 lg:group-hover:opacity-100 p-1 rounded hover:bg-slate-200/70 text-[11px] text-slate-500 cursor-pointer"
              @click.stop="openCatModal(cat)"
            >
              ⚙️
            </button>
            <span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600">
              {{ store.categoryCounts.value[cat.id] ?? 0 }}
            </span>
          </div>
        </div>
      </nav>
    </template>

    <!-- РЕЖИМ 2: СКВОЗНЫЕ ГРУППЫ СВЕРКИ ОДНОТИПНЫХ УВЕДОМЛЕНИЙ -->
    <template v-else>
      <div class="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
        <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400 inline-flex items-center gap-1.5">
          <span>Группы сверки</span>
          <InfoTooltip
            title="Сквозные группы сверки"
            text="Объединяйте однотипные уведомления из разных микросервисов и разделов (например, все уведомления отправки или 3DS/PIN коды), чтобы сверять их тексты, таблицы и переводы относительно эталона."
          />
        </span>
        <button
          type="button"
          class="text-xs font-semibold text-emerald-600 hover:bg-emerald-50 px-2 py-1 rounded-lg cursor-pointer"
          @click="openGrpModal()"
        >
          + Группа
        </button>
      </div>

      <div class="flex-1 overflow-y-auto p-3 space-y-2">
        <div
          v-for="grp in store.consistencyGroups.value"
          :key="grp.id"
          class="group p-3 rounded-2xl border cursor-pointer transition"
          :class="store.activeGroupId.value === grp.id ? 'bg-emerald-50/70 border-emerald-300 shadow-2xs' : 'bg-white hover:bg-slate-50 border-slate-200'"
          @click="chooseGroup(grp.id)"
        >
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="w-2.5 h-2.5 rounded-full shrink-0" :style="{ backgroundColor: grp.color }" />
              <span class="text-xs font-bold text-slate-900 truncate">{{ grp.name }}</span>
            </div>
            <div class="flex items-center gap-1 shrink-0">
              <button
                type="button"
                class="lg:opacity-0 lg:group-hover:opacity-100 text-[11px] text-slate-400 hover:text-slate-700 px-1 cursor-pointer"
                @click.stop="openGrpModal(grp)"
              >
                ⚙️
              </button>
              <span class="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-slate-100 text-slate-700">
                {{ store.groupCountsInActiveEnv.value.get(grp.id) ?? 0 }} шт.
              </span>
            </div>
          </div>
          <p v-if="grp.description" class="text-[11px] text-slate-500 mt-1 line-clamp-2 leading-snug">
            {{ grp.description }}
          </p>
        </div>
      </div>
    </template>

    <!-- Нижний блок: Документация для разработчиков + индикатор шины -->
    <div class="p-3 border-t border-slate-200 bg-slate-50/80 space-y-2">
      <button
        type="button"
        class="w-full px-3 py-2.5 rounded-xl border text-left transition cursor-pointer flex items-center justify-between gap-2"
        :class="
          store.sidebarMode.value === 'docs'
            ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
            : 'bg-white hover:bg-emerald-50/60 text-slate-800 border-slate-200 hover:border-emerald-300'
        "
        @click="openDevDocs"
      >
        <div class="flex items-center gap-2.5 min-w-0">
          <span
            class="w-7 h-7 rounded-lg flex items-center justify-center text-sm shrink-0"
            :class="store.sidebarMode.value === 'docs' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-100 text-slate-700'"
          >
            📐
          </span>
          <div class="min-w-0">
            <div class="text-xs font-bold truncate">Документация Dev</div>
            <div
              class="text-[10px] truncate"
              :class="store.sidebarMode.value === 'docs' ? 'text-slate-300' : 'text-slate-400'"
            >
              Архитектура, P0–P3, API
            </div>
          </div>
        </div>
        <span
          class="px-1.5 py-0.5 rounded-md text-[10px] font-bold shrink-0"
          :class="store.sidebarMode.value === 'docs' ? 'bg-emerald-500 text-slate-950' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'"
        >
          Handoff
        </span>
      </button>

      <div class="px-3 py-2 rounded-xl bg-white border border-slate-200 text-[11px] text-slate-600 flex items-center justify-between">
        <span class="flex items-center gap-1.5">
          <span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span>Шина событий активна</span>
        </span>
        <span class="font-mono text-slate-400">gRPC / Kafka</span>
      </div>
    </div>

    <!-- Модалка подключения микросервиса -->
    <Teleport to="body">
      <div v-if="isMsModalOpen" class="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4" @click.self="isMsModalOpen = false">
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-3.5">
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-bold text-slate-900">Подключить микросервис</h3>
            <button type="button" class="text-slate-400 hover:text-slate-700 cursor-pointer" @click="isMsModalOpen = false">✕</button>
          </div>
          <input v-model="msForm.name" type="text" placeholder="Название (например: Эквайринг)" class="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl" />
          <div class="grid grid-cols-3 gap-2">
            <input v-model="msForm.slug" type="text" placeholder="merchant-service" class="col-span-2 px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl" />
            <input v-model="msForm.color" type="color" class="w-full h-9 rounded-xl border border-slate-200 cursor-pointer" />
          </div>
          <div class="flex justify-end gap-2 pt-1">
            <button type="button" class="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer" @click="isMsModalOpen = false">Отмена</button>
            <button type="button" class="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold cursor-pointer" @click="submitMs">Подключить</button>
          </div>
        </div>
      </div>

      <!-- Модалка создания/редактирования раздела -->
      <div v-if="isCatModalOpen" class="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4" @click.self="isCatModalOpen = false">
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-3.5">
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-bold text-slate-900">{{ catForm.id ? 'Редактировать раздел' : 'Новый раздел нотификаций' }}</h3>
            <button type="button" class="text-slate-400 hover:text-slate-700 cursor-pointer" @click="isCatModalOpen = false">✕</button>
          </div>
          <select v-model="catForm.serviceId" class="w-full px-3 py-2 text-xs font-semibold border border-slate-200 rounded-xl bg-slate-50">
            <option v-for="s in store.microservices.value" :key="s.id" :value="s.id">{{ s.name }}</option>
          </select>
          <input v-model="catForm.name" type="text" placeholder="Название раздела (например: Стейкинг)" class="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl" />
          <input v-model="catForm.prefix" type="text" placeholder="Префикс ключа (например: stake.)" class="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl" />
          <div class="flex items-center justify-between pt-1">
            <button
              v-if="canDeleteCategory"
              type="button"
              class="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
              @click="store.deleteCategory(catForm.id!); isCatModalOpen = false"
            >
              Удалить раздел
            </button>
            <span v-else />
            <div class="flex gap-2">
              <button type="button" class="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer" @click="isCatModalOpen = false">Отмена</button>
              <button type="button" class="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold cursor-pointer" @click="submitCat">Сохранить</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Модалка создания/редактирования сквозной группы сверки -->
      <div v-if="isGroupModalOpen" class="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4" @click.self="isGroupModalOpen = false">
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-3.5">
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-bold text-slate-900">{{ groupForm.id ? 'Настройка группы сверки' : 'Новая группа сверки' }}</h3>
            <button type="button" class="text-slate-400 hover:text-slate-700 cursor-pointer" @click="isGroupModalOpen = false">✕</button>
          </div>
          <div class="grid grid-cols-6 gap-2">
            <input v-model="groupForm.name" type="text" placeholder="Например: 📤 Выплаты и выводы" class="col-span-5 px-3 py-2 text-xs border border-slate-200 rounded-xl" />
            <input v-model="groupForm.color" type="color" class="w-full h-9 rounded-xl border border-slate-200 cursor-pointer" />
          </div>
          <textarea v-model="groupForm.description" rows="2" placeholder="Что сверяем в этой группе..." class="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl" />
          <div class="flex items-center justify-between pt-1">
            <button
              v-if="groupForm.id && store.consistencyGroups.value.length > 1"
              type="button"
              class="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
              @click="store.deleteConsistencyGroup(groupForm.id!); isGroupModalOpen = false"
            >
              Удалить группу
            </button>
            <span v-else />
            <div class="flex gap-2">
              <button type="button" class="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer" @click="isGroupModalOpen = false">Отмена</button>
              <button type="button" class="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold cursor-pointer" @click="submitGrp">Сохранить</button>
            </div>
          </div>
        </div>
      </div>
    </Teleport>
  </aside>
</template>
