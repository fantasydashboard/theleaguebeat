<template>
  <span class="issue-scn-wrap">
    <!-- What it takes: the team's own result, then the
         other results that finish it off. -->
    <span v-for="card in cards" :key="card.heading" class="issue-scn">
      <span class="issue-scn-head">{{ card.heading }}</span>
      <span v-if="card.fallback" class="issue-scn-fallback">{{ card.fallback }}</span>
      <template v-else>
        <span v-for="block in card.blocks" :key="block.own" class="issue-scn-block">
          <span class="issue-scn-own-line">
            <span class="issue-scn-own">{{ block.own }}</span>
            <span v-if="block.anyOf.length" class="issue-scn-plus">
              · {{ block.anyOf.length === 1 ? 'Plus:' : 'Plus any one of these:' }}
            </span>
          </span>
          <ol v-if="block.anyOf.length" class="issue-scn-list">
            <li v-for="(combo, ci) in block.anyOf" :key="ci">
              <template v-for="(part, pi) in combo" :key="pi">
                <span v-if="pi > 0" class="issue-scn-dot"> · </span>
                <span class="issue-scn-cond">{{ part.before }}<strong>{{ part.team }}</strong>{{ part.after }}</span>
              </template>
            </li>
          </ol>
        </span>
      </template>
    </span>
  </span>
</template>

<script setup lang="ts">
import type { ScenarioCard } from '@/editorial/issue/types'

defineProps<{ cards: ScenarioCard[] }>()
</script>

<style scoped>
.issue-scn-wrap { display: block; }
/* What it takes. One card per open goal: heading, the team's own
   result in the accent, then numbered combinations. Team names carry
   the weight; the connecting words stay quiet. */
.issue-scn { display: block; margin-top: 0.7rem; }
.issue-scn-head {
  display: block; font-size: 0.72rem; font-weight: 700;
  letter-spacing: 0.08em; text-transform: uppercase; color: var(--ink-1, oklch(0.97 0.005 90));
}
.issue-scn-block { display: block; margin-top: 0.35rem; }
.issue-scn-own-line { display: block; font-size: 0.95rem; }
.issue-scn-own { font-weight: 700; color: var(--accent-secondary, oklch(0.70 0.27 350)); }
.issue-scn-plus { color: oklch(0.78 0.01 90); }
.issue-scn-fallback { display: block; margin-top: 0.3rem; font-size: 0.95rem; color: oklch(0.78 0.01 90); }
.issue-scn-list {
  list-style: none; counter-reset: scn; margin: 0.3rem 0 0; padding: 0;
}
.issue-scn-list li {
  counter-increment: scn; position: relative;
  padding-left: 1.75rem; margin-top: 0.3rem;
  font-size: 0.95rem; line-height: 1.4; color: oklch(0.78 0.01 90);
  overflow-wrap: anywhere;
}
.issue-scn-list li::before {
  content: counter(scn); position: absolute; left: 0; top: 0.1rem;
  width: 1.2rem; height: 1.2rem; border-radius: 999px;
  border: 1px solid oklch(0.6 0.01 90);
  font-size: 0.7rem; line-height: 1.15rem; text-align: center;
}
.issue-scn-cond strong { color: var(--ink-1, oklch(0.97 0.005 90)); font-weight: 700; }
.issue-scn-dot { color: oklch(0.6 0.01 90); }
</style>
