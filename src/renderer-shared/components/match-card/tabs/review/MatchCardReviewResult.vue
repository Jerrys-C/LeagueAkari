<template>
  <div class="flex flex-col gap-2">
    <!-- game summary -->
    <div class="bg-la-tint/5 border-la-line/10 rounded border border-solid p-2">
      <div class="mb-1 flex items-center gap-2">
        <span class="text-sm font-bold">{{ t('matchCard.reviewTab.gameSummary') }}</span>
        <span class="text-la-fg/50 ml-auto text-xs">
          {{
            t('matchCard.reviewTab.generatedBy', {
              model: `${response.providerName} / ${response.model}`,
              time: dayjs(response.createdAt).format('HH:mm')
            })
          }}
        </span>
      </div>
      <div class="text-la-fg/80 text-xs leading-5">{{ response.result.summary }}</div>

      <template v-if="response.result.decidingFactors.length">
        <div class="mt-2 mb-1 text-sm font-bold">
          {{ t('matchCard.reviewTab.decidingFactors') }}
        </div>
        <div
          v-for="(factor, index) of response.result.decidingFactors"
          :key="index"
          class="text-la-fg/80 flex gap-1 text-xs leading-5"
        >
          <span class="text-la-fg/50 shrink-0">{{ index + 1 }}.</span>
          <span>{{ factor }}</span>
        </div>
      </template>
    </div>

    <!-- phases -->
    <div
      v-if="response.result.phases.length"
      class="bg-la-tint/5 border-la-line/10 rounded border border-solid p-2"
    >
      <div class="mb-1 text-sm font-bold">{{ t('matchCard.reviewTab.phases.title') }}</div>
      <div
        v-for="phase of response.result.phases"
        :key="phase.phase"
        class="flex gap-2 py-1 text-xs leading-5"
      >
        <span class="text-la-fg/50 w-14 shrink-0">
          {{ t(`matchCard.reviewTab.phases.${phase.phase}`) }}
        </span>
        <span class="text-la-fg/80 min-w-0 flex-1">{{ phase.summary }}</span>
      </div>
    </div>

    <!-- key moments -->
    <div
      v-if="response.result.keyMoments.length"
      class="bg-la-tint/5 border-la-line/10 rounded border border-solid p-2"
    >
      <div class="mb-1 text-sm font-bold">{{ t('matchCard.reviewTab.keyMoments') }}</div>
      <div
        v-for="(moment, index) of response.result.keyMoments"
        :key="index"
        class="border-la-line/10 flex gap-2 border-0 border-solid py-1.5 text-xs leading-5 not-last:border-b"
      >
        <div class="flex w-14 shrink-0 flex-col">
          <span class="text-la-fg/50 [font-variant-numeric:tabular-nums]">
            {{ formatMinute(moment.minute) }}
          </span>
          <span v-if="moment.favorable !== null" :class="favorableClass(moment.favorable)">
            {{
              moment.favorable
                ? t('matchCard.reviewTab.favorable')
                : t('matchCard.reviewTab.unfavorable')
            }}
          </span>
        </div>
        <div class="min-w-0 flex-1">
          <div class="text-la-fg/90">{{ moment.description }}</div>
          <div v-if="moment.responsibleIds.length" class="mt-0.5 flex items-center gap-1">
            <span class="text-la-fg/50">{{ t('matchCard.reviewTab.responsible') }}</span>
            <NTooltip v-for="id of moment.responsibleIds" :key="id">
              <template #trigger>
                <ChampionIcon
                  :champion-id="participantById.get(id)?.championId ?? 0"
                  class="size-4 rounded-xs"
                  :class="sideRingClass(id)"
                />
              </template>
              {{ playerName(id) }}
            </NTooltip>
          </div>
          <div v-if="moment.evidence" class="text-la-fg/50 mt-0.5">
            {{ t('matchCard.reviewTab.evidence') }}{{ moment.evidence }}
            <span :class="confidenceClass(moment.confidence)">
              · {{ t(`matchCard.reviewTab.confidence.${moment.confidence}`) }}
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- players -->
    <MatchCardReviewPlayer
      v-for="item of reviewedPlayers"
      :key="item.review.participantId"
      :participant="item.participant"
      :review="item.review"
      :hide-privacy="hidePrivacy"
    />
  </div>
</template>

<script setup lang="ts">
import ChampionIcon from '@renderer-shared/components/widgets/ChampionIcon.vue'
import { useAkariResourceProvider } from '@renderer-shared/providers/akari-resource'
import type { MatchReviewConfidence, MatchReviewResponse } from '@shared/shards/match-review'
import dayjs from 'dayjs'
import { useTranslation } from 'i18next-vue'
import { NTooltip } from 'naive-ui'
import { computed } from 'vue'

import { useMatchCard } from '../../context'
import MatchCardReviewPlayer from './MatchCardReviewPlayer.vue'

const { response } = defineProps<{
  response: MatchReviewResponse
}>()

const { t } = useTranslation()
const resources = useAkariResourceProvider()
const { participants, participant, hidePrivacy } = useMatchCard()

const participantById = computed(() => {
  return new Map(participants.value.map((p) => [p.participantId, p]))
})

const reviewedPlayers = computed(() => {
  return response.result.players.flatMap((review) => {
    const p = participantById.value.get(review.participantId)

    return p ? [{ participant: p, review }] : []
  })
})

const playerName = (participantId: number) => {
  const p = participantById.value.get(participantId)

  if (!p) {
    return String(participantId)
  }

  const championName = resources.champions.name(p.championId)

  return hidePrivacy.value || !p.gameName ? championName : `${p.gameName} (${championName})`
}

const sideRingClass = (participantId: number) => {
  const p = participantById.value.get(participantId)

  return p?.teamIdentifier === participant.value?.teamIdentifier
    ? 'ring-1 ring-sky-500'
    : 'ring-1 ring-red-500'
}

const favorableClass = (favorable: boolean) => {
  return favorable ? 'text-emerald-500' : 'text-red-500'
}

const confidenceClass = (confidence: MatchReviewConfidence) => {
  switch (confidence) {
    case 'high':
      return 'text-emerald-500'
    case 'medium':
      return 'text-amber-500'
    case 'low':
      return 'text-la-fg/40'
  }
}

const formatMinute = (minute: number) => {
  return t('matchCard.reviewTab.minute', { minute: Math.round(minute) })
}
</script>
