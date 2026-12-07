/**
 * @module notifications/composables/useNotificationsStore
 * Синглтон-стор модуля (без привязки к Pinia — легко переносится в любую хост-админку).
 *
 * Ключевые оптимизации:
 * - Реестр шаблонов хранится в shallowRef (иммутабельная замена массива) + Map-индекс поиска O(1).
 * - Пока не подключён реальный бэкенд, состояние сохраняется в localStorage с дебаунсом 300 мс.
 */
import { computed, ref, shallowRef, toRaw, watch } from 'vue'
import { notificationsApi } from '../api/notificationsApi'
import {
  DEFAULT_SANDBOX_VARS,
  INITIAL_CATEGORIES,
  INITIAL_CONSISTENCY_GROUPS,
  INITIAL_LOOP_VARS,
  INITIAL_MICROSERVICES,
  INITIAL_TEMPLATES,
  PRODUCT_LOCALES,
} from '../constants'
import type {
  CategoryIconKey,
  CategoryItem,
  ConsistencyGroup,
  LoopVariableConfig,
  MicroserviceItem,
  NotificationTemplate,
  TemplateStatus,
} from '../types'
import { extractTemplateVariables } from '../utils/payloadCompiler'
import { useDebouncedValue } from './useDebouncedValue'

export interface TemplateIndexEntry {
  searchBlob: string
  hasRu: boolean
  hasEng: boolean
  extraLocalesCount: number
  extraLocalesTooltip: string
}

export function clonePlain<T>(source: T): T {
  const raw = toRaw(source)
  try {
    return structuredClone(raw)
  } catch {
    return JSON.parse(JSON.stringify(raw)) as T
  }
}

export function formatNow(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes())
}

/** Предвычисляет поисковый индекс и бейджи локалей (RU / ENG / +N) для мгновенного рендера таблицы. */
function buildIndexEntry(tpl: NotificationTemplate): TemplateIndexEntry {
  const hasRu = tpl.states.some((s) => Boolean(s.texts.RU?.trim()))
  const hasEng = tpl.states.some((s) => Boolean(s.texts.ENG?.trim()))
  const extraLabels: string[] = []

  for (const loc of PRODUCT_LOCALES) {
    if (loc.code === 'RU' || loc.code === 'ENG') continue
    if (tpl.states.some((s) => Boolean(s.texts[loc.code]?.trim()))) {
      extraLabels.push(loc.code + ' (' + loc.label + ')')
    }
  }

  const statesSearch = tpl.states
    .map((s) => s.state + ' ' + s.label + ' ' + (s.texts.RU ?? '') + ' ' + (s.texts.ENG ?? ''))
    .join(' ')
  const varsSearch = tpl.customVars.map((v) => '{' + v + '}').join(' ')
  const searchBlob = (tpl.eventKey + ' ' + tpl.name + ' ' + varsSearch + ' ' + statesSearch).toLowerCase()

  return {
    searchBlob,
    hasRu,
    hasEng,
    extraLocalesCount: extraLabels.length,
    extraLocalesTooltip: extraLabels.join(', '),
  }
}

/** Ключ локального демо-кэша. При переходе на боевой API запись в localStorage можно отключить в schedulePersist(). */
const STORAGE_KEY = 'ns_notifications_admin_v27'

interface PersistedStoreState {
  templates: NotificationTemplate[]
  microservices: MicroserviceItem[]
  categories: CategoryItem[]
  consistencyGroups: ConsistencyGroup[]
  sandboxVars: Record<string, string>
  loopVars: Record<string, LoopVariableConfig>
}

function loadPersistedState(): PersistedStoreState | null {
  if (typeof window === 'undefined' || !window.localStorage) return null
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<PersistedStoreState>
    if (!Array.isArray(parsed.templates) || !Array.isArray(parsed.categories) || parsed.categories.length === 0) {
      return null
    }
    const validMs = Array.isArray(parsed.microservices) && parsed.microservices.length > 0
      ? parsed.microservices
      : clonePlain(INITIAL_MICROSERVICES)
    return {
      templates: parsed.templates,
      microservices: validMs,
      categories: parsed.categories,
      consistencyGroups: parsed.consistencyGroups ?? clonePlain(INITIAL_CONSISTENCY_GROUPS),
      sandboxVars: parsed.sandboxVars ?? clonePlain(DEFAULT_SANDBOX_VARS),
      loopVars: parsed.loopVars ?? clonePlain(INITIAL_LOOP_VARS),
    }
  } catch {
    return null
  }
}

const restored = loadPersistedState()

const templates = shallowRef<NotificationTemplate[]>(restored?.templates ?? clonePlain(INITIAL_TEMPLATES))
const indexMap = new Map<string, TemplateIndexEntry>()

function rebuildIndex(): void {
  indexMap.clear()
  for (const tpl of templates.value) {
    indexMap.set(tpl.id, buildIndexEntry(tpl))
  }
}
rebuildIndex()

const microservices = ref<MicroserviceItem[]>(restored?.microservices ?? clonePlain(INITIAL_MICROSERVICES))
const categories = ref<CategoryItem[]>(restored?.categories ?? clonePlain(INITIAL_CATEGORIES))
const consistencyGroups = ref<ConsistencyGroup[]>(restored?.consistencyGroups ?? clonePlain(INITIAL_CONSISTENCY_GROUPS))
const sandboxVars = ref<Record<string, string>>(restored?.sandboxVars ?? clonePlain(DEFAULT_SANDBOX_VARS))
const loopVars = ref<Record<string, LoopVariableConfig>>(restored?.loopVars ?? clonePlain(INITIAL_LOOP_VARS))

let persistTimer: ReturnType<typeof setTimeout> | null = null
function schedulePersist(): void {
  if (typeof window === 'undefined' || !window.localStorage) return
  if (persistTimer) clearTimeout(persistTimer)
  persistTimer = setTimeout(() => {
    try {
      const snapshot: PersistedStoreState = {
        templates: toRaw(templates.value),
        microservices: toRaw(microservices.value),
        categories: toRaw(categories.value),
        consistencyGroups: toRaw(consistencyGroups.value),
        sandboxVars: toRaw(sandboxVars.value),
        loopVars: toRaw(loopVars.value),
      }
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot))
    } catch {
      // ignore quota / private mode errors
    }
  }, 300)
}

watch(
  [microservices, categories, consistencyGroups, sandboxVars, loopVars],
  schedulePersist,
  { deep: true },
)

const sidebarMode = ref<'sections' | 'groups' | 'docs'>('sections')
const activeServiceId = ref<string>(microservices.value[0]?.id ?? 'core')
const activeCategoryId = ref<string>('all')
const activeGroupId = ref<string>(INITIAL_CONSISTENCY_GROUPS[0]?.id ?? 'grp_send')
const statusFilter = ref<TemplateStatus>('active')
const searchQuery = ref<string>('')
const debouncedSearch = useDebouncedValue(() => searchQuery.value.trim().toLowerCase(), 140)
const highlightedTemplateId = ref<string | null>(null)

const isLoading = ref(false)
const isSaving = ref(false)
const lastError = ref<string | null>(null)
const toastMessage = ref<string | null>(null)
let toastTimer: ReturnType<typeof setTimeout> | null = null

function extractErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message
  return typeof err === 'string' && err ? err : 'Неизвестная ошибка сети'
}

export function useNotificationsStore() {
  function showToast(msg: string): void {
    toastMessage.value = msg
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = setTimeout(() => {
      toastMessage.value = null
    }, 2800)
  }

  async function copyToClipboard(text: string, label: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      // ignore clipboard errors
    }
    showToast('📋 Скопировано: ' + label)
  }

  function setTemplates(nextList: NotificationTemplate[]): void {
    templates.value = nextList
    rebuildIndex()
    schedulePersist()
  }

  const serviceMap = computed(() => {
    const m = new Map<string, MicroserviceItem>()
    for (const s of microservices.value) m.set(s.id, s)
    return m
  })

  const categoryMap = computed(() => {
    const m = new Map<string, CategoryItem>()
    for (const c of categories.value) m.set(c.id, c)
    return m
  })

  const activeService = computed<MicroserviceItem>(() =>
    serviceMap.value.get(activeServiceId.value) ?? microservices.value[0]!,
  )

  const visibleCategories = computed<CategoryItem[]>(() =>
    categories.value.filter((c) => c.serviceId === activeService.value.id),
  )

  const activeCategory = computed<CategoryItem | null>(() =>
    activeCategoryId.value === 'all' ? null : (categoryMap.value.get(activeCategoryId.value) ?? null),
  )

  const activeGroup = computed<ConsistencyGroup | null>(
    () => consistencyGroups.value.find((g) => g.id === activeGroupId.value) ?? consistencyGroups.value[0] ?? null,
  )

  const globalCounts = computed(() => {
    const byService: Record<string, number> = {}
    const byCategory: Record<string, number> = {}
    for (const tpl of templates.value) {
      byService[tpl.serviceId] = (byService[tpl.serviceId] ?? 0) + 1
      byCategory[tpl.categoryId] = (byCategory[tpl.categoryId] ?? 0) + 1
    }
    return { byService, byCategory }
  })

  const serviceCounts = computed(() => globalCounts.value.byService)
  const categoryCounts = computed(() => {
    const c: Record<string, number> = { ...globalCounts.value.byCategory }
    c.all = globalCounts.value.byService[activeService.value.id] ?? 0
    return c
  })

  const scopedTemplates = computed<NotificationTemplate[]>(() => {
    const svc = activeService.value.id
    const cat = activeCategoryId.value
    return templates.value.filter((t) => {
      if (t.serviceId !== svc) return false
      if (cat !== 'all' && t.categoryId !== cat) return false
      return true
    })
  })

  const statusCounts = computed<Record<TemplateStatus, number>>(() => {
    const res: Record<TemplateStatus, number> = {
      active: 0,
      draft: 0,
      disabled: 0,
      deleted: 0,
    }
    for (const t of scopedTemplates.value) {
      res[t.status]++
    }
    return res
  })

  const filteredTemplates = computed<NotificationTemplate[]>(() => {
    const st = statusFilter.value
    const q = debouncedSearch.value
    return scopedTemplates.value.filter((t) => {
      if (t.status !== st) return false
      if (!q) return true
      const idx = indexMap.get(t.id)
      return idx ? idx.searchBlob.includes(q) : t.eventKey.toLowerCase().includes(q)
    })
  })

  function getTemplateIndex(id: string): TemplateIndexEntry {
    return (
      indexMap.get(id) ?? {
        searchBlob: '',
        hasRu: false,
        hasEng: false,
        extraLocalesCount: 0,
        extraLocalesTooltip: '',
      }
    )
  }

  const groupCounts = computed(() => {
    void templates.value
    const res = new Map<string, number>()
    for (const grp of consistencyGroups.value) {
      let cnt = 0
      for (const id of grp.templateIds) {
        if (indexMap.has(id)) cnt++
      }
      res.set(grp.id, cnt)
    }
    return res
  })

  function getGroupsForTemplate(tplId: string): ConsistencyGroup[] {
    return consistencyGroups.value.filter((g) => g.templateIds.includes(tplId))
  }

  function toggleTemplateInGroup(groupId: string, tplId: string): void {
    const grp = consistencyGroups.value.find((g) => g.id === groupId)
    if (!grp) return
    const idx = grp.templateIds.indexOf(tplId)
    if (idx === -1) {
      grp.templateIds.push(tplId)
      if (!grp.benchmarkTemplateId) grp.benchmarkTemplateId = tplId
    } else {
      grp.templateIds.splice(idx, 1)
      if (grp.benchmarkTemplateId === tplId) {
        grp.benchmarkTemplateId = grp.templateIds[0] ?? ''
      }
    }
    void notificationsApi.saveConsistencyGroup(clonePlain(grp)).catch((err) => {
      showToast('❌ Ошибка обновления группы сверки: ' + extractErrorMessage(err))
    })
  }

  function setGroupBenchmark(groupId: string, tplId: string): void {
    const grp = consistencyGroups.value.find((g) => g.id === groupId)
    if (!grp) return
    grp.benchmarkTemplateId = tplId
    void notificationsApi.saveConsistencyGroup(clonePlain(grp)).catch((err) => {
      showToast('❌ Ошибка сохранения эталона: ' + extractErrorMessage(err))
    })
  }

  function saveConsistencyGroup(payload: {
    id?: string
    name: string
    color: string
    description: string
  }): ConsistencyGroup {
    if (payload.id) {
      const existing = consistencyGroups.value.find((g) => g.id === payload.id)
      if (existing) {
        existing.name = payload.name.trim()
        existing.color = payload.color
        existing.description = payload.description.trim()
        void notificationsApi.saveConsistencyGroup(clonePlain(existing)).catch((err) => {
          showToast('❌ Ошибка сохранения группы сверки: ' + extractErrorMessage(err))
        })
        return existing
      }
    }
    const created: ConsistencyGroup = {
      id: 'grp_' + Date.now(),
      name: payload.name.trim(),
      color: payload.color || '#10b981',
      description: payload.description.trim(),
      templateIds: [],
      benchmarkTemplateId: '',
    }
    consistencyGroups.value.push(created)
    activeGroupId.value = created.id
    void notificationsApi.saveConsistencyGroup(clonePlain(created)).catch((err) => {
      showToast('❌ Ошибка создания группы сверки: ' + extractErrorMessage(err))
    })
    return created
  }

  function deleteConsistencyGroup(groupId: string): void {
    if (consistencyGroups.value.length <= 1) return
    consistencyGroups.value = consistencyGroups.value.filter((g) => g.id !== groupId)
    if (activeGroupId.value === groupId) {
      activeGroupId.value = consistencyGroups.value[0]?.id ?? ''
    }
  }

  function setActiveService(serviceId: string): void {
    activeServiceId.value = serviceId
    if (activeCategoryId.value !== 'all') {
      const cat = categoryMap.value.get(activeCategoryId.value)
      if (cat && cat.serviceId !== serviceId) activeCategoryId.value = 'all'
    }
  }

  function setActiveCategory(categoryId: string): void {
    sidebarMode.value = 'sections'
    activeCategoryId.value = categoryId
  }

  function addMicroservice(payload: { name: string; slug: string; color: string }): MicroserviceItem {
    const rawId = payload.slug.replace(/[^a-z0-9_-]/gi, '').toLowerCase() || ('svc_' + Date.now())
    const id = microservices.value.some((m) => m.id === rawId) ? rawId + '_' + Date.now().toString(36).slice(-4) : rawId
    const created: MicroserviceItem = {
      id,
      name: payload.name.trim(),
      slug: payload.slug.trim(),
      proto: 'gRPC • Активен',
      color: payload.color || '#10b981',
    }
    microservices.value.push(created)
    categories.value.push({
      id: id + '_common',
      serviceId: id,
      name: 'Общее',
      prefix: id + '.',
      icon: 'common',
    })
    activeServiceId.value = created.id
    activeCategoryId.value = 'all'
    void notificationsApi.saveMicroservice(created).catch((err) => {
      showToast('❌ Ошибка сохранения микросервиса: ' + extractErrorMessage(err))
    })
    showToast('Микросервис «' + created.name + '» подключён')
    return created
  }

  function saveCategory(payload: {
    id?: string
    serviceId: string
    name: string
    prefix: string
    icon: CategoryIconKey
  }): CategoryItem {
    const cleanPrefixBase = payload.prefix.trim().replace(/^\.+|\.+$/g, '')
    const prefix = (cleanPrefixBase || 'cat') + '.'
    if (payload.id) {
      const found = categories.value.find((c) => c.id === payload.id)
      if (found) {
        const prevServiceId = found.serviceId
        found.serviceId = payload.serviceId
        found.name = payload.name.trim()
        found.prefix = prefix
        found.icon = payload.icon
        if (prevServiceId !== payload.serviceId) {
          const updated = templates.value.map((t) =>
            t.categoryId === found.id ? { ...t, serviceId: payload.serviceId } : t,
          )
          setTemplates(updated)
        }
        void notificationsApi.saveCategory(found).catch((err) => {
          showToast('❌ Ошибка сохранения раздела: ' + extractErrorMessage(err))
        })
        showToast('Раздел «' + found.name + '» обновлён')
        return found
      }
    }
    const created: CategoryItem = {
      id: 'cat_' + Date.now(),
      serviceId: payload.serviceId,
      name: payload.name.trim(),
      prefix,
      icon: payload.icon,
    }
    categories.value.push(created)
    void notificationsApi.saveCategory(created).catch((err) => {
      showToast('❌ Ошибка создания раздела: ' + extractErrorMessage(err))
    })
    showToast('Раздел «' + created.name + '» создан')
    return created
  }

  function deleteCategory(categoryId: string): void {
    const target = categoryMap.value.get(categoryId)
    if (!target) return
    const siblings = categories.value.filter(
      (c) => c.serviceId === target.serviceId && c.id !== categoryId,
    )
    if (siblings.length === 0) return
    const fallbackId = siblings[0]!.id

    const updated = templates.value.map((t) =>
      t.categoryId === categoryId ? { ...t, categoryId: fallbackId } : t,
    )
    setTemplates(updated)

    categories.value = categories.value.filter((c) => c.id !== categoryId)
    if (activeCategoryId.value === categoryId) activeCategoryId.value = 'all'
  }

  function createDraftTemplate(): NotificationTemplate {
    const svcId = activeService.value.id
    const svcCats = categories.value.filter((c) => c.serviceId === svcId)
    const cat = svcCats.find((c) => c.id === activeCategoryId.value) ?? svcCats[0] ?? categories.value[0]!

    return {
      id: '',
      serviceId: svcId,
      categoryId: cat.id,
      name: '',
      eventKey: cat.prefix + 'new_operation',
      status: 'active',
      fallbackLocale: 'ENG',
      customVars: ['amount', 'token', 'wallet_name'],
      version: 1,
      author: '@admin',
      updatedAt: formatNow(),
      history: [],
      states: [
        {
          state: 'new',
          label: 'Новое',
          labelEn: 'New',
          color: 'blue',
          iconSlot: 18,
          enabled: true,
          texts: {
            RU: '@@ICO_18@@ <b>Операция создана</b> <pill_url url="https://docs.example.com" style="primary" icon="12">Инструкция ↗</pill_url>\n@@ICO_73@@ <b>принята в обработку</b>\n\n<table_striped>\n<tr><td>Сумма</td><td_right><b>{amount} {token}</b></td_right></tr>\n<tr><td>Кошелёк</td><td_right><b>{wallet_name}</b></td_right></tr>\n</table_striped>',
            ENG: '@@ICO_18@@ <b>Operation Created</b> <pill_url url="https://docs.example.com/en" style="primary" icon="12">Guide ↗</pill_url>\n@@ICO_73@@ <b>accepted for processing</b>\n\n<table_striped>\n<tr><td>Amount</td><td_right><b>{amount} {token}</b></td_right></tr>\n<tr><td>Wallet</td><td_right><b>{wallet_name}</b></td_right></tr>\n</table_striped>',
          },
          keyboard: [],
          media: { type: 'none', url: '', showCaptionAboveMedia: false, hasSpoiler: false },
          linkPreview: { mode: 'disabled', url: '', showAboveText: false },
          delivery: {
            effectId: '',
            disableNotification: false,
            protectContent: false,
            streamDraft: false,
            toastOnEdit: false,
            deliveryMode: 'send',
            ttlSeconds: 0,
            dedupWindowSeconds: 30,
            priority: 'high',
          },
        },
        {
          state: 'success',
          label: 'Успешно',
          labelEn: 'Success',
          color: 'emerald',
          iconSlot: 18,
          enabled: true,
          texts: {
            RU: '@@ICO_18@@ <b>Операция выполнена</b>\n@@ICO_73@@ <b>подтверждено в сети</b>\n\n<table_striped>\n<tr><td>Сумма</td><td_right><b>{amount} {token}</b></td_right></tr>\n<tr><td>Кошелёк</td><td_right><b>{wallet_name}</b></td_right></tr>\n</table_striped>',
            ENG: '@@ICO_18@@ <b>Operation Completed</b>\n@@ICO_73@@ <b>confirmed on network</b>\n\n<table_striped>\n<tr><td>Amount</td><td_right><b>{amount} {token}</b></td_right></tr>\n<tr><td>Wallet</td><td_right><b>{wallet_name}</b></td_right></tr>\n</table_striped>',
          },
          keyboard: [],
          media: { type: 'none', url: '', showCaptionAboveMedia: false, hasSpoiler: false },
          linkPreview: { mode: 'disabled', url: '', showAboveText: false },
          delivery: {
            effectId: '5046509860389126442',
            disableNotification: false,
            protectContent: false,
            streamDraft: false,
            toastOnEdit: true,
            deliveryMode: 'edit',
            ttlSeconds: 0,
            dedupWindowSeconds: 30,
            priority: 'high',
          },
        },
      ],
    }
  }

  function getTemplateClone(id: string): NotificationTemplate | null {
    const found = templates.value.find((t) => t.id === id)
    return found ? clonePlain(found) : null
  }

  /**
   * Загружает реальное состояние с бэкенда через notificationsApi.bootstrap().
   * Если API возвращает null (демо-режим), локальные данные не перезаписываются.
   */
  async function hydrateFromApi(): Promise<void> {
    isLoading.value = true
    lastError.value = null
    try {
      const payload = await notificationsApi.bootstrap()
      if (!payload) return
      microservices.value = clonePlain(payload.microservices)
      categories.value = clonePlain(payload.categories)
      consistencyGroups.value = clonePlain(payload.consistencyGroups)
      setTemplates(clonePlain(payload.templates))
    } catch (err) {
      const msg = extractErrorMessage(err)
      lastError.value = msg
      showToast('❌ Не удалось загрузить данные: ' + msg)
    } finally {
      isLoading.value = false
    }
  }

  /**
   * Сохраняет шаблон в 1 клик с записью предыдущей ревизии в history[].
   * При сбое API пробрасывает ошибку наверх, чтобы модалка не закрылась и правки не потерялись.
   */
  async function saveTemplate(draft: NotificationTemplate): Promise<NotificationTemplate> {
    isSaving.value = true
    lastError.value = null
    try {
      const now = formatNow()
      const copy = clonePlain(draft)
      if (!copy.name.trim()) copy.name = 'Новое уведомление'
      copy.eventKey = copy.eventKey.trim()
      const matchedCat = categoryMap.value.get(copy.categoryId)
      if (matchedCat) copy.serviceId = matchedCat.serviceId
      copy.customVars = extractTemplateVariables(copy, loopVars.value)

      await notificationsApi.saveTemplate(copy)

      const list = templates.value.slice()
      let idx = copy.id ? list.findIndex((t) => t.id === copy.id) : -1
      if (idx === -1) {
        idx = list.findIndex((t) => t.eventKey === copy.eventKey)
      }

      if (idx !== -1) {
        const prev = list[idx]!
        copy.id = prev.id
        copy.version = prev.version + 1
        copy.updatedAt = now
        copy.history = [
          {
            version: prev.version,
            updatedAt: prev.updatedAt,
            author: prev.author,
            note: 'Ревизия (' + prev.states.length + ' state)',
            statesSnapshot: clonePlain(prev.states),
          },
          ...prev.history.filter((h) => h.version !== prev.version),
        ].slice(0, 15)
        list[idx] = copy
        setTemplates(list)
      } else {
        copy.id = copy.id || ('tpl_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6))
        copy.version = 1
        copy.updatedAt = now
        copy.history = []
        setTemplates([copy, ...list])
      }

      showToast('✓ Сохранено: ' + copy.eventKey + ' (v' + copy.version + ')')
      return copy
    } catch (err) {
      const msg = extractErrorMessage(err)
      lastError.value = msg
      showToast('❌ Ошибка сохранения: ' + msg)
      throw err
    } finally {
      isSaving.value = false
    }
  }

  /** Умное дублирование уведомления в другой микросервис/раздел с фильтром фаз state и статусом draft. */
  function duplicateTemplateSmart(params: {
    sourceId: string
    targetServiceId: string
    targetCategoryId: string
    newName: string
    newEventKey: string
    stateKeys: string[]
    navigateToTarget: boolean
  }): NotificationTemplate | null {
    const orig = templates.value.find((t) => t.id === params.sourceId)
    if (!orig) return null

    const copy = clonePlain(orig)
    copy.id = 'tpl_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)
    copy.serviceId = params.targetServiceId
    copy.categoryId = params.targetCategoryId
    copy.name = params.newName.trim() || (orig.name + ' (копия)')
    copy.eventKey = params.newEventKey.trim() || (orig.eventKey + '_copy')
    copy.status = 'draft'
    copy.version = 1
    copy.updatedAt = formatNow()
    copy.history = []

    const chosenStates = copy.states.filter((s) => params.stateKeys.includes(s.state))
    if (chosenStates.length > 0) copy.states = chosenStates

    setTemplates([copy, ...templates.value])

    if (params.navigateToTarget) {
      sidebarMode.value = 'sections'
      activeServiceId.value = copy.serviceId
      activeCategoryId.value = copy.categoryId
      statusFilter.value = 'draft'
      highlightedTemplateId.value = copy.id
      setTimeout(() => {
        if (highlightedTemplateId.value === copy.id) highlightedTemplateId.value = null
      }, 3200)
    }

    showToast('❐ Дубликат «' + copy.eventKey + '» создан (' + copy.states.length + ' state)')
    return copy
  }

  function resetDemoData(): void {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(STORAGE_KEY)
    }
    templates.value = clonePlain(INITIAL_TEMPLATES)
    rebuildIndex()
    microservices.value = clonePlain(INITIAL_MICROSERVICES)
    categories.value = clonePlain(INITIAL_CATEGORIES)
    consistencyGroups.value = clonePlain(INITIAL_CONSISTENCY_GROUPS)
    sandboxVars.value = clonePlain(DEFAULT_SANDBOX_VARS)
    loopVars.value = clonePlain(INITIAL_LOOP_VARS)
    activeServiceId.value = 'core'
    activeCategoryId.value = 'all'
    statusFilter.value = 'active'
    showToast('↺ Локальные правки сброшены к базовому каталогу V2.6')
  }

  return {
    microservices,
    categories,
    templates,
    consistencyGroups,
    sandboxVars,
    loopVars,
    sidebarMode,
    activeServiceId,
    activeCategoryId,
    activeGroupId,
    statusFilter,
    searchQuery,
    debouncedSearch,
    highlightedTemplateId,
    isLoading,
    isSaving,
    lastError,
    toastMessage,
    serviceMap,
    categoryMap,
    activeService,
    visibleCategories,
    activeCategory,
    activeGroup,
    serviceCounts,
    categoryCounts,
    statusCounts,
    filteredTemplates,
    groupCounts,
    showToast,
    copyToClipboard,
    getTemplateIndex,
    getGroupsForTemplate,
    toggleTemplateInGroup,
    setGroupBenchmark,
    saveConsistencyGroup,
    deleteConsistencyGroup,
    setActiveService,
    setActiveCategory,
    addMicroservice,
    saveCategory,
    deleteCategory,
    createDraftTemplate,
    getTemplateClone,
    hydrateFromApi,
    saveTemplate,
    duplicateTemplateSmart,
    resetDemoData,
  }
}
