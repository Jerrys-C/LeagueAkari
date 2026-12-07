<template>
  <div class="flex h-142 w-full flex-col">
    <!-- toolbar -->
    <div class="mb-2 flex flex-wrap items-center gap-2">
      <NRadioGroup v-model:value="scope" size="small">
        <NRadioButton v-for="s of MATCH_REVIEW_SCOPES" :key="s" :value="s">
          {{ t(`matchCard.reviewTab.scope.${s}`) }}
        </NRadioButton>
      </NRadioGroup>

      <NSelect
        class="min-w-48 flex-1"
        size="small"
        multiple
        :max-tag-count="2"
        :options="targetOptions"
        :value="selectedKeys"
        :placeholder="t('matchCard.reviewTab.selectModels')"
        :disabled="!isConfigured"
        @update:value="updateSelectedKeys"
      />

      <NButton
        size="small"
        type="primary"
        :loading="anyLoading"
        :disabled="!isConfigured || loadingDetails || pendingTargets.length === 0"
        @click="generateSelected"
      >
        {{
          selectedTargets.length > 1
            ? t('matchCard.reviewTab.generateMany', { count: pendingTargets.length })
            : t('matchCard.reviewTab.generate')
        }}
      </NButton>
    </div>

    <!-- content -->
    <div v-if="!isConfigured" :class="placeholderClass">
      {{ t('matchCard.reviewTab.notConfigured') }}
    </div>

    <div v-else-if="unsupportedMessage" :class="placeholderClass">
      {{ unsupportedMessage }}
    </div>

    <div v-else-if="visibleEntries.length === 0" :class="placeholderClass">
      <div class="flex max-w-120 flex-col items-center gap-1 text-center">
        <span>{{ t('matchCard.reviewTab.empty') }}</span>
        <span v-if="!details && !loadingDetails" class="text-la-fg/40">
          {{ t('matchCard.reviewTab.noTimeline') }}
        </span>
      </div>
    </div>

    <template v-else>
      <NTabs
        v-if="visibleEntries.length > 1 || doneResponses.length > 1"
        v-model:value="activeKey"
        class="mb-1"
        size="small"
        type="line"
      >
        <NTab v-if="doneResponses.length > 1" :name="COMPARISON_KEY">
          {{ t('matchCard.reviewTab.comparison.tab') }}
        </NTab>
        <NTab v-for="entry of visibleEntries" :key="entry.key" :name="entry.key">
          <div class="flex items-center gap-1">
            <span>{{ entry.label }}</span>
            <NSpin v-if="entry.state.status === 'loading'" :size="12" />
            <span v-else-if="entry.state.status === 'error'" class="text-red-500">!</span>
          </div>
        </NTab>
      </NTabs>

      <NScrollbar class="min-h-0 flex-1">
        <div class="pr-2">
          <MatchCardReviewComparison
            v-if="activeKey === COMPARISON_KEY && doneResponses.length > 1"
            :responses="doneResponses"
          />

          <template v-else-if="activeEntry">
            <div v-if="activeEntry.state.status === 'loading'" :class="placeholderClass">
              <div class="flex flex-col items-center gap-1">
                <div class="flex items-center gap-2">
                  <NSpin :size="16" />
                  <span>{{
                    t('matchCard.reviewTab.generating', { model: activeEntry.label })
                  }}</span>
                </div>
                <span class="text-la-fg/50 text-xs [font-variant-numeric:tabular-nums]">
                  {{ describeProgress(activeEntry.state) }}
                </span>
              </div>
            </div>

            <div v-else-if="activeEntry.state.status === 'error'" :class="placeholderClass">
              <div class="flex max-w-120 flex-col items-center gap-2">
                <span class="text-red-500">{{ activeEntry.state.message }}</span>
                <NButton size="small" @click="runTarget(activeEntry.target, true)">
                  {{ t('matchCard.reviewTab.retry') }}
                </NButton>
              </div>
            </div>

            <template v-else>
              <MatchCardReviewResult :response="activeEntry.state.response" />
              <div class="flex items-center justify-center gap-2 py-2">
                <span class="text-la-fg/40 text-xs">{{ t('matchCard.reviewTab.disclaimer') }}</span>
                <NButton size="tiny" secondary @click="runTarget(activeEntry.target, true)">
                  {{ t('matchCard.reviewTab.regenerate') }}
                </NButton>
              </div>
            </template>
          </template>
        </div>
      </NScrollbar>
    </template>
  </div>
</template>

<script setup lang="ts">
import { useAkariResourceProvider } from '@renderer-shared/providers/akari-resource'
import type { MatchReviewRenderer } from '@renderer-shared/shards/match-review'
import { useMatchReviewStore } from '@renderer-shared/shards/match-review/store'
import {
  MATCH_REVIEW_ERROR_CODES,
  MATCH_REVIEW_SCOPES,
  type MatchReviewResponse,
  type MatchReviewScope,
  type MatchReviewTarget,
  buildMatchReviewInput,
  filterValidMatchReviewTargets,
  toMatchReviewTargetKey
} from '@shared/shards/match-review'
import { useTranslation } from 'i18next-vue'
import {
  NButton,
  NRadioButton,
  NRadioGroup,
  NScrollbar,
  NSelect,
  NSpin,
  NTab,
  NTabs
} from 'naive-ui'
import { useIntervalFn } from '@vueuse/core'
import { computed, reactive, ref, watch } from 'vue'

import { useMatchCard } from '../../context'
import MatchCardReviewComparison from './MatchCardReviewComparison.vue'
import MatchCardReviewResult from './MatchCardReviewResult.vue'

type TargetState =
  | {
      status: 'loading'
      requestId: string
      startedAt: number
      reasoningChars: number
      contentChars: number
    }
  | { status: 'done'; response: MatchReviewResponse }
  | { status: 'error'; message: string }

const COMPARISON_KEY = '__comparison__'

const { matchReview } = defineProps<{
  matchReview: MatchReviewRenderer
}>()

const { t } = useTranslation()
const resources = useAkariResourceProvider()
const store = useMatchReviewStore()

const { basicInfo, summary, details, participant, puuid, loadingDetails, loadDetails } =
  useMatchCard()

const placeholderClass = 'text-la-fg/60 flex h-120 w-full items-center justify-center text-sm'

const scope = ref<MatchReviewScope>('self')
const states = reactive<Record<string, TargetState>>({})
const activeKey = ref<string>()
const unsupportedMessage = ref<string | null>(null)

const configuredProviders = computed(() => {
  return store.settings.providers.filter((p) => p.baseUrl && p.models.length)
})

const isConfigured = computed(() => configuredProviders.value.length > 0)

const providerName = (providerId: string) => {
  const provider = store.settings.providers.find((p) => p.id === providerId)

  return provider?.name || provider?.baseUrl || providerId
}

const targetLabel = (target: MatchReviewTarget) => {
  return `${providerName(target.providerId)} / ${target.model}`
}

const targetOptions = computed(() => {
  return configuredProviders.value.map((provider) => ({
    type: 'group' as const,
    key: provider.id,
    label: provider.name || provider.baseUrl,
    children: provider.models.map((model) => ({
      label: model,
      value: toMatchReviewTargetKey({ providerId: provider.id, model })
    }))
  }))
})

const selectedTargets = computed(() => {
  return filterValidMatchReviewTargets(store.settings.selectedTargets, configuredProviders.value)
})

const selectedKeys = computed(() => selectedTargets.value.map(toMatchReviewTargetKey))

const updateSelectedKeys = (keys: string[]) => {
  const targets = configuredProviders.value.flatMap((provider) =>
    provider.models.map((model) => ({ providerId: provider.id, model }))
  )
  const byKey = new Map(targets.map((target) => [toMatchReviewTargetKey(target), target]))

  matchReview.setSelectedTargets(keys.flatMap((key) => byKey.get(key) ?? []))
}

const stateKey = (target: MatchReviewTarget, s = scope.value) => {
  return `${s}|${toMatchReviewTargetKey(target)}`
}

// 当前范围下所有有状态的目标：已选中的在前，其余（例如取消选中但已有结果的）在后
const visibleEntries = computed(() => {
  const seen = new Set<string>()
  const candidates: MatchReviewTarget[] = [...selectedTargets.value]

  for (const key of Object.keys(states)) {
    const scopeEnd = key.indexOf('|')
    const targetKey = key.slice(scopeEnd + 1)
    const providerEnd = targetKey.indexOf('::')

    if (key.slice(0, scopeEnd) === scope.value) {
      candidates.push({
        providerId: targetKey.slice(0, providerEnd),
        model: targetKey.slice(providerEnd + 2)
      })
    }
  }

  return candidates.flatMap((target) => {
    const key = toMatchReviewTargetKey(target)
    const state = states[stateKey(target)]

    if (seen.has(key) || !state) {
      return []
    }

    seen.add(key)
    return [{ key, target, label: targetLabel(target), state }]
  })
})

const doneResponses = computed(() => {
  return visibleEntries.value.flatMap((entry) => {
    return entry.state.status === 'done' ? [entry.state.response] : []
  })
})

const activeEntry = computed(() => {
  return visibleEntries.value.find((entry) => entry.key === activeKey.value) ?? null
})

const anyLoading = computed(() => {
  return visibleEntries.value.some((entry) => entry.state.status === 'loading')
})

// 还没有结果或者上次失败的已选目标
const pendingTargets = computed(() => {
  return selectedTargets.value.filter((target) => {
    const state = states[stateKey(target)]

    return !state || state.status === 'error'
  })
})

// 每秒刷新一次已用时间
const now = ref(Date.now())

useIntervalFn(() => {
  now.value = Date.now()
}, 1000)

const describeProgress = (state: Extract<TargetState, { status: 'loading' }>) => {
  const elapsed = Math.max(0, Math.round((now.value - state.startedAt) / 1000))

  if (state.contentChars > 0) {
    return t('matchCard.reviewTab.progress.writing', { elapsed, count: state.contentChars })
  }

  if (state.reasoningChars > 0) {
    return t('matchCard.reviewTab.progress.reasoning', { elapsed, count: state.reasoningChars })
  }

  return t('matchCard.reviewTab.progress.waiting', { elapsed })
}

// 主进程按 requestId 推送生成进度
matchReview.onReviewProgress((progress) => {
  for (const state of Object.values(states)) {
    if (state.status === 'loading' && state.requestId === progress.requestId) {
      state.reasoningChars = progress.reasoningChars
      state.contentChars = progress.contentChars
    }
  }
})

const describeError = (error: any) => {
  switch (error?.code) {
    case MATCH_REVIEW_ERROR_CODES.notConfigured:
      return t('matchCard.reviewTab.notConfigured')
    case MATCH_REVIEW_ERROR_CODES.timeout:
      return t('matchCard.reviewTab.errors.timeout', { reason: error.message })
    case MATCH_REVIEW_ERROR_CODES.outputTruncated:
      return t('matchCard.reviewTab.errors.outputTruncated')
    case MATCH_REVIEW_ERROR_CODES.invalidResponse:
      return t('matchCard.reviewTab.errors.invalidResponse')
    case MATCH_REVIEW_ERROR_CODES.requestFailed:
      return t('matchCard.reviewTab.errors.requestFailed', { reason: error.message })
    default:
      return t('matchCard.reviewTab.errors.unknown', { reason: error?.message ?? String(error) })
  }
}

const baseQuery = () => {
  if (!participant.value || !puuid.value) {
    return null
  }

  return {
    gameId: basicInfo.value.gameId,
    focusPuuid: puuid.value,
    scope: scope.value,
    locale: resources.runtime.locale
  }
}

const buildInput = (reviewScope: MatchReviewScope, focusPuuid: string) => {
  return buildMatchReviewInput({
    scope: reviewScope,
    focusPuuid,
    summary: summary.value,
    details: details.value,
    resolveChampionName: (id) => resources.champions.name(id),
    resolveItemName: (id) => resources.items.display(id)?.name ?? String(id),
    resolveSpellName: (id) => resources.summonerSpells.name(id),
    resolvePerkName: (id) => resources.perks.name(id),
    resolveQueueName: (id) => resources.queues.name(id),
    resolveMapName: (id) => resources.maps.name(id)
  })
}

const runTarget = async (target: MatchReviewTarget, regenerate: boolean) => {
  const query = baseQuery()

  if (!query) {
    return
  }

  const input = buildInput(query.scope, query.focusPuuid)

  if (!input) {
    unsupportedMessage.value = t('matchCard.reviewTab.unsupported')
    return
  }

  const key = stateKey(target, query.scope)

  if (states[key]?.status === 'loading') {
    return
  }

  const requestId = crypto.randomUUID()

  states[key] = {
    status: 'loading',
    requestId,
    startedAt: Date.now(),
    reasoningChars: 0,
    contentChars: 0
  }

  if (!activeKey.value || !activeEntry.value) {
    activeKey.value = toMatchReviewTargetKey(target)
  }

  try {
    const response = await matchReview.review({
      ...query,
      target,
      input,
      regenerate,
      requestId
    })
    states[key] = { status: 'done', response }
  } catch (error) {
    states[key] = { status: 'error', message: describeError(error) }
  }
}

// 所有选中的模型并行生成，互不影响
const generateSelected = () => {
  const targets = pendingTargets.value

  if (targets.length > 0) {
    activeKey.value = toMatchReviewTargetKey(targets[0])
  }

  for (const target of targets) {
    runTarget(target, false)
  }
}

// 时间线能让复盘更准确（对线差、团战、死亡位置），进入页面时顺带加载
watch(
  [details, loadingDetails, () => basicInfo.value.gameId],
  ([d, l, g]) => {
    if (!d && !l) {
      loadDetails(g)
    }
  },
  { immediate: true }
)

// 切换范围或模型时，读取主进程中已缓存的结果
watch(
  [scope, selectedKeys],
  async () => {
    const query = baseQuery()

    if (!query) {
      return
    }

    await Promise.all(
      selectedTargets.value.map(async (target) => {
        const key = stateKey(target, query.scope)

        if (states[key]) {
          return
        }

        const cached = await matchReview.getCachedReview({ ...query, target })

        if (cached && !states[key]) {
          states[key] = { status: 'done', response: cached }
        }
      })
    )
  },
  { immediate: true }
)

// 当前选中的结果不可见时，切换到第一个可见结果
watch(
  [visibleEntries, doneResponses],
  () => {
    if (activeKey.value === COMPARISON_KEY && doneResponses.value.length > 1) {
      return
    }

    if (!activeEntry.value) {
      activeKey.value = visibleEntries.value[0]?.key
    }
  },
  { immediate: true }
)
</script>
