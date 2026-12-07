<template>
  <NModal
    preset="card"
    size="small"
    class="max-w-140"
    :title="t('settings.matchHistory.aiReview.params.title', { model })"
    :show="show"
    @update:show="(value: boolean) => emit('update:show', value)"
  >
    <div class="flex flex-col gap-3 text-xs">
      <!-- temperature -->
      <div :class="rowClass">
        <div :class="labelClass">
          <div>temperature</div>
          <div class="text-la-fg/40">
            {{ t('settings.matchHistory.aiReview.params.temperature') }}
          </div>
        </div>
        <NInputNumber
          class="w-40!"
          size="small"
          clearable
          :min="0"
          :max="2"
          :step="0.1"
          :placeholder="t('settings.matchHistory.aiReview.params.notSent')"
          v-model:value="draft.temperature"
        />
      </div>

      <!-- max tokens -->
      <div :class="rowClass">
        <div :class="labelClass">
          <div>max_tokens</div>
          <div class="text-la-fg/40">
            {{ t('settings.matchHistory.aiReview.params.maxTokens') }}
          </div>
        </div>
        <NInputNumber
          class="w-40!"
          size="small"
          clearable
          :min="256"
          :step="1024"
          :placeholder="t('settings.matchHistory.aiReview.params.notSent')"
          v-model:value="draft.maxTokens"
        />
      </div>

      <!-- reasoning effort -->
      <div :class="rowClass">
        <div :class="labelClass">
          <div>reasoning_effort</div>
          <div class="text-la-fg/40">
            {{ t('settings.matchHistory.aiReview.params.reasoningEffort') }}
          </div>
        </div>
        <NSelect
          class="w-40!"
          size="small"
          :options="reasoningOptions"
          :value="draft.reasoningEffort ?? NOT_SENT"
          @update:value="
            (value: string) =>
              (draft.reasoningEffort =
                value === NOT_SENT ? null : (value as MatchReviewReasoningEffort))
          "
        />
      </div>

      <!-- json mode -->
      <div :class="rowClass">
        <div :class="labelClass">
          <div>response_format</div>
          <div class="text-la-fg/40">{{ t('settings.matchHistory.aiReview.params.jsonMode') }}</div>
        </div>
        <NSelect
          class="w-40!"
          size="small"
          :options="jsonModeOptions"
          v-model:value="draft.jsonMode"
        />
      </div>

      <!-- stream -->
      <div :class="rowClass">
        <div :class="labelClass">
          <div>stream</div>
          <div class="text-la-fg/40">{{ t('settings.matchHistory.aiReview.params.stream') }}</div>
        </div>
        <NSwitch size="small" v-model:value="draft.stream" />
      </div>

      <!-- timeout -->
      <div :class="rowClass">
        <div :class="labelClass">
          <div>{{ t('settings.matchHistory.aiReview.params.timeoutLabel') }}</div>
          <div class="text-la-fg/40">{{ t('settings.matchHistory.aiReview.params.timeout') }}</div>
        </div>
        <NInputNumber
          class="w-40!"
          size="small"
          :min="MATCH_REVIEW_MIN_TIMEOUT_SECONDS"
          :max="MATCH_REVIEW_MAX_TIMEOUT_SECONDS"
          :step="60"
          v-model:value="draft.timeoutSeconds"
        />
      </div>

      <!-- extra body -->
      <div class="flex flex-col gap-1">
        <div :class="labelClass">
          <div>{{ t('settings.matchHistory.aiReview.params.extraBodyLabel') }}</div>
          <div class="text-la-fg/40">
            {{ t('settings.matchHistory.aiReview.params.extraBody') }}
          </div>
        </div>
        <NInput
          type="textarea"
          size="small"
          class="font-mono"
          :autosize="{ minRows: 3, maxRows: 8 }"
          placeholder='{ "enable_thinking": true }'
          :status="extraBodyError ? 'error' : undefined"
          v-model:value="extraBodyText"
        />
        <span v-if="extraBodyError" class="text-red-500">{{ extraBodyError }}</span>
      </div>
    </div>

    <template #footer>
      <div class="flex justify-end gap-2">
        <NButton size="small" secondary @click="emit('save', null)">
          {{ t('settings.matchHistory.aiReview.params.reset') }}
        </NButton>
        <NButton size="small" type="primary" :disabled="Boolean(extraBodyError)" @click="save">
          {{ t('settings.matchHistory.aiReview.provider.save') }}
        </NButton>
      </div>
    </template>
  </NModal>
</template>

<script setup lang="ts">
import {
  MATCH_REVIEW_JSON_MODES,
  MATCH_REVIEW_MAX_TIMEOUT_SECONDS,
  MATCH_REVIEW_MIN_TIMEOUT_SECONDS,
  MATCH_REVIEW_REASONING_EFFORTS,
  type MatchReviewModelParams,
  type MatchReviewReasoningEffort
} from '@shared/shards/match-review'
import { useTranslation } from 'i18next-vue'
import { NButton, NInput, NInputNumber, NModal, NSelect, NSwitch } from 'naive-ui'
import { computed, reactive, ref, watch } from 'vue'

const NOT_SENT = '__not_sent__'

const { show, model, params } = defineProps<{
  show: boolean
  model: string
  params: MatchReviewModelParams
}>()

const emit = defineEmits<{
  'update:show': [show: boolean]
  save: [params: MatchReviewModelParams | null]
}>()

const { t } = useTranslation()

const rowClass = 'flex items-center gap-4'
const labelClass = 'min-w-0 flex-1'

const draft = reactive<MatchReviewModelParams>({ ...params })
const extraBodyText = ref('')

const reasoningOptions = computed(() => [
  { label: t('settings.matchHistory.aiReview.params.notSent'), value: NOT_SENT },
  ...MATCH_REVIEW_REASONING_EFFORTS.map((effort) => ({ label: effort, value: effort }))
])

const jsonModeOptions = computed(() => {
  return MATCH_REVIEW_JSON_MODES.map((mode) => ({
    label: t(`settings.matchHistory.aiReview.params.jsonModes.${mode}`),
    value: mode
  }))
})

const parseExtraBody = (text: string): Record<string, unknown> => {
  if (!text.trim()) {
    return {}
  }

  const value = JSON.parse(text)

  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(t('settings.matchHistory.aiReview.params.extraBodyNotObject'))
  }

  return value
}

const extraBodyError = computed(() => {
  try {
    parseExtraBody(extraBodyText.value)
    return null
  } catch (error) {
    return (error as Error).message
  }
})

const save = () => {
  emit('save', {
    ...draft,
    // NInputNumber 清空后为 null，表示不发送该参数
    temperature: draft.temperature ?? null,
    maxTokens: draft.maxTokens ?? null,
    timeoutSeconds: draft.timeoutSeconds || params.timeoutSeconds,
    extraBody: parseExtraBody(extraBodyText.value)
  })
}

// 每次打开时以当前保存的参数为草稿
watch(
  () => show,
  (value) => {
    if (!value) {
      return
    }

    Object.assign(draft, params)
    extraBodyText.value = Object.keys(params.extraBody).length
      ? JSON.stringify(params.extraBody, null, 2)
      : ''
  },
  { immediate: true }
)
</script>
