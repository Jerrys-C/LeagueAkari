<template>
  <SettingsRow
    setting-id="match-history.ai-review.additional-instructions"
    :label="t('settings.matchHistory.aiReview.prompt.additional.label')"
    :label-description="t('settings.matchHistory.aiReview.prompt.additional.description')"
    control-full-line
  >
    <NInput
      type="textarea"
      size="small"
      :autosize="{ minRows: 2, maxRows: 6 }"
      :placeholder="t('settings.matchHistory.aiReview.prompt.additional.placeholder')"
      v-model:value="additionalDraft"
      @blur="commitAdditional"
    />
  </SettingsRow>

  <SettingsRow
    setting-id="match-history.ai-review.custom-guidance"
    :label="t('settings.matchHistory.aiReview.prompt.guidance.label')"
    :label-description="t('settings.matchHistory.aiReview.prompt.guidance.description')"
    :label-width="400"
  >
    <NSwitch size="small" :value="customEnabled" @update:value="toggleCustom" />
  </SettingsRow>

  <template v-if="customEnabled">
    <NInput
      type="textarea"
      size="small"
      class="font-mono"
      :autosize="{ minRows: 8, maxRows: 20 }"
      v-model:value="guidanceDraft"
      @blur="commitGuidance"
    />
    <div class="mt-1 flex justify-end">
      <NButton size="tiny" secondary @click="restoreDefault">
        {{ t('settings.matchHistory.aiReview.prompt.guidance.restore') }}
      </NButton>
    </div>
  </template>

  <div class="mt-2">
    <NButton size="tiny" text @click="showFixed = !showFixed">
      {{
        showFixed
          ? t('settings.matchHistory.aiReview.prompt.fixed.hide')
          : t('settings.matchHistory.aiReview.prompt.fixed.show')
      }}
    </NButton>
    <div v-if="showFixed" class="mt-1">
      <div class="text-la-fg/50 mb-1 text-xs">
        {{ t('settings.matchHistory.aiReview.prompt.fixed.description') }}
      </div>
      <NScrollbar class="max-h-80">
        <pre
          class="bg-la-tint/5 border-la-line/10 m-0 rounded border border-solid p-2 font-mono text-xs leading-5 whitespace-pre-wrap"
          >{{ MATCH_REVIEW_FIXED_PROMPT }}</pre>
      </NScrollbar>
    </div>
  </div>
</template>

<script setup lang="ts">
import SettingsRow from '@renderer-shared/components/settings-navigation/SettingsRow.vue'
import { useInstance } from '@renderer-shared/shards'
import { MatchReviewRenderer } from '@renderer-shared/shards/match-review'
import { useMatchReviewStore } from '@renderer-shared/shards/match-review/store'
import {
  DEFAULT_MATCH_REVIEW_GUIDANCE,
  MATCH_REVIEW_FIXED_PROMPT
} from '@shared/shards/match-review'
import { useTranslation } from 'i18next-vue'
import { NButton, NInput, NScrollbar, NSwitch } from 'naive-ui'
import { ref, watch } from 'vue'

const { t } = useTranslation()
const matchReview = useInstance(MatchReviewRenderer)
const store = useMatchReviewStore()

const additionalDraft = ref('')
const guidanceDraft = ref('')
const showFixed = ref(false)

// 打开开关时先以内置指导为草稿，修改并失焦后才保存
const customEnabled = ref(false)

const commitAdditional = () => {
  matchReview.setAdditionalInstructions(additionalDraft.value)
}

const commitGuidance = () => {
  matchReview.setCustomGuidance(guidanceDraft.value)
}

const toggleCustom = (value: boolean) => {
  customEnabled.value = value

  if (value) {
    guidanceDraft.value = store.settings.customGuidance ?? DEFAULT_MATCH_REVIEW_GUIDANCE
  } else {
    matchReview.setCustomGuidance(null)
  }
}

const restoreDefault = () => {
  guidanceDraft.value = DEFAULT_MATCH_REVIEW_GUIDANCE
  matchReview.setCustomGuidance(null)
}

watch(
  () => store.settings.additionalInstructions,
  (value) => {
    additionalDraft.value = value
  },
  { immediate: true }
)

watch(
  () => store.settings.customGuidance,
  (value) => {
    if (value !== null) {
      customEnabled.value = true
      guidanceDraft.value = value
    }
  },
  { immediate: true }
)
</script>
