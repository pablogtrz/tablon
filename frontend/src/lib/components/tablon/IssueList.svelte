<script lang="ts">
  import { onMount, tick } from 'svelte'
  import ChevronRight from '@lucide/svelte/icons/chevron-right'
  import Layers from '@lucide/svelte/icons/layers'
  import Pin from '@lucide/svelte/icons/pin'
  import Search from '@lucide/svelte/icons/search'
  import AgentChip from './AgentChip.svelte'
  import Button from './Button.svelte'
  import IssueTable from './IssueTable.svelte'
  import Select from './Select.svelte'
  import { ANY_PRIORITY_OPTION, ANY_STATUS_OPTION, ISSUE_STATUS_META, ISSUE_STATUS_OPTIONS, PRIORITY_OPTIONS } from '$lib/meta'
  import {
    collapsedGroupsKey,
    groupIssues,
    isListGroupBy,
    LIST_GROUP_BY_LABELS,
    LIST_GROUP_BY_OPTIONS,
    toggleCollapsedGroup,
  } from '$lib/issue-grouping'
  import type { IssueGroup, ListGroupBy } from '$lib/issue-grouping'
  import { readPreference, readStringArrayPreference, writePreference, writeStringArrayPreference } from '$lib/preferences'
  import { inputClass } from '$lib/ui'
  import { cn } from '$lib/utils'
  import type { Epic, Issue, IssueStatus } from '$lib/types'

  let {
    projectRef,
    issues,
    epics,
    loading,
    error,
    statusError = '',
    savingStatusIds = [],
    status = $bindable(''),
    priority = $bindable(''),
    search = $bindable(''),
    onreload,
    onclear,
    onstatuschange,
  }: {
    projectRef: string
    issues: Issue[]
    epics: Epic[]
    loading: boolean
    error: string
    statusError?: string
    savingStatusIds?: string[]
    status?: string
    priority?: string
    search?: string
    onreload: () => void
    onclear: () => void
    onstatuschange?: (issue: Issue, status: IssueStatus) => void
  } = $props()

  let groupBy = $state<ListGroupBy>('none')
  let pinnedEpicIds = $state<string[]>([])
  let collapsedGroupKeys = $state<string[]>([])

  function pinKey(ref: string) {
    return `list.pinnedEpics.${ref}`
  }

  const pinnedSet = $derived(new Set(pinnedEpicIds))
  const collapsedSet = $derived(new Set(collapsedGroupKeys))
  const hasFilters = $derived(Boolean(status || priority || search.trim()))
  const groups = $derived(groupIssues(issues, groupBy, epics, pinnedSet))
  const grouped = $derived(groupBy !== 'none')
  const showEpicColumn = $derived(groupBy !== 'epic')
  const showAgentColumn = $derived(groupBy !== 'agent')
  const groupOptions = LIST_GROUP_BY_OPTIONS.map((value) => ({
    value,
    label: LIST_GROUP_BY_LABELS[value],
  }))

  function changeGroup(value: string) {
    if (!isListGroupBy(value)) return
    groupBy = value
    writePreference('list.groupBy', value)
  }

  function togglePin(epicID: string) {
    const focusedPin =
      typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
        ? (document.activeElement.closest('[data-pin-epic]') as HTMLElement | null)
        : null
    const hadFocus = focusedPin?.dataset.pinEpic === epicID
    const next = pinnedEpicIds.includes(epicID)
      ? pinnedEpicIds.filter((id) => id !== epicID)
      : [...pinnedEpicIds, epicID]
    pinnedEpicIds = next
    writeStringArrayPreference(pinKey(projectRef), next)
    // Reordering moves the focused section in the DOM, which can drop focus.
    if (hadFocus) {
      void tick().then(() => {
        const button = document.querySelector<HTMLElement>(`[data-pin-epic="${epicID}"]`)
        button?.focus()
      })
    }
  }

  function toggleGroup(group: IssueGroup) {
    const next = toggleCollapsedGroup(collapsedGroupKeys, group.key)
    collapsedGroupKeys = next
    writeStringArrayPreference(collapsedGroupsKey(projectRef, groupBy), next)
  }

  // Load pins on mount and re-read when the route swaps projects without remounting this list.
  $effect(() => {
    pinnedEpicIds = readStringArrayPreference(pinKey(projectRef))
  })

  // Re-read collapsed groups when the project or grouping mode changes. This effect
  // must not read collapsedGroupKeys, or toggling would re-run and overwrite it.
  $effect(() => {
    collapsedGroupKeys = readStringArrayPreference(collapsedGroupsKey(projectRef, groupBy))
  })

  onMount(() => {
    const saved = readPreference('list.groupBy')
    if (isListGroupBy(saved)) groupBy = saved
  })
</script>

<div class="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
  <div class="flex flex-wrap items-end gap-2">
    <label class="flex flex-col gap-1 text-[11px] text-[var(--text-3)]">
      Status
      <Select
        value={status}
        options={[ANY_STATUS_OPTION, ...ISSUE_STATUS_OPTIONS]}
        class="min-w-40"
        onchange={(value) => {
          status = value
          onreload()
        }}
      />
    </label>

    <label class="flex flex-col gap-1 text-[11px] text-[var(--text-3)]">
      Priority
      <Select
        value={priority}
        options={[ANY_PRIORITY_OPTION, ...PRIORITY_OPTIONS]}
        class="min-w-36"
        onchange={(value) => {
          priority = value
          onreload()
        }}
      />
    </label>

    <label class="flex flex-col gap-1 text-[11px] text-[var(--text-3)]">
      Group by
      <Select
        id="issue-list-group-by"
        value={groupBy}
        options={groupOptions}
        class="min-w-32"
        onchange={changeGroup}
      />
    </label>

    <form
      class="flex items-end gap-2"
      onsubmit={(event) => {
        event.preventDefault()
        onreload()
      }}
    >
      <label class="flex flex-col gap-1 text-[11px] text-[var(--text-3)]">
        Search
        <input
          class={cn(inputClass, 'w-44 text-xs sm:w-56')}
          bind:value={search}
          placeholder="Title or description"
          autocomplete="off"
        />
      </label>
      <Button variant="secondary" type="submit" class="px-2.5 text-xs">
        <Search size={14} strokeWidth={1.6} aria-hidden="true" />
        Search
      </Button>
    </form>

    {#if hasFilters}
      <Button variant="ghost" class="px-2 text-xs" onclick={onclear}>Clear</Button>
    {/if}
  </div>

  <p class="text-[11px] text-[var(--text-3)] tnum">{issues.length} shown</p>
</div>

{#if error}
  <div class="mt-4 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">
    {error}
  </div>
{/if}

{#if statusError}
  <div
    class="mt-4 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
    role="status"
    aria-live="polite"
    data-status-error
  >
    {statusError}
  </div>
{/if}

{#if loading && issues.length === 0}
  <div class="mt-4 space-y-2" aria-hidden="true">
    {#each Array(4) as _}
      <div class="h-11 animate-pulse rounded-lg bg-[var(--surface-1)] motion-reduce:animate-none"></div>
    {/each}
  </div>
{:else if issues.length === 0}
  <div class="mt-4 grid place-items-center rounded-2xl border border-border bg-[var(--surface-1)] px-6 py-12 text-center">
    <h3 class="text-sm font-semibold">{hasFilters ? 'No issues match these filters' : 'No issues yet'}</h3>
    <p class="mt-1 max-w-sm text-xs leading-relaxed text-[var(--text-2)]">
      {hasFilters ? 'Try clearing the filters or searching for something else.' : 'Create the first issue, or let an agent create one through the API.'}
    </p>
    {#if hasFilters}
      <Button variant="secondary" class="mt-4 text-xs" onclick={onclear}>Clear filters</Button>
    {/if}
  </div>
{:else}
  <div class="mt-4">
    {#if !grouped}
      <IssueTable
        {projectRef}
        {issues}
        {epics}
        caption="Issues in this project"
        showHeaders
        {showEpicColumn}
        {showAgentColumn}
        {savingStatusIds}
        {onstatuschange}
      />
    {:else}
      <div class="space-y-5 sm:space-y-6">
        {#each groups as group, index (group.key)}
          {@const statusMeta = group.kind === 'status' ? ISSUE_STATUS_META[group.key as keyof typeof ISSUE_STATUS_META] : null}
          {@const pinned = group.kind === 'epic' && pinnedSet.has(group.key)}
          {@const collapsed = collapsedSet.has(group.key)}
          <section
            aria-labelledby={`issue-group-${index}`}
            data-group={group.key}
            data-collapsed={collapsed || undefined}
          >
            <div
              class={cn(
                'flex items-center gap-1.5 rounded-lg border border-border bg-[var(--surface-1)] px-2.5 py-1.5 sm:gap-2 sm:rounded-none sm:border-x-0 sm:border-t-0 sm:bg-transparent sm:px-0 sm:py-2',
                collapsed && 'sm:border-b-0',
              )}
            >
              <h3
                id={`issue-group-${index}`}
                class="min-w-0 flex-1 text-sm font-semibold text-foreground sm:flex-none sm:text-xs"
              >
                <button
                  type="button"
                  class="flex min-h-8 w-full min-w-0 cursor-pointer items-center gap-2 rounded-[6px] py-1 text-left transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none pointer-coarse:min-h-10 sm:w-auto"
                  aria-expanded={!collapsed}
                  aria-controls={`issue-group-body-${index}`}
                  data-group-toggle={group.key}
                  data-collapsed={collapsed || undefined}
                  onclick={() => toggleGroup(group)}
                >
                  <ChevronRight
                    size={14}
                    strokeWidth={1.7}
                    class={cn(
                      'shrink-0 text-[var(--text-3)] transition-transform duration-120 motion-reduce:transition-none',
                      !collapsed && 'rotate-90',
                    )}
                    aria-hidden="true"
                  />
                  {#if statusMeta}
                    {@const Icon = statusMeta.icon}
                    <Icon size={15} strokeWidth={1.7} style="color: {statusMeta.tone}" aria-hidden="true" />
                  {:else if group.kind === 'epic'}
                    <Layers size={15} strokeWidth={1.7} class="shrink-0 text-[var(--text-3)]" aria-hidden="true" />
                  {:else if group.kind === 'agent'}
                    <span class="size-1.5 shrink-0 rounded-full bg-agent" aria-hidden="true"></span>
                  {/if}
                  {#if group.kind === 'agent'}
                    <AgentChip agentId={group.key} class="h-6 min-w-0 text-[11px]" />
                  {:else}
                    <span class="line-clamp-2 min-w-0 sm:line-clamp-none">{group.label}</span>
                  {/if}
                </button>
              </h3>
              <span class="tnum shrink-0 rounded-full text-[11px] text-[var(--text-3)] sm:bg-white/[.06] sm:px-1.5 sm:py-0.5">
                {group.issues.length}
              </span>
              {#if group.kind === 'epic'}
                <button
                  type="button"
                  class={cn(
                    'ml-auto inline-grid size-6 shrink-0 cursor-pointer place-items-center rounded-[5px] text-[var(--text-3)] transition-colors hover:bg-[var(--surface-2)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [@media(pointer:coarse)]:size-10',
                    pinned && 'text-primary',
                  )}
                  aria-pressed={pinned}
                  aria-label={`${pinned ? 'Unpin' : 'Pin'} epic ${group.label}`}
                  data-pin-epic={group.key}
                  data-pinned={pinned}
                  onclick={() => togglePin(group.key)}
                >
                  <Pin
                    size={13}
                    strokeWidth={1.8}
                    fill={pinned ? 'currentColor' : 'none'}
                    aria-hidden="true"
                  />
                </button>
              {/if}
            </div>
            <div id={`issue-group-body-${index}`} hidden={collapsed} class="mt-1 sm:mt-0">
              <IssueTable
                {projectRef}
                issues={group.issues}
                {epics}
                caption={`${group.label} issues`}
                showHeaders={false}
                {showEpicColumn}
                {showAgentColumn}
                {savingStatusIds}
                {onstatuschange}
              />
            </div>
          </section>
        {/each}
      </div>
    {/if}
  </div>
{/if}
