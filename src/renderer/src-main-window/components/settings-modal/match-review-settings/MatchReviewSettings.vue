<template>
  <SettingsSection
    setting-id="match-history.ai-review"
    :title="t('settings.matchHistory.aiReview.title')"
  >
    <SettingsRow
      setting-id="match-history.ai-review.providers"
      :label="t('settings.matchHistory.aiReview.providers.label')"
      :label-description="t('settings.matchHistory.aiReview.providers.description')"
      :label-width="400"
    >
      <NDropdown trigger="click" :options="presetOptions" @select="addProvider">
        <NButton size="small" secondary>
          {{ t('settings.matchHistory.aiReview.providers.add') }}
        </NButton>
      </NDropdown>
    </SettingsRow>

    <div class="flex flex-col gap-2 py-2">
      <MatchReviewProviderCard
        v-for="provider of store.settings.providers"
        :key="provider.id"
        :provider="provider"
        @update="updateProvider"
        @remove="removeProvider(provider.id)"
      />
      <div
        v-if="store.settings.providers.length === 0"
        class="text-la-fg/40 py-2 text-center text-xs"
      >
        {{ t('settings.matchHistory.aiReview.providers.empty') }}
      </div>
    </div>

    <MatchReviewPromptSettings />
  </SettingsSection>
</template>

<script setup lang="ts">
import SettingsRow from '@renderer-shared/components/settings-navigation/SettingsRow.vue'
import SettingsSection from '@renderer-shared/components/settings-navigation/SettingsSection.vue'
import { useInstance } from '@renderer-shared/shards'
import { MatchReviewRenderer } from '@renderer-shared/shards/match-review'
import { useMatchReviewStore } from '@renderer-shared/shards/match-review/store'
import {
  MATCH_REVIEW_PROVIDER_PRESETS,
  type MatchReviewProvider
} from '@shared/shards/match-review'
import { useTranslation } from 'i18next-vue'
import { NButton, NDropdown } from 'naive-ui'
import { computed } from 'vue'

import MatchReviewPromptSettings from './MatchReviewPromptSettings.vue'
import MatchReviewProviderCard from './MatchReviewProviderCard.vue'

const CUSTOM_PRESET_KEY = 'custom'

const { t } = useTranslation()
const matchReview = useInstance(MatchReviewRenderer)
const store = useMatchReviewStore()

const presetOptions = computed(() => [
  ...MATCH_REVIEW_PROVIDER_PRESETS.map((preset, index) => ({
    label: preset.name,
    key: String(index)
  })),
  { type: 'divider', key: 'divider' },
  { label: t('settings.matchHistory.aiReview.providers.custom'), key: CUSTOM_PRESET_KEY }
])

const addProvider = (key: string) => {
  const preset = key === CUSTOM_PRESET_KEY ? null : MATCH_REVIEW_PROVIDER_PRESETS[Number(key)]
  const provider: MatchReviewProvider = {
    id: crypto.randomUUID(),
    name: preset?.name ?? t('settings.matchHistory.aiReview.providers.customName'),
    baseUrl: preset?.baseUrl ?? '',
    models: [],
    modelParams: {}
  }

  matchReview.setProviders([...store.settings.providers, provider])
}

const updateProvider = (provider: MatchReviewProvider) => {
  matchReview.setProviders(
    store.settings.providers.map((item) => (item.id === provider.id ? provider : item))
  )
}

const removeProvider = (providerId: string) => {
  matchReview.setProviders(store.settings.providers.filter((item) => item.id !== providerId))
}
</script>
