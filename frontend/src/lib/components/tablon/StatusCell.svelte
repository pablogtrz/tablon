<script lang="ts">
  import { cn } from '$lib/utils'
  import { ISSUE_STATUS_META, ISSUE_STATUS_OPTIONS } from '$lib/meta'
  import type { IssueStatus } from '$lib/types'
  import Select from './Select.svelte'

  let {
    status,
    class: className,
    onchange,
    label = undefined,
    disabled = false,
  }: {
    status: IssueStatus
    class?: string
    onchange?: (status: IssueStatus) => void
    label?: string
    disabled?: boolean
  } = $props()

  const meta = $derived(ISSUE_STATUS_META[status])
  const Icon = $derived(meta.icon)
</script>

{#if onchange}
  <span
    data-status-cell
    class={cn('inline-flex shrink-0 items-center', className)}
    style="--tone: {meta.tone}; --soft: {meta.soft}"
  >
    <Select
      value={status}
      options={ISSUE_STATUS_OPTIONS}
      ariaLabel={label ?? 'Issue status'}
      {disabled}
      class="status-select"
      onchange={(next) => onchange?.(next as IssueStatus)}
    />
  </span>
{:else}
  <span
    data-status-cell
    class={cn(
      'inline-flex h-[26px] w-[var(--status-cell-w)] shrink-0 items-center gap-2 rounded-[6px] px-2 text-[11px] font-medium text-foreground pointer-coarse:h-10',
      className,
    )}
    style="background: {meta.soft}; --tone: {meta.tone}"
  >
    <Icon size={13} strokeWidth={1.6} class="shrink-0 text-[var(--tone)]" aria-hidden="true" />
    <span class="min-w-0 truncate">{meta.label}</span>
  </span>
{/if}
