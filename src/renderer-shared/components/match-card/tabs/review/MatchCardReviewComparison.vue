<template>
  <div class="bg-la-tint/5 border-la-line/10 rounded border border-solid p-2">
    <div class="mb-1 text-sm font-bold">{{ t('matchCard.reviewTab.comparison.title') }}</div>
    <table class="w-full border-collapse text-xs">
      <thead>
        <tr class="text-la-fg/50">
          <th class="py-1 pr-2 text-left font-normal">
            {{ t('matchCard.reviewTab.comparison.player') }}
          </th>
          <th
            v-for="response of responses"
            :key="toMatchReviewTargetKey(response.target)"
            class="px-2 py-1 text-right font-normal"
          >
            <div class="truncate">{{ response.providerName }}</div>
            <div class="truncate">{{ response.model }}</div>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="row of rows"
          :key="row.participantId"
          class="border-la-line/10 border-t border-solid"
        >
          <td class="py-1 pr-2">
            <div class="flex items-center gap-1">
              <ChampionIcon :champion-id="row.championId" class="size-4 rounded-xs" />
              <span class="truncate">{{ row.name }}</span>
            </div>
          </td>
          <td
            v-for="(cell, index) of row.cells"
            :key="index"
            class="px-2 py-1 text-right [font-variant-numeric:tabular-nums]"
          >
            <template v-if="cell">
              <span class="font-bold">{{ cell.score }}</span>
              <span class="ml-1" :class="impactClass(cell.impact)">
                {{ cell.impact > 0 ? `+${cell.impact}` : cell.impact }}
              </span>
            </template>
            <span v-else class="text-la-fg/40">-</span>
          </td>
        </tr>
      </tbody>
    </table>
    <div class="text-la-fg/40 mt-1 text-xs">{{ t('matchCard.reviewTab.comparison.hint') }}</div>
  </div>
</template>

<script setup lang="ts">
import ChampionIcon from '@renderer-shared/components/widgets/ChampionIcon.vue'
import { useAkariResourceProvider } from '@renderer-shared/providers/akari-resource'
import { type MatchReviewResponse, toMatchReviewTargetKey } from '@shared/shards/match-review'
import { useTranslation } from 'i18next-vue'
import { computed } from 'vue'

import { useMatchCard } from '../../context'

const { responses } = defineProps<{
  responses: MatchReviewResponse[]
}>()

const { t } = useTranslation()
const resources = useAkariResourceProvider()
const { participants, hidePrivacy } = useMatchCard()

const rows = computed(() => {
  const reviewedIds = new Set(
    responses.flatMap((response) => response.result.players.map((p) => p.participantId))
  )

  return participants.value
    .filter((p) => reviewedIds.has(p.participantId))
    .map((p) => {
      const championName = resources.champions.name(p.championId)

      return {
        participantId: p.participantId,
        championId: p.championId,
        name: hidePrivacy.value || !p.gameName ? championName : p.gameName,
        cells: responses.map((response) => {
          return response.result.players.find((r) => r.participantId === p.participantId) ?? null
        })
      }
    })
})

const impactClass = (impact: number) => {
  if (impact > 0) {
    return 'text-emerald-500'
  }

  if (impact < 0) {
    return 'text-red-500'
  }

  return 'text-la-fg/50'
}
</script>
