<script lang="ts">
  import Ban from '@lucide/svelte/icons/ban'
  import { blockedByFullLabel, blockedBySummary } from '$lib/blocking'
  import { cn } from '$lib/utils'
  import type { IssueRef } from '$lib/types'

  let { blockedBy, class: className }: { blockedBy: IssueRef[]; class?: string } = $props()

  const fullLabel = $derived(blockedByFullLabel(blockedBy))
  const summary = $derived(blockedBySummary(blockedBy))
</script>

{#if blockedBy.length > 0}
  <span
    data-blocked-hint
    class={cn(
      'inline-flex min-w-0 max-w-full items-center gap-1 text-[11px] text-[var(--blocked-text)]',
      className,
    )}
    title={fullLabel}
  >
    <Ban size={12} strokeWidth={1.6} class="shrink-0" aria-hidden="true" />
    <span class="sr-only">{fullLabel}</span>
    <span aria-hidden="true" class="truncate">{summary}</span>
  </span>
{/if}
