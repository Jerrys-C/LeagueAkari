<template>
  <div class="bg-la-tint/5 border-la-line/10 flex flex-col gap-2 rounded border border-solid p-3">
    <!-- header -->
    <div class="flex items-center gap-2">
      <NInput
        class="w-56!"
        size="small"
        :placeholder="t('settings.matchHistory.aiReview.provider.namePlaceholder')"
        v-model:value="nameDraft"
        @change="updateName"
      />
      <span class="text-xs" :class="apiKeyStatusClass">{{ apiKeyStatusText }}</span>
      <div class="flex-1" />
      <NPopconfirm @positive-click="emit('remove')">
        <template #trigger>
          <NButton size="small" secondary type="error">
            {{ t('settings.matchHistory.aiReview.provider.remove') }}
          </NButton>
        </template>
        {{ t('settings.matchHistory.aiReview.provider.removeConfirm', { name: provider.name }) }}
      </NPopconfirm>
    </div>

    <!-- base url -->
    <div class="flex items-center gap-2">
      <span :class="labelClass">{{ t('settings.matchHistory.aiReview.provider.baseUrl') }}</span>
      <NInput
        class="min-w-0 flex-1"
        size="small"
        placeholder="https://api.example.com/v1"
        v-model:value="baseUrlDraft"
        @change="updateBaseUrl"
      />
    </div>

    <!-- api key -->
    <div class="flex items-center gap-2">
      <span :class="labelClass">API Key</span>
      <NInput
        class="min-w-0 flex-1"
        size="small"
        type="password"
        show-password-on="click"
        :placeholder="
          apiKeyStatus?.hasApiKey
            ? t('settings.matchHistory.aiReview.provider.apiKeySaved')
            : t('settings.matchHistory.aiReview.provider.apiKeyPlaceholder')
        "
        v-model:value="apiKeyDraft"
      />
      <NButton size="small" secondary :disabled="!apiKeyDraft.trim()" @click="saveApiKey">
        {{ t('settings.matchHistory.aiReview.provider.save') }}
      </NButton>
      <NButton v-if="apiKeyStatus?.hasApiKey" size="small" secondary @click="clearApiKey">
        {{ t('settings.matchHistory.aiReview.provider.clear') }}
      </NButton>
    </div>

    <!-- models -->
    <div class="flex items-center gap-2">
      <span :class="labelClass">{{ t('settings.matchHistory.aiReview.provider.models') }}</span>
      <NSelect
        class="min-w-0 flex-1"
        size="small"
        multiple
        filterable
        tag
        :options="modelOptions"
        :value="provider.models"
        :placeholder="t('settings.matchHistory.aiReview.provider.modelsPlaceholder')"
        @update:value="updateModels"
      />
      <NButton
        size="small"
        secondary
        :loading="loadingModels"
        :disabled="!provider.baseUrl"
        @click="fetchModels"
      >
        {{ t('settings.matchHistory.aiReview.provider.fetchModels') }}
      </NButton>
    </div>

    <!-- per-model parameters -->
    <div v-if="provider.models.length" class="flex flex-col gap-1 pl-18">
      <div v-for="model of provider.models" :key="model" class="flex items-center gap-2 text-xs">
        <span class="text-la-fg/80 min-w-0 truncate">{{ model }}</span>
        <span class="text-la-fg/40 min-w-0 flex-1 truncate">{{ describeParams(model) }}</span>
        <NButton size="tiny" quaternary @click="editingModel = model">
          {{ t('settings.matchHistory.aiReview.provider.modelParams') }}
        </NButton>
      </div>
    </div>

    <MatchReviewModelParamsModal
      :show="editingModel !== null"
      :model="editingModel ?? ''"
      :params="editingParams"
      @update:show="(value) => !value && (editingModel = null)"
      @save="saveModelParams"
    />
  </div>
</template>

<script setup lang="ts">
import { useInstance } from '@renderer-shared/shards'
import { MatchReviewRenderer } from '@renderer-shared/shards/match-review'
import { useMatchReviewStore } from '@renderer-shared/shards/match-review/store'
import {
  type MatchReviewModelParams,
  type MatchReviewProvider,
  resolveMatchReviewModelParams
} from '@shared/shards/match-review'
import { useTranslation } from 'i18next-vue'
import { NButton, NInput, NPopconfirm, NSelect, useMessage } from 'naive-ui'
import { computed, ref, watch } from 'vue'

import MatchReviewModelParamsModal from './MatchReviewModelParamsModal.vue'

const { provider } = defineProps<{
  provider: MatchReviewProvider
}>()

const emit = defineEmits<{
  update: [provider: MatchReviewProvider]
  remove: []
}>()

const { t } = useTranslation()
const message = useMessage()
const matchReview = useInstance(MatchReviewRenderer)
const store = useMatchReviewStore()

const labelClass = 'text-la-fg/60 w-16 shrink-0 text-xs'

const nameDraft = ref('')
const baseUrlDraft = ref('')
const apiKeyDraft = ref('')
const fetchedModels = ref<string[]>([])
const loadingModels = ref(false)

const apiKeyStatus = computed(() => store.state.apiKeyStatus[provider.id])

const apiKeyStatusText = computed(() => {
  if (!apiKeyStatus.value?.hasApiKey) {
    return t('settings.matchHistory.aiReview.provider.apiKeyMissing')
  }

  return apiKeyStatus.value.encrypted
    ? t('settings.matchHistory.aiReview.provider.apiKeyEncrypted')
    : t('settings.matchHistory.aiReview.provider.apiKeyPlain')
})

const apiKeyStatusClass = computed(() => {
  if (!apiKeyStatus.value?.hasApiKey) {
    return 'text-la-fg/40'
  }

  return apiKeyStatus.value.encrypted ? 'text-emerald-500' : 'text-amber-500'
})

const modelOptions = computed(() => {
  const models = new Set([...provider.models, ...fetchedModels.value])

  return [...models].map((model) => ({ label: model, value: model }))
})

const updateName = (value: string) => {
  emit('update', { ...provider, name: value })
}

const updateBaseUrl = (value: string) => {
  emit('update', { ...provider, baseUrl: value })
}

const editingModel = ref<string | null>(null)

const editingParams = computed(() => {
  return resolveMatchReviewModelParams(provider, editingModel.value ?? '')
})

const describeParams = (model: string) => {
  const params = resolveMatchReviewModelParams(provider, model)
  const parts = [
    `temperature ${params.temperature ?? '-'}`,
    `max_tokens ${params.maxTokens ?? '-'}`
  ]

  if (params.reasoningEffort) {
    parts.push(`reasoning ${params.reasoningEffort}`)
  }

  if (Object.keys(params.extraBody).length) {
    parts.push(`+${Object.keys(params.extraBody).join(', ')}`)
  }

  return parts.join(' · ')
}

// 传入 null 表示恢复默认参数
const saveModelParams = (params: MatchReviewModelParams | null) => {
  const model = editingModel.value

  if (model === null) {
    return
  }

  const { [model]: _previous, ...rest } = provider.modelParams

  emit('update', { ...provider, modelParams: params ? { ...rest, [model]: params } : rest })
  editingModel.value = null
}

const updateModels = (models: string[]) => {
  emit('update', { ...provider, models })
}

const saveApiKey = async () => {
  try {
    await matchReview.setApiKey(provider.id, apiKeyDraft.value)
    apiKeyDraft.value = ''
    message.success(t('settings.matchHistory.aiReview.provider.apiKeySavedMessage'))
  } catch (error) {
    message.error((error as Error)?.message ?? String(error))
  }
}

const clearApiKey = async () => {
  await matchReview.setApiKey(provider.id, null)
  apiKeyDraft.value = ''
}

const fetchModels = async () => {
  loadingModels.value = true

  try {
    fetchedModels.value = await matchReview.listModels(provider.id)
    message.success(
      t('settings.matchHistory.aiReview.provider.fetchModelsSuccess', {
        count: fetchedModels.value.length
      })
    )
  } catch (error) {
    message.error(
      t('settings.matchHistory.aiReview.provider.fetchModelsFailed', {
        reason: (error as Error)?.message ?? String(error)
      })
    )
  } finally {
    loadingModels.value = false
  }
}

watch(
  () => provider.name,
  (value) => {
    nameDraft.value = value
  },
  { immediate: true }
)

watch(
  () => provider.baseUrl,
  (value) => {
    baseUrlDraft.value = value
  },
  { immediate: true }
)
</script>
