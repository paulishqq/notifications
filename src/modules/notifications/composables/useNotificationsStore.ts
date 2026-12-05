/**
 * @module notifications/composables/useNotificationsStore
 * Синглтон-стор модуля (без привязки к Pinia — легко переносится в любую хост-админку).
 *
 * Ключевые оптимизации:
 * - Реестры 3 веток хранятся в shallowRef (иммутабельная замена массива) + Map-индекс поиска O(1).
 * - Подписи шаблонов для диффа веток кэшируются в WeakMap (неизменённые объекты не сериализуются повторно).
 * - Пока не подключён реальный бэкенд, состояние сохраняется в localStorage с дебаунсом 300 мс.
 */

import { computed, ref, shallowRef, toRaw, watch, type ShallowRef } from 'vue'
import { notificationsApi } from '../api/notificationsApi'
import {
  DEFAULT_SANDBOX_VARS,
  ENVIRONMENTS,
  INITIAL_CATEGORIES,
  INITIAL_CONSISTENCY_GROUPS,
  INITIAL_LOOP_VARS,
  INITIAL_MICROSERVICES,
  INITIAL_PROD_TEMPLATES,
  PRODUCT_LOCALES,
  buildInitialDevTemplates,
} from '../constants'
import type {
  CategoryIconKey,
  CategoryItem,
  ConsistencyGroup,
  EnvironmentKey,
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

export interface BranchEnvSlot {
  exists: boolean
  tpl?: NotificationTemplate
  differsFromProd: boolean
  isNewComparedToProd: boolean
}

export interface BranchEventSummary {
  eventKey: string
  envs: Record<EnvironmentKey, BranchEnvSlot>
  pendingBranches: EnvironmentKey[]
  hasAnyBranchDiff: boolean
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

/**
 * WeakMap-кэш сигнатур шаблонов для сравнения 3 веток.
 * Работает безопасно благодаря иммутабельной замене объектов в shallowRef-массивах envTemplates.
 */
const envDiffSigCache = new WeakMap<NotificationTemplate, string>()

export function serializeForEnvDiff(tpl: NotificationTemplate): string {
  const raw = toRaw(tpl)
  const cached = envDiffSigCache.get(raw)
  if (cached !== undefined) return cached
  const sig = JSON.stringify({
    serviceId: raw.serviceId,
    categoryId: raw.categoryId,
    name: raw.name,
    status: raw.status,
    fallbackLocale: raw.fallbackLocale,
    states: raw.states,
  })
  envDiffSigCache.set(raw, sig)
  return sig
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
const STORAGE_KEY = 'ns_notifications_admin_v26'

interface PersistedStoreState {
  envTemplates: Record<EnvironmentKey, NotificationTemplate[]>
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
    if (
      !Array.isArray(parsed.envTemplates?.dev) ||
      !Array.isArray(parsed.envTemplates?.prod) ||
      !Array.isArray(parsed.categories) ||
      parsed.categories.length === 0
    ) {
      return null
    }
    const validMs = Array.isArray(parsed.microservices) && parsed.microservices.length > 0
      ? parsed.microservices
      : clonePlain(INITIAL_MICROSERVICES)
    return {
      envTemplates: {
        dev: parsed.envTemplates.dev,
        demo: Array.isArray(parsed.envTemplates.demo) ? parsed.envTemplates.demo : clonePlain(INITIAL_PROD_TEMPLATES),
        prod: parsed.envTemplates.prod,
      },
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

const envTemplates: Record<EnvironmentKey, ShallowRef<NotificationTemplate[]>> = {
  dev: shallowRef<NotificationTemplate[]>(restored?.envTemplates.dev ?? buildInitialDevTemplates()),
  demo: shallowRef<NotificationTemplate[]>(restored?.envTemplates.demo ?? clonePlain(INITIAL_PROD_TEMPLATES)),
  prod: shallowRef<NotificationTemplate[]>(restored?.envTemplates.prod ?? clonePlain(INITIAL_PROD_TEMPLATES)),
}

const envIndexMaps: Record<EnvironmentKey, Map<string, TemplateIndexEntry>> = {
  dev: new Map(),
  demo: new Map(),
  prod: new Map(),
}

function rebuildEnvIndex(env: EnvironmentKey): void {
  const map = envIndexMaps[env]
  map.clear()
  for (const tpl of envTemplates[env].value) {
    map.set(tpl.id, buildIndexEntry(tpl))
  }
}

for (const envMeta of ENVIRONMENTS) {
  rebuildEnvIndex(envMeta.key)
}

const activeEnv = ref<EnvironmentKey>('dev')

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
        envTemplates: {
          dev: toRaw(envTemplates.dev.value),
          demo: toRaw(envTemplates.demo.value),
          prod: toRaw(envTemplates.prod.value),
        },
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
const onlyChangedBranches = ref<boolean>(false)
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

  const templates = computed<NotificationTemplate[]>(() => envTemplates[activeEnv.value].value)

  function setEnvTemplates(env: EnvironmentKey, nextList: NotificationTemplate[]): void {
    envTemplates[env].value = nextList
    rebuildEnvIndex(env)
    schedulePersist()
  }

  function getTemplateInEnv(env: EnvironmentKey, eventKey: string): NotificationTemplate | undefined {
    return envTemplates[env].value.find((t) => t.eventKey === eventKey)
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

  // Матрица всех eventKey по 3 веткам (DEV, DEMO, PROD)
  const branchSummaryByEventKey = computed(() => {
    const maps: Record<EnvironmentKey, Map<string, NotificationTemplate>> = {
      dev: new Map(),
      demo: new Map(),
      prod: new Map(),
    }
    const allKeys = new Set<string>()
    for (const envMeta of ENVIRONMENTS) {
      for (const tpl of envTemplates[envMeta.key].value) {
        maps[envMeta.key].set(tpl.eventKey, tpl)
        allKeys.add(tpl.eventKey)
      }
    }

    const res = new Map<string, BranchEventSummary>()
    for (const key of allKeys) {
      const prodTpl = maps.prod.get(key)
      const prodSig = prodTpl ? serializeForEnvDiff(prodTpl) : null
      const sigSet = new Set<string>()
      const pendingBranches: EnvironmentKey[] = []

      const envs = {} as Record<EnvironmentKey, BranchEnvSlot>
      for (const envMeta of ENVIRONMENTS) {
        const eKey = envMeta.key
        const tpl = maps[eKey].get(key)
        const sig = tpl ? serializeForEnvDiff(tpl) : null
        sigSet.add(sig ?? '__MISSING__')
        const isNewComparedToProd = Boolean(tpl && !prodTpl)
        const differsFromProd = eKey !== 'prod' && Boolean(tpl && sig !== prodSig)
        if (differsFromProd) pendingBranches.push(eKey)
        envs[eKey] = {
          exists: Boolean(tpl),
          tpl,
          differsFromProd,
          isNewComparedToProd,
        }
      }

      res.set(key, {
        eventKey: key,
        envs,
        pendingBranches,
        hasAnyBranchDiff: sigSet.size > 1,
      })
    }
    return res
  })

  // Сколько шаблонов в выбранном микросервисе/разделе отличаются от PROD в каждой ветке
  const pendingCountsByEnv = computed<Record<EnvironmentKey, number>>(() => {
    const svc = activeService.value.id
    const cat = activeCategoryId.value
    const summaryMap = branchSummaryByEventKey.value
    const counts: Record<EnvironmentKey, number> = { dev: 0, demo: 0, prod: 0 }

    for (const envMeta of ENVIRONMENTS) {
      const eKey = envMeta.key
      for (const tpl of envTemplates[eKey].value) {
        if (tpl.serviceId !== svc) continue
        if (cat !== 'all' && tpl.categoryId !== cat) continue
        const summary = summaryMap.get(tpl.eventKey)
        if (!summary) continue
        if (eKey !== 'prod' && summary.envs[eKey].differsFromProd) {
          counts[eKey]++
        }
      }
    }
    return counts
  })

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

  function hasTemplateBranchChanges(tpl: NotificationTemplate): boolean {
    const summary = branchSummaryByEventKey.value.get(tpl.eventKey)
    return Boolean(summary?.hasAnyBranchDiff)
  }

  const statusCounts = computed<Record<TemplateStatus, number>>(() => {
    const res: Record<TemplateStatus, number> = {
      active: 0,
      draft: 0,
      disabled: 0,
      deleted: 0,
    }
    const onlyChanged = onlyChangedBranches.value
    for (const t of scopedTemplates.value) {
      if (onlyChanged && !hasTemplateBranchChanges(t)) continue
      res[t.status]++
    }
    return res
  })

  const changedCountInScope = computed(() => {
    const st = statusFilter.value
    let count = 0
    for (const t of scopedTemplates.value) {
      if (t.status !== st) continue
      if (hasTemplateBranchChanges(t)) count++
    }
    return count
  })

  const filteredTemplates = computed<NotificationTemplate[]>(() => {
    const st = statusFilter.value
    const q = debouncedSearch.value
    const env = activeEnv.value
    const onlyChanged = onlyChangedBranches.value
    const map = envIndexMaps[env]
    return scopedTemplates.value.filter((t) => {
      if (t.status !== st) return false
      if (onlyChanged && !hasTemplateBranchChanges(t)) return false
      if (!q) return true
      const idx = map.get(t.id)
      return idx ? idx.searchBlob.includes(q) : t.eventKey.toLowerCase().includes(q)
    })
  })

  function getTemplateIndex(id: string): TemplateIndexEntry {
    return (
      envIndexMaps[activeEnv.value].get(id) ?? {
        searchBlob: '',
        hasRu: false,
        hasEng: false,
        extraLocalesCount: 0,
        extraLocalesTooltip: '',
      }
    )
  }

  const groupCountsInActiveEnv = computed(() => {
    void templates.value
    const activeMap = envIndexMaps[activeEnv.value]
    const res = new Map<string, number>()
    for (const grp of consistencyGroups.value) {
      let cnt = 0
      for (const id of grp.templateIds) {
        if (activeMap.has(id)) cnt++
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

  function setGroupBenchmark(groupId: string, tplId: string): void {
    const grp = consistencyGroups.value.find((g) => g.id === groupId)
    if (!grp) return
    grp.benchmarkTemplateId = tplId
    void notificationsApi.saveConsistencyGroup(clonePlain(grp)).catch((err) => {
      showToast('❌ Ошибка сохранения эталона: ' + extractErrorMessage(err))
    })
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
          for (const envMeta of ENVIRONMENTS) {
            const updated = envTemplates[envMeta.key].value.map((t) =>
              t.categoryId === found.id ? { ...t, serviceId: payload.serviceId } : t,
            )
            setEnvTemplates(envMeta.key, updated)
          }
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

    for (const envMeta of ENVIRONMENTS) {
      const updated = envTemplates[envMeta.key].value.map((t) =>
        t.categoryId === categoryId ? { ...t, categoryId: fallbackId } : t,
      )
      setEnvTemplates(envMeta.key, updated)
    }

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

  function getTemplateCloneByEventKey(env: EnvironmentKey, eventKey: string): NotificationTemplate | null {
    const found = envTemplates[env].value.find((t) => t.eventKey === eventKey)
    return found ? clonePlain(found) : null
  }

  /**
   * Загружает реальное состояние с бэкенда через notificationsApi.bootstrap().
   * Если API возвращает null (демо-режим), локальные данные не перезаписываются.
   */
  async function hydrateFromApi(env: EnvironmentKey = activeEnv.value): Promise<void> {
    isLoading.value = true
    lastError.value = null
    try {
      const payload = await notificationsApi.bootstrap(env)
      if (!payload) return
      microservices.value = clonePlain(payload.microservices)
      categories.value = clonePlain(payload.categories)
      consistencyGroups.value = clonePlain(payload.consistencyGroups)
      for (const envMeta of ENVIRONMENTS) {
        setEnvTemplates(envMeta.key, clonePlain(payload.envTemplates[envMeta.key] ?? []))
      }
    } catch (err) {
      const msg = extractErrorMessage(err)
      lastError.value = msg
      showToast('❌ Не удалось загрузить данные: ' + msg)
    } finally {
      isLoading.value = false
    }
  }

  /**
   * Атомарное сохранение черновика сразу в 1–3 выбранные ветки (DEV / DEMO / PROD).
   * Сначала подтверждает запись в API; при сбое пробрасывает ошибку наверх, чтобы модалка не закрылась.
   */
  async function saveTemplateToEnvs(
    draft: NotificationTemplate,
    targetEnvs: EnvironmentKey[],
  ): Promise<NotificationTemplate> {
    const uniqueEnvs = Array.from(new Set(targetEnvs))
    if (uniqueEnvs.length === 0) {
      showToast('⚠️ Выберите хотя бы одну ветку для сохранения')
      throw new Error('Не выбрана ни одна ветка')
    }

    isSaving.value = true
    lastError.value = null
    try {
      const now = formatNow()
      const baseCopy = clonePlain(draft)
      if (!baseCopy.name.trim()) baseCopy.name = 'Новое уведомление'
      baseCopy.eventKey = baseCopy.eventKey.trim()
      baseCopy.customVars = extractTemplateVariables(baseCopy, loopVars.value)

      await notificationsApi.saveTemplateMulti({
        targetEnvs: uniqueEnvs,
        template: baseCopy,
      })

      const fallbackNewId = baseCopy.id || ('tpl_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6))
      let resultForActive: NotificationTemplate | null = null
      let firstSaved: NotificationTemplate | null = null

      for (const env of uniqueEnvs) {
        const list = envTemplates[env].value.slice()
        let idx = list.findIndex((t) => t.eventKey === baseCopy.eventKey)
        if (idx === -1 && env === activeEnv.value && baseCopy.id) {
          idx = list.findIndex((t) => t.id === baseCopy.id)
        }

        const envCopy = clonePlain(baseCopy)
        if (idx !== -1) {
          const prev = list[idx]!
          envCopy.id = prev.id
          envCopy.version = prev.version + 1
          envCopy.updatedAt = now
          envCopy.history = [
            {
              version: prev.version,
              updatedAt: prev.updatedAt,
              author: prev.author,
              note: 'Ревизия (' + prev.states.length + ' state)',
              statesSnapshot: clonePlain(prev.states),
            },
            ...prev.history.filter((h) => h.version !== prev.version),
          ].slice(0, 15)
          list[idx] = envCopy
          setEnvTemplates(env, list)
          if (!firstSaved) firstSaved = envCopy
          if (env === activeEnv.value) resultForActive = envCopy
        } else {
          const idBusy = list.some((t) => t.id === fallbackNewId)
          envCopy.id = idBusy ? ('tpl_' + Date.now() + '_' + env) : fallbackNewId
          envCopy.version = 1
          envCopy.updatedAt = now
          envCopy.history = []
          setEnvTemplates(env, [envCopy, ...list])
          if (!firstSaved) firstSaved = envCopy
          if (env === activeEnv.value) resultForActive = envCopy
        }
      }

      const labels = uniqueEnvs.map((e) => e.toUpperCase()).join(', ')
      showToast('✓ Сохранено в ветки [' + labels + ']: ' + baseCopy.eventKey)
      return resultForActive ?? firstSaved ?? baseCopy
    } catch (err) {
      const msg = extractErrorMessage(err)
      lastError.value = msg
      showToast('❌ Ошибка сохранения: ' + msg)
      throw err
    } finally {
      isSaving.value = false
    }
  }

  async function saveTemplate(draft: NotificationTemplate): Promise<NotificationTemplate> {
    return saveTemplateToEnvs(draft, [activeEnv.value])
  }

  async function copyEventAcrossEnvs(
    sourceEnv: EnvironmentKey,
    eventKey: string,
    targetEnvs: EnvironmentKey[],
  ): Promise<void> {
    const src = getTemplateCloneByEventKey(sourceEnv, eventKey)
    if (!src) return
    await saveTemplateToEnvs(src, targetEnvs)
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
    const env = activeEnv.value
    const orig = envTemplates[env].value.find((t) => t.id === params.sourceId)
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

    setEnvTemplates(env, [copy, ...envTemplates[env].value])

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
    envTemplates.dev.value = buildInitialDevTemplates()
    envTemplates.demo.value = clonePlain(INITIAL_PROD_TEMPLATES)
    envTemplates.prod.value = clonePlain(INITIAL_PROD_TEMPLATES)
    for (const envMeta of ENVIRONMENTS) rebuildEnvIndex(envMeta.key)
    microservices.value = clonePlain(INITIAL_MICROSERVICES)
    categories.value = clonePlain(INITIAL_CATEGORIES)
    consistencyGroups.value = clonePlain(INITIAL_CONSISTENCY_GROUPS)
    sandboxVars.value = clonePlain(DEFAULT_SANDBOX_VARS)
    loopVars.value = clonePlain(INITIAL_LOOP_VARS)
    activeEnv.value = 'dev'
    activeServiceId.value = 'core'
    activeCategoryId.value = 'all'
    statusFilter.value = 'active'
    onlyChangedBranches.value = false
    showToast('↺ Локальные правки сброшены к базовому каталогу V2.6')
  }

  return {
    activeEnv,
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
    onlyChangedBranches,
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
    branchSummaryByEventKey,
    pendingCountsByEnv,
    changedCountInScope,
    serviceCounts,
    categoryCounts,
    statusCounts,
    filteredTemplates,
    groupCountsInActiveEnv,
    showToast,
    copyToClipboard,
    getTemplateInEnv,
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
    getTemplateCloneByEventKey,
    hydrateFromApi,
    saveTemplate,
    saveTemplateToEnvs,
    copyEventAcrossEnvs,
    duplicateTemplateSmart,
    resetDemoData,
  }
}
