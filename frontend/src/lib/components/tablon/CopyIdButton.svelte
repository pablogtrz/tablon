<script lang="ts">
  import { onDestroy } from 'svelte'
  import Check from '@lucide/svelte/icons/check'
  import Copy from '@lucide/svelte/icons/copy'
  import { writeClipboard } from '$lib/clipboard'
  import { cn } from '$lib/utils'

  let { value, class: className }: { value: string; class?: string } = $props()

  let copied = $state(false)
  let failed = $state(false)
  let timer: ReturnType<typeof setTimeout> | null = null

  function clearTimer() {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }

  async function copy() {
    clearTimer()
    try {
      await writeClipboard(value)
      copied = true
      failed = false
    } catch {
      copied = false
      failed = true
    }
    timer = setTimeout(() => {
      copied = false
      failed = false
      timer = null
    }, 1600)
  }

  onDestroy(clearTimer)
</script>

<button
  type="button"
  class={cn(
    'inline-grid size-6 shrink-0 cursor-pointer place-items-center rounded-[5px] text-[var(--text-3)] transition-colors hover:bg-[var(--surface-2)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [@media(pointer:coarse)]:size-10',
    className,
  )}
  aria-label={`Copy issue id ${value}`}
  data-copy-id={value}
  data-copied={copied ? '' : undefined}
  data-copy-failed={failed ? '' : undefined}
  onclick={copy}
>
  {#if copied}
    <Check size={14} strokeWidth={1.8} aria-hidden="true" />
  {:else}
    <Copy size={14} strokeWidth={1.8} aria-hidden="true" />
  {/if}
</button>
<span class="sr-only" role="status" aria-live="polite" data-copy-status={value}>
  {copied ? `Copied ${value}` : failed ? `Could not copy ${value}` : ''}
</span>
