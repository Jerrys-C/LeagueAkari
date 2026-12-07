<template>
  <div class="bg-la-tint/5 border-la-line/10 rounded border border-solid p-2">
    <!-- header -->
    <div class="flex items-center gap-2">
      <ChampionIcon :champion-id="participant.championId" class="size-8 rounded" />
      <div class="min-w-0 flex-1">
        <div class="truncate text-sm font-bold">{{ displayName }}</div>
        <div class="text-la-fg/60 text-xs">
          {{ championName }}
          <span v-if="position"> · {{ position }}</span>
          · {{ participant.kills }}/{{ participant.deaths }}/{{ participant.assists }}
        </div>
      </div>
      <NTooltip>
        <template #trigger>
          <div class="flex cursor-default flex-col items-end">
            <div class="text-la-fg/50 text-xs">{{ t('matchCard.reviewTab.impact') }}</div>
            <div class="text-sm font-bold" :class="impactClass">{{ impactText }}</div>
          </div>
        </template>
        {{ t('matchCard.reviewTab.impactDescription') }}
      </NTooltip>
      <div class="flex flex-col items-end">
        <div class="text-xl leading-6 font-bold" :class="grade.class">{{ review.score }}</div>
        <div class="text-xs font-bold" :class="grade.class">{{ grade.label }}</div>
      </div>
    </div>

    <!-- dimensions -->
    <div class="mt-2 grid grid-cols-5 gap-2">
      <div v-for="dimension of MATCH_REVIEW_DIMENSIONS" :key="dimension" class="min-w-0">
        <div class="text-la-fg/60 flex justify-between text-xs">
          <span class="truncate">{{ t(`matchCard.reviewTab.dimensions.${dimension}`) }}</span>
          <span>{{ review.dimensions[dimension] }}</span>
        </div>
        <NProgress
          type="line"
          :percentage="review.dimensions[dimension]"
          :show-indicator="false"
          :height="4"
          :color="scoreColor(review.dimensions[dimension])"
        />
      </div>
    </div>

    <!-- summary -->
    <div v-if="review.summary" class="text-la-fg/80 mt-2 text-xs leading-5">
      {{ review.summary }}
    </div>

    <!-- key mistakes -->
    <div v-if="review.keyMistakes.length" class="mt-2 text-xs">
      <div class="mb-0.5 font-bold text-red-500">{{ t('matchCard.reviewTab.keyMistakes') }}</div>
      <div v-for="(mistake, index) of review.keyMistakes" :key="index" class="flex gap-2 leading-5">
        <span class="text-la-fg/50 w-14 shrink-0 [font-variant-numeric:tabular-nums]">
          {{
            mistake.minute === null
              ? '-'
              : t('matchCard.reviewTab.minute', { minute: Math.round(mistake.minute) })
          }}
        </span>
        <span class="text-la-fg/80">{{ mistake.description }}</span>
      </div>
    </div>

    <!-- lists -->
    <div class="mt-2 grid grid-cols-1 gap-2 text-xs @2xl:grid-cols-3">
      <div v-for="section of sections" :key="section.key">
        <div class="mb-0.5 font-bold" :class="section.class">
          {{ t(`matchCard.reviewTab.${section.key}`) }}
        </div>
        <div
          v-for="(item, index) of section.items"
          :key="index"
          class="text-la-fg/80 leading-5 before:mr-1 before:content-['·']"
        >
          {{ item }}
        </div>
        <div v-if="section.items.length === 0" class="text-la-fg/40">-</div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import ChampionIcon from '@renderer-shared/components/widgets/ChampionIcon.vue'
import { useAkariResourceProvider } from '@renderer-shared/providers/akari-resource'
import type { MatchParticipant } from '@shared/data-adapter/match-history/participants'
import { MATCH_REVIEW_DIMENSIONS, type MatchReviewPlayerResult } from '@shared/shards/match-review'
import { useTranslation } from 'i18next-vue'
import { NProgress, NTooltip, useThemeVars } from 'naive-ui'
import { computed } from 'vue'

import { usePosition } from '../../utils/text'

const { participant, review, hidePrivacy } = defineProps<{
  participant: MatchParticipant
  review: MatchReviewPlayerResult
  hidePrivacy?: boolean
}>()

const { t } = useTranslation()
const resources = useAkariResourceProvider()
const themeVars = useThemeVars()
const positionName = usePosition()

const championName = computed(() => resources.champions.name(participant.championId))

const displayName = computed(() => {
  return hidePrivacy || !participant.gameName ? championName.value : participant.gameName
})

const position = computed(() => {
  return participant.position ? positionName(participant.position) : null
})

const grade = computed(() => {
  const score = review.score

  if (score >= 85) {
    return { label: 'S', class: 'text-amber-500' }
  }

  if (score >= 70) {
    return { label: 'A', class: 'text-emerald-500' }
  }

  if (score >= 50) {
    return { label: 'B', class: 'text-sky-500' }
  }

  if (score >= 35) {
    return { label: 'C', class: 'text-la-fg/60' }
  }

  return { label: 'D', class: 'text-red-500' }
})

const impactText = computed(() => {
  return review.impact > 0 ? `+${review.impact}` : String(review.impact)
})

const impactClass = computed(() => {
  if (review.impact > 0) {
    return 'text-emerald-500'
  }

  if (review.impact < 0) {
    return 'text-red-500'
  }

  return 'text-la-fg/60'
})

const scoreColor = (score: number) => {
  if (score >= 70) {
    return themeVars.value.successColor
  }

  if (score >= 40) {
    return themeVars.value.infoColor
  }

  return themeVars.value.errorColor
}

const sections = computed(() => [
  { key: 'strengths', items: review.strengths, class: 'text-emerald-500' },
  { key: 'weaknesses', items: review.weaknesses, class: 'text-red-500' },
  { key: 'suggestions', items: review.suggestions, class: 'text-sky-500' }
])
</script>
