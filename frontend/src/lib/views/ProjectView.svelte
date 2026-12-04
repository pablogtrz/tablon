<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte'
  import Pencil from '@lucide/svelte/icons/pencil'
  import Plus from '@lucide/svelte/icons/plus'
  import Trash2 from '@lucide/svelte/icons/trash-2'
  import Button from '$lib/components/tablon/Button.svelte'
  import ConfirmModal from '$lib/components/tablon/ConfirmModal.svelte'
  import EpicFormModal from '$lib/components/tablon/EpicFormModal.svelte'
  import EpicList from '$lib/components/tablon/EpicList.svelte'
  import IdChip from '$lib/components/tablon/IdChip.svelte'
  import IssueBoard from '$lib/components/tablon/IssueBoard.svelte'
  import IssueCreateModal from '$lib/components/tablon/IssueCreateModal.svelte'
  import IssueList from '$lib/components/tablon/IssueList.svelte'
  import ProjectLogo from '$lib/components/tablon/ProjectLogo.svelte'
  import ProjectSettingsModal from '$lib/components/tablon/ProjectSettingsModal.svelte'
  import ProjectStatusBadge from '$lib/components/tablon/ProjectStatusBadge.svelte'
  import { deleteProject, getProject, listAllIssues, listEpics, listIssues, updateIssueStatus } from '$lib/api'
  import { applyBoardMove } from '$lib/board'
  import { burstConfetti } from '$lib/confetti'
  import { subscribeProjectEvents } from '$lib/events'
  import type { ProjectEvent } from '$lib/events'
  import type { HiddenBoardStatus } from '$lib/board'
  import { isAbortError, messageOf } from '$lib/errors'
  import { relativeTime } from '$lib/format'
  import { patchIssueStatus } from '$lib/issue-status'
  import { setLiveState } from '$lib/live.svelte'
  import { patchProjectNav, removeProjectNav } from '$lib/project-nav.svelte'
  import { issuePath, epicPath, navigate } from '$lib/router.svelte'
  import type { Epic, Issue, IssueStatus, Project } from '$lib/types'

  let { projectRef }: { projectRef: string } = $props()

  let project = $state<Project | null>(null)
  let epics = $state<Epic[]>([])
  let issues = $state<Issue[]>([])
  let loading = $state(true)
  let error = $state('')
  let heading = $state<HTMLHeadingElement>()
  let focusPending = true

  const projectTabOrder = ['issues', 'board', 'epics'] as const
  type ProjectTab = (typeof projectTabOrder)[number]
  // A tab's data is refreshed on activation when it was never loaded, was marked stale by an
  // event while hidden, or was last synced more than a few seconds ago. Loaded data younger than
  // this is considered fresh, so quick tab round-trips skip the request entirely.
  const SYNC_FRESH_MS = 5_000

  let tab = $state<ProjectTab>('issues')
  let visited = $state<Record<ProjectTab, boolean>>({ issues: true, board: false, epics: false })
  let issuesLoading = $state(false)
  let issuesError = $state('')
  let issuesLoaded = $state(false)
  let issuesStale = $state(false)
  let issuesSyncedAt = 0

  let boardIssues = $state<Issue[]>([])
  let boardLoading = $state(false)
  let boardError = $state('')
  let boardTruncated = $state(false)
  let boardLoaded = $state(false)
  let boardStale = $state(false)
  let boardSyncedAt = 0
  let movingIssueIds = $state<string[]>([])
  let liveMessage = $state('')
  let eventTimer: ReturnType<typeof setTimeout> | null = null
  // Set when the document becomes visible again: the next SSE sync must reconcile even if the
  // last sync is still inside SYNC_FRESH_MS, because events may have been missed while hidden.
  let refreshOnNextSync = false

  let epicIssues = $state<Issue[]>([])
  let epicIssuesLoading = $state(false)
  let epicIssuesError = $state('')
  let epicIssuesTruncated = $state(false)
  let epicIssuesLoaded = $state(false)
  let epicIssuesStale = $state(false)
  let epicIssuesSyncedAt = 0

  let statusFilter = $state('')
  let priorityFilter = $state('')
  let search = $state('')
  let statusSavingIds = $state<string[]>([])
  let statusError = $state('')

  let loadAllController: AbortController | null = null
  let loadAllRequest = 0
  let issuesController: AbortController | null = null
  let issuesRequest = 0
  let issueStateRequest = 0
  let boardController: AbortController | null = null
  let boardRequest = 0
  let epicIssuesController: AbortController | null = null
  let epicIssuesRequest = 0
  let epicsController: AbortController | null = null
  let epicsRequest = 0

  let projectSettingsOpen = $state(false)
  let issueOpen = $state(false)
  let epicOpen = $state(false)

  let deleteProjectOpen = $state(false)
  let deleting = $state(false)
  let deleteError = $state('')

  const apiRef = $derived(project?.identifier ?? projectRef)

  $effect(() => {
    if (!focusPending || !heading) return
    focusPending = false
    heading.focus({ preventScroll: true })
  })

  async function loadAll() {
    loadAllController?.abort()
    const controller = new AbortController()
    loadAllController = controller
    const request = ++loadAllRequest
    const issueRequest = ++issueStateRequest
    loading = true
    error = ''
    try {
      const [loadedProject, loadedEpics, issuePage] = await Promise.all([
        getProject(projectRef, controller.signal),
        listEpics(projectRef, controller.signal),
        listIssues(projectRef, {
          status: statusFilter || undefined,
          priority: priorityFilter || undefined,
          q: search.trim() || undefined,
          limit: 100,
          sort: 'created_at',
          order: 'desc',
          signal: controller.signal,
        }),
      ])
      if (request !== loadAllRequest) return
      project = loadedProject
      epics = loadedEpics
      if (issueRequest === issueStateRequest) {
        issues = issuePage.items
        issuesLoaded = true
        issuesStale = false
        issuesSyncedAt = Date.now()
      }
    } catch (err) {
      if (isAbortError(err) || request !== loadAllRequest) return
      error = messageOf(err)
    } finally {
      if (request === loadAllRequest) loading = false
    }
  }

  function isFresh(syncedAt: number) {
    return syncedAt > 0 && Date.now() - syncedAt < SYNC_FRESH_MS
  }

  function syncedAtOf(next: ProjectTab) {
    if (next === 'board') return boardSyncedAt
    if (next === 'epics') return epicIssuesSyncedAt
    return issuesSyncedAt
  }

  function markStale(next: ProjectTab) {
    if (next === 'board') boardStale = true
    else if (next === 'epics') epicIssuesStale = true
    else issuesStale = true
  }

  /**
   * Load a tab's data. Silent loads never toggle the loading flag, clear rows or announce an
   * error: they reconcile behind the current UI. A failed silent load marks the tab stale so the
   * next activation retries with a visible load instead of leaving stale data forever.
   */
  async function loadIssues(opts: { silent?: boolean } = {}) {
    const silent = opts.silent === true
    issuesController?.abort()
    const controller = new AbortController()
    issuesController = controller
    const request = ++issuesRequest
    const issueRequest = ++issueStateRequest
    if (silent) {
      issuesLoading = false
    } else {
      issuesLoading = true
      issuesError = ''
    }
    try {
      const page = await listIssues(apiRef, {
        status: statusFilter || undefined,
        priority: priorityFilter || undefined,
        q: search.trim() || undefined,
        limit: 100,
        sort: 'created_at',
        order: 'desc',
        signal: controller.signal,
      })
      if (request !== issuesRequest || issueRequest !== issueStateRequest) return
      issues = page.items
      issuesError = ''
      issuesLoaded = true
      issuesStale = false
      issuesSyncedAt = Date.now()
    } catch (err) {
      if (isAbortError(err) || request !== issuesRequest || issueRequest !== issueStateRequest) return
      if (silent) issuesStale = true
      else issuesError = messageOf(err)
    } finally {
      if (!silent && request === issuesRequest) issuesLoading = false
    }
  }

  async function loadBoard(opts: { silent?: boolean } = {}) {
    const silent = opts.silent === true
    boardController?.abort()
    const controller = new AbortController()
    boardController = controller
    const request = ++boardRequest
    if (silent) {
      boardLoading = false
    } else {
      boardLoading = true
      boardError = ''
    }
    try {
      const result = await listAllIssues(apiRef, { signal: controller.signal })
      if (request !== boardRequest) return
      boardIssues = result.items
      boardTruncated = result.truncated
      boardError = ''
      boardLoaded = true
      boardStale = false
      boardSyncedAt = Date.now()
    } catch (err) {
      if (isAbortError(err) || request !== boardRequest) return
      if (silent) boardStale = true
      else boardError = messageOf(err)
    } finally {
      if (!silent && request === boardRequest) boardLoading = false
    }
  }

  async function loadEpicIssues(opts: { silent?: boolean } = {}) {
    const silent = opts.silent === true
    epicIssuesController?.abort()
    const controller = new AbortController()
    epicIssuesController = controller
    const request = ++epicIssuesRequest
    if (silent) {
      epicIssuesLoading = false
    } else {
      epicIssuesLoading = true
      epicIssuesError = ''
    }
    try {
      const result = await listAllIssues(apiRef, { signal: controller.signal })
      if (request !== epicIssuesRequest) return
      epicIssues = result.items
      epicIssuesTruncated = result.truncated
      epicIssuesError = ''
      epicIssuesLoaded = true
      epicIssuesStale = false
      epicIssuesSyncedAt = Date.now()
    } catch (err) {
      if (isAbortError(err) || request !== epicIssuesRequest) return
      if (silent) epicIssuesStale = true
      else epicIssuesError = messageOf(err)
    } finally {
      if (!silent && request === epicIssuesRequest) epicIssuesLoading = false
    }
  }

  /**
   * Refresh a tab only when it needs it: never loaded, marked stale, or older than the freshness
   * window. Already-loaded, fresh tabs perform no request. First activation is non-silent so the
   * existing skeleton still covers the initial load; later activations stay silent.
   */
  function refreshTab(next: ProjectTab, opts: { force?: boolean } = {}) {
    if (next === 'board') {
      if (opts.force || !boardLoaded || boardStale || !isFresh(boardSyncedAt)) {
        void loadBoard({ silent: boardLoaded })
      }
    } else if (next === 'epics') {
      if (opts.force || !epicIssuesLoaded || epicIssuesStale || !isFresh(epicIssuesSyncedAt)) {
        void loadEpicIssues({ silent: epicIssuesLoaded })
      }
    } else if (opts.force || !issuesLoaded || issuesStale || !isFresh(issuesSyncedAt)) {
      void loadIssues({ silent: issuesLoaded })
    }
  }

  async function moveBoardIssue(issue: Issue, status: IssueStatus): Promise<boolean> {
    if (movingIssueIds.includes(issue.id)) return false
    const previous = boardIssues
    const previousIssue = boardIssues.find((item) => item.id === issue.id) ?? issue
    const optimistic = applyBoardMove(boardIssues, issue.id, status)
    if (optimistic === previous) return true

    boardIssues = optimistic
    boardError = ''
    movingIssueIds = [...movingIssueIds, issue.id]
    try {
      const updated = await updateIssueStatus(issue.identifier, status)
      boardIssues = boardIssues.map((item) => (item.id === updated.id ? updated : item))
      if (status === 'done' && previousIssue.status !== 'done') {
        burstConfetti()
      }
      return true
    } catch (err) {
      boardIssues = boardIssues.map((item) => (item.id === issue.id ? previousIssue : item))
      boardError = messageOf(err)
      return false
    } finally {
      movingIssueIds = movingIssueIds.filter((id) => id !== issue.id)
    }
  }

  async function changeIssueStatus(issue: Issue, next: IssueStatus) {
    if (issue.status === next || statusSavingIds.includes(issue.id)) return
    const previousStatus = issue.status
    statusError = ''
    statusSavingIds = [...statusSavingIds, issue.id]
    issues = patchIssueStatus(issues, issue.id, next)
    boardIssues = patchIssueStatus(boardIssues, issue.id, next)
    epicIssues = patchIssueStatus(epicIssues, issue.id, next)

    try {
      const updated = await updateIssueStatus(issue.identifier, next)
      issues = issues.map((item) => (item.id === updated.id ? updated : item))
      boardIssues = boardIssues.map((item) => (item.id === updated.id ? updated : item))
      epicIssues = epicIssues.map((item) => (item.id === updated.id ? updated : item))
    } catch (err) {
      issues = patchIssueStatus(issues, issue.id, previousStatus)
      boardIssues = patchIssueStatus(boardIssues, issue.id, previousStatus)
      epicIssues = patchIssueStatus(epicIssues, issue.id, previousStatus)
      statusError = messageOf(err)
    } finally {
      statusSavingIds = statusSavingIds.filter((id) => id !== issue.id)
    }

    await tick()
    restoreStatusFocus(issue)
  }

  function restoreStatusFocus(issue: Issue) {
    const visible = (element: Element) => element.getClientRects().length > 0
    const target =
      [...document.querySelectorAll<HTMLSelectElement>(`[data-issue-id="${issue.id}"] select.status-select`)].find(
        visible,
      ) ??
      [...document.querySelectorAll<HTMLSelectElement>('select.status-select')].find(visible) ??
      document.getElementById('issue-list-group-by')
    target?.focus({ preventScroll: true })
  }

  function selectTab(next: ProjectTab) {
    if (tab === next) return
    tab = next
    visited[next] = true
    refreshTab(next)
  }

  function onTabKeydown(event: KeyboardEvent) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const current = projectTabOrder.indexOf(tab)
    let next = current
    if (event.key === 'ArrowRight') next = (current + 1) % projectTabOrder.length
    else if (event.key === 'ArrowLeft') next = (current - 1 + projectTabOrder.length) % projectTabOrder.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = projectTabOrder.length - 1
    const target = projectTabOrder[next]
    selectTab(target)
    document.getElementById(`project-tab-${target}`)?.focus()
  }

  function showHidden(status: HiddenBoardStatus) {
    statusFilter = status
    tab = 'issues'
    visited.issues = true
    void loadIssues({ silent: issuesLoaded })
    // The invoking button lives in the panel that just became hidden; move focus to the tab that
    // now owns the view instead of dropping it to the body.
    void tick().then(() => document.getElementById('project-tab-issues')?.focus())
  }

  function openBoardIssue(issue: Issue) {
    navigate(issuePath(apiRef, issue.identifier))
  }

  /**
   * SSE event or reconnect. Only the active tab is fetched, and always silently once it has rows.
   * Inactive tabs are marked stale and reconciled silently on their next activation, so events
   * cannot remount panels or flash skeletons. A reconnect is skipped when the active tab synced
   * inside SYNC_FRESH_MS, unless the document just became visible (events may have been missed).
   */
  function scheduleRefresh(trigger: 'sync' | 'event' = 'event') {
    if (eventTimer) clearTimeout(eventTimer)
    eventTimer = setTimeout(() => {
      eventTimer = null
      const active = tab
      for (const other of projectTabOrder) {
        if (other !== active) markStale(other)
      }
      if (trigger === 'sync') {
        if (refreshOnNextSync) {
          refreshOnNextSync = false
        } else if (isFresh(syncedAtOf(active))) {
          return
        }
      }
      refreshTab(active, { force: true })
    }, 150)
  }

  async function announceEvent(event: ProjectEvent) {
    if (typeof document !== 'undefined' && document.hidden) return
    const label = event.identifier ?? 'issue'
    let message = ''
    switch (event.type) {
      case 'issue.created':
        message = `Issue ${label} created`
        break
      case 'issue.updated':
        message = `Issue ${label} updated`
        break
      case 'issue.deleted':
        message = `Issue ${label} deleted`
        break
      case 'issue.claimed':
        message = `Issue ${label} claimed`
        break
      case 'issue.released':
        message = `Issue ${label} released`
        break
      case 'comment.created':
        message = `New comment on ${label}`
        break
      case 'comment.updated':
        message = `Comment updated on ${label}`
        break
      case 'comment.deleted':
        message = `Comment deleted on ${label}`
        break
    }
    if (!message) return
    liveMessage = ''
    await tick()
    liveMessage = message
  }

  $effect(() => {
    if (!project) return
    const dispose = subscribeProjectEvents(project.identifier, {
      onstatus: setLiveState,
      onsync: () => scheduleRefresh('sync'),
      onEvent: (event) => {
        void announceEvent(event)
        scheduleRefresh('event')
      },
    })
    return () => {
      dispose()
      setLiveState('idle')
      if (eventTimer) {
        clearTimeout(eventTimer)
        eventTimer = null
      }
    }
  })

  async function reloadEpics() {
    epicsController?.abort()
    const controller = new AbortController()
    epicsController = controller
    const request = ++epicsRequest
    try {
      const next = await listEpics(apiRef, controller.signal)
      if (request !== epicsRequest) return
      epics = next
    } catch (err) {
      if (isAbortError(err) || request !== epicsRequest) return
      error = messageOf(err)
    }
  }

  function openNewIssue() {
    issueOpen = true
  }

  function openNewEpic() {
    epicOpen = true
  }

  function openDeleteProject() {
    deleteError = ''
    deleteProjectOpen = true
  }

  function clearFilters() {
    statusFilter = ''
    priorityFilter = ''
    search = ''
    void loadIssues()
  }

  async function submitDeleteProject() {
    if (!project || deleting) return
    deleting = true
    deleteError = ''
    try {
      await deleteProject(project.identifier)
      removeProjectNav(project.id)
      navigate('/')
    } catch (err) {
      deleteError = messageOf(err)
    } finally {
      deleting = false
    }
  }

  function onIssueCreated(issue: Issue) {
    navigate(issuePath(apiRef, issue.identifier))
  }

  function onProjectSaved(updated: Project) {
    project = updated
    patchProjectNav(updated)
  }

  function onEpicSaved() {
    void reloadEpics()
    if (tab === 'epics') void loadEpicIssues({ silent: epicIssuesLoaded })
  }

  function openEpic(epic: Epic) {
    void navigate(epicPath(apiRef, epic.id))
  }

  onMount(() => {
    const onVisibility = () => {
      if (!document.hidden) refreshOnNextSync = true
    }
    document.addEventListener('visibilitychange', onVisibility)
    void loadAll()
    return () => document.removeEventListener('visibilitychange', onVisibility)
  })

  onDestroy(() => {
    loadAllController?.abort()
    issuesController?.abort()
    boardController?.abort()
    epicIssuesController?.abort()
    epicsController?.abort()
    if (eventTimer) {
      clearTimeout(eventTimer)
      eventTimer = null
    }
  })
</script>

<svelte:head>
  <title>{project?.name ?? 'Project'} · Tablon</title>
</svelte:head>

{#if loading && !project}
  <div class="space-y-5" aria-hidden="true">
    <div class="h-4 w-24 animate-pulse rounded bg-white/[.06] motion-reduce:animate-none"></div>
    <div class="flex gap-4">
      <div class="size-12 animate-pulse rounded-xl bg-white/[.06] motion-reduce:animate-none"></div>
      <div class="flex-1 space-y-2 py-1">
        <div class="h-5 w-56 animate-pulse rounded bg-white/[.06] motion-reduce:animate-none"></div>
        <div class="h-3 w-80 animate-pulse rounded bg-white/[.04] motion-reduce:animate-none"></div>
      </div>
    </div>
    <div class="h-10 w-64 animate-pulse rounded-xl bg-white/[.04] motion-reduce:animate-none"></div>
    <div class="h-72 animate-pulse rounded-2xl border border-border bg-[var(--surface-1)] motion-reduce:animate-none"></div>
  </div>
{:else if !project}
  <div class="glass mx-auto mt-10 max-w-lg rounded-2xl p-6 text-center">
    <h1 class="text-base font-semibold">Could not load this project</h1>
    <p class="mt-2 text-sm leading-relaxed text-[var(--text-2)]">{error || 'The project does not exist or the API is unavailable.'}</p>
    <div class="mt-5 flex justify-center gap-2">
      <Button variant="secondary" onclick={() => navigate('/')}>All projects</Button>
      <Button onclick={() => void loadAll()}>Retry</Button>
    </div>
  </div>
{:else}
  <div class="space-y-5">
    <a
      href="/"
      class="inline-flex items-center gap-1.5 rounded text-xs text-[var(--text-2)] outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      onclick={(event) => {
        event.preventDefault()
        navigate('/')
      }}
    >
      <svg viewBox="0 0 20 20" class="size-3.5" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
        <path d="M11.5 5 6.5 10l5 5" stroke-linecap="round" stroke-linejoin="round"></path>
      </svg>
      All projects
    </a>

    <header class="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
      <div class="flex min-w-0 gap-3.5 lg:flex-1">
        <ProjectLogo
          gradient={project.logo_gradient}
          from={project.logo_gradient_from}
          to={project.logo_gradient_to}
          angle={project.logo_gradient_angle}
          emoji={project.logo_emoji}
          name={project.name}
          size="lg"
        />
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <h1 bind:this={heading} class="truncate text-xl font-semibold tracking-[-.02em] outline-none" tabindex="-1" data-route-focus>{project.name}</h1>
            <IdChip identifier={project.identifier} />
            <ProjectStatusBadge status={project.status} />
          </div>
          <p class="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--text-2)]">
            {project.description || 'No description yet.'}
          </p>
          <p class="mt-1.5 text-[11px] text-[var(--text-3)]">Updated {relativeTime(project.updated_at)}</p>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2 lg:flex-nowrap lg:shrink-0">
        <Button variant="secondary" onclick={() => (projectSettingsOpen = true)}>
          <Pencil size={15} strokeWidth={1.6} aria-hidden="true" />
          Edit project
        </Button>
        <Button variant="ghost" class="text-destructive hover:text-destructive" onclick={openDeleteProject}>
          <Trash2 size={15} strokeWidth={1.6} aria-hidden="true" />
          Delete
        </Button>
        <Button onclick={tab === 'epics' ? openNewEpic : openNewIssue}>
          <Plus size={16} strokeWidth={1.6} aria-hidden="true" />
          {tab === 'epics' ? 'New epic' : 'New issue'}
        </Button>
      </div>
    </header>

    {#if error}
      <div class="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">
        {error}
      </div>
    {/if}

    <div class="inline-flex w-fit items-center gap-1 rounded-[10px] border border-border bg-[var(--surface-1)] p-1" role="tablist" aria-label="Project views">
      <button
        type="button"
        role="tab"
        id="project-tab-issues"
        aria-controls="project-panel-issues"
        onkeydown={onTabKeydown}
        aria-selected={tab === 'issues'}
        tabindex={tab === 'issues' ? 0 : -1}
        class="flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm transition-colors {tab === 'issues'
          ? 'bg-[var(--surface-2)] text-foreground'
          : 'text-[var(--text-2)] hover:bg-white/[.03] hover:text-foreground'} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onclick={() => selectTab('issues')}
      >
        <span class="size-1.5 rounded-full {tab === 'issues' ? 'bg-primary' : 'bg-transparent'}" aria-hidden="true"></span>
        Issues
        <span class="rounded-full bg-white/[.06] px-1.5 py-0.5 text-[10px] tnum text-[var(--text-3)]">{issues.length}</span>
      </button>
      <button
        type="button"
        role="tab"
        id="project-tab-board"
        aria-controls="project-panel-board"
        onkeydown={onTabKeydown}
        aria-selected={tab === 'board'}
        tabindex={tab === 'board' ? 0 : -1}
        class="flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm transition-colors {tab === 'board'
          ? 'bg-[var(--surface-2)] text-foreground'
          : 'text-[var(--text-2)] hover:bg-white/[.03] hover:text-foreground'} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onclick={() => selectTab('board')}
      >
        <span class="size-1.5 rounded-full {tab === 'board' ? 'bg-primary' : 'bg-transparent'}" aria-hidden="true"></span>
        Board
        {#if boardIssues.length > 0}
          <span class="rounded-full bg-white/[.06] px-1.5 py-0.5 text-[10px] tnum text-[var(--text-3)]">{boardIssues.length}</span>
        {/if}
      </button>
      <button
        type="button"
        role="tab"
        id="project-tab-epics"
        aria-controls="project-panel-epics"
        onkeydown={onTabKeydown}
        aria-selected={tab === 'epics'}
        tabindex={tab === 'epics' ? 0 : -1}
        class="flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm transition-colors {tab === 'epics'
          ? 'bg-[var(--surface-2)] text-foreground'
          : 'text-[var(--text-2)] hover:bg-white/[.03] hover:text-foreground'} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onclick={() => selectTab('epics')}
      >
        <span class="size-1.5 rounded-full {tab === 'epics' ? 'bg-primary' : 'bg-transparent'}" aria-hidden="true"></span>
        Epics
        <span class="rounded-full bg-white/[.06] px-1.5 py-0.5 text-[10px] tnum text-[var(--text-3)]">{epics.length}</span>
      </button>
    </div>

    <div
      id="project-panel-issues"
      role="tabpanel"
      aria-labelledby="project-tab-issues"
      hidden={tab !== 'issues'}
    >
      {#if visited.issues}
        <IssueList
          projectRef={apiRef}
          {issues}
          {epics}
          loading={issuesLoading}
          error={issuesError}
          {statusError}
          savingStatusIds={statusSavingIds}
          bind:status={statusFilter}
          bind:priority={priorityFilter}
          bind:search={search}
          onreload={() => void loadIssues()}
          onclear={clearFilters}
          onstatuschange={(issue, status) => void changeIssueStatus(issue, status)}
        />
      {/if}
    </div>

    <div
      id="project-panel-board"
      role="tabpanel"
      aria-labelledby="project-tab-board"
      hidden={tab !== 'board'}
    >
      {#if visited.board}
        {#if boardError}
          <div class="mb-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">
            {boardError}
          </div>
        {/if}
        {#if boardLoading && boardIssues.length === 0}
          <div class="grid gap-3 lg:grid-cols-4" aria-hidden="true">
            {#each Array(4) as _}
              <div class="h-72 animate-pulse rounded-2xl border border-border bg-[var(--surface-1)] motion-reduce:animate-none"></div>
            {/each}
          </div>
        {:else}
          <IssueBoard
            projectRef={apiRef}
            issues={boardIssues}
            {epics}
            movingIds={movingIssueIds}
            truncated={boardTruncated}
            onmove={moveBoardIssue}
            onhidden={showHidden}
            onopen={openBoardIssue}
          />
        {/if}
      {/if}
    </div>

    <div
      id="project-panel-epics"
      role="tabpanel"
      aria-labelledby="project-tab-epics"
      hidden={tab !== 'epics'}
    >
      {#if visited.epics}
        {#if epicIssuesError}
          <div class="mb-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">
            {epicIssuesError}
          </div>
        {/if}
        {#if epicIssuesTruncated}
          <p class="mb-3 rounded-lg border border-border bg-[var(--surface-1)] px-3 py-2 text-[11px] text-[var(--text-3)]">
            Showing task counts from the first 1,000 issues.
          </p>
        {/if}
        <EpicList
          projectRef={apiRef}
          {epics}
          issues={epicIssues}
          loading={false}
          statsLoading={epicIssuesLoading}
          onopen={openEpic}
        />
      {/if}
    </div>

    <p class="sr-only" role="status" aria-live="polite" data-project-live>{liveMessage}</p>
  </div>

  {#if project}
    <ProjectSettingsModal bind:open={projectSettingsOpen} {project} onsaved={onProjectSaved} />
    <IssueCreateModal bind:open={issueOpen} projectRef={apiRef} {epics} oncreated={onIssueCreated} />
    <EpicFormModal bind:open={epicOpen} projectRef={apiRef} onsaved={onEpicSaved} />

    <ConfirmModal
      bind:open={deleteProjectOpen}
      title="Delete project"
      description="This permanently deletes the project, its epics, issues and comments. The project identifier cannot be reused."
      confirmLabel="Delete project"
      requiredText={project.identifier}
      busy={deleting}
      error={deleteError}
      onconfirm={() => void submitDeleteProject()}
    />
  {/if}
{/if}
