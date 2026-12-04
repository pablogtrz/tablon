import { expect, test, type Page } from '@playwright/test'
import {
  createEpic,
  createIssue,
  createProject,
  deleteProject,
  setToken,
  type TestEpic,
  type TestProject,
} from './helpers'

interface SkeletonWindow {
  __skeleton?: { count: number }
  __skeletonObserver?: MutationObserver
  __row?: Element | null
  __setDocumentHidden?: (value: boolean) => void
}

const statuses = ['todo', 'in-progress', 'in-review', 'done'] as const

/**
 * Count `/issues` GETs served with `limit=100` (the list tab). Board and Epics load the same
 * endpoint with `limit=200`, so this isolates list refreshes from the other tabs.
 */
function trackListRequests(page: Page, project: TestProject): URL[] {
  const requests: URL[] = []
  page.on('request', (request) => {
    if (request.method() !== 'GET') return
    const url = new URL(request.url())
    if (url.pathname !== `/api/v1/projects/${project.identifier}/issues`) return
    if (url.searchParams.get('limit') !== '100') return
    requests.push(url)
  })
  return requests
}

/** Watch for any skeleton appearing in the given panel, even transiently. */
async function watchSkeletonFlash(page: Page, panelSelector: string) {
  await page.evaluate((selector) => {
    const win = window as unknown as SkeletonWindow
    const state = { count: 0 }
    win.__skeleton = state
    const scan = () => {
      if (document.querySelector(`${selector} .animate-pulse`)) state.count += 1
    }
    scan()
    const root = document.querySelector(selector)
    if (!root) return
    const observer = new MutationObserver(scan)
    observer.observe(root, { childList: true, subtree: true, attributes: true })
    win.__skeletonObserver = observer
  }, panelSelector)
}

async function skeletonFlashes(page: Page) {
  return page.evaluate(() => (window as unknown as SkeletonWindow).__skeleton?.count ?? -1)
}

async function tagListRow(page: Page) {
  await page.evaluate(() => {
    const win = window as unknown as SkeletonWindow
    win.__row = document.querySelector('#project-panel-issues [data-issue-id]')
  })
}

async function taggedRowConnected(page: Page) {
  return page.evaluate(() => (window as unknown as SkeletonWindow).__row?.isConnected === true)
}

/**
 * Emulate a browser tab becoming hidden and visible again. `document.hidden` is read-only, so the
 * test installs a configurable override before the app boots.
 */
async function installVisibilityControl(page: Page) {
  await page.addInitScript(() => {
    let hidden = false
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (hidden ? 'hidden' : 'visible'),
    })
    ;(window as unknown as SkeletonWindow).__setDocumentHidden = (value: boolean) => {
      hidden = value
      document.dispatchEvent(new Event('visibilitychange'))
    }
  })
}

async function setDocumentHidden(page: Page, value: boolean) {
  await page.evaluate((hidden) => {
    ;(window as unknown as SkeletonWindow).__setDocumentHidden?.(hidden)
  }, value)
}

async function expectNoOverflow(page: Page, width: number) {
  // Matches layout.spec.ts: compare against the visual viewport, not the scrollbar-reduced
  // client width. The list-specific specs already cover client-width overflow in the list.
  const metrics = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: window.innerWidth,
  }))
  expect(metrics.scroll, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(metrics.client + 1)
}

test.describe('project tab state', () => {
  let project: TestProject
  let alpha: TestEpic
  let beta: TestEpic

  test.beforeEach(async ({ page, request }) => {
    project = await createProject(request, 'Tab state project')
    alpha = await createEpic(request, project.id, 'Alpha')
    beta = await createEpic(request, project.id, 'Beta')
    let index = 0
    for (const status of statuses) {
      for (let count = 0; count < 6; count += 1) {
        // Give the first two issues of every status an epic so pinning has groups to reorder.
        const epicId = count === 0 ? alpha.id : count === 1 ? beta.id : undefined
        await createIssue(request, project.id, `${status} issue ${count}`, status, epicId, `${index} `.repeat(2))
        index += 1
      }
    }
    await createIssue(request, project.id, 'backlog issue', 'backlog')
    await setToken(page)
  })

  test.afterEach(async ({ request }) => {
    if (project) await deleteProject(request, project.id)
  })

  test('keeps grouping, rows, scroll and focus without refetching or skeletons', async ({ page }) => {
    const listRequests = trackListRequests(page, project)
    await page.goto(`/projects/${project.identifier}`)
    await expect(page.getByRole('region', { name: 'Issues in this project' })).toBeVisible()
    await expect.poll(() => listRequests.length).toBe(1)

    await page.getByLabel('Group by').selectOption('status')
    await expect(page.getByRole('heading', { name: 'Todo' }).first()).toBeVisible()
    await tagListRow(page)
    await watchSkeletonFlash(page, '#project-panel-issues')

    // Focus stays on the selected tab, not lost to body or trapped in a hidden panel.
    await page.getByRole('tab', { name: /Issues/ }).focus()
    await page.getByRole('tab', { name: /Board/ }).click()
    await page.getByRole('tab', { name: /Issues/ }).click()
    await expect(page.getByRole('tab', { name: /Issues/ })).toBeFocused()
    await expect(page.locator('#project-panel-issues')).toHaveAttribute('aria-labelledby', 'project-tab-issues')

    // Switch with synthetic clicks so the tab bar does not scroll itself back into view.
    await page.evaluate(() => window.scrollTo({ top: 200, behavior: 'instant' }))
    const scrollBefore = await page.evaluate(() => window.scrollY)
    expect(scrollBefore).toBeGreaterThanOrEqual(199)
    await page.getByRole('tab', { name: /Board/ }).dispatchEvent('click')
    await expect(page.getByRole('region', { name: 'Issue board' })).toBeVisible()
    await page.getByRole('tab', { name: /Issues/ }).dispatchEvent('click')
    await expect(page.locator('#project-panel-issues')).toBeVisible()

    // Already-loaded, fresh tab: no extra list request.
    expect(listRequests.length).toBe(1)
    await expect(page.getByLabel('Group by')).toHaveValue('status')
    expect(await taggedRowConnected(page)).toBe(true)
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThanOrEqual(199)
    expect(await skeletonFlashes(page)).toBe(0)
    await expect(page.locator('#project-panel-issues .animate-pulse')).toHaveCount(0)

    // Pins survive a round-trip through the other tabs too.
    await page.getByLabel('Group by').selectOption('epic')
    await expect(page.locator('h3[id^="issue-group-"]').first()).toBeVisible()
    const pin = page.locator(`[data-pin-epic="${alpha.id}"]`)
    await pin.click()
    await expect(pin).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('h3[id^="issue-group-"]').first()).toHaveText('Alpha')

    await page.getByRole('tab', { name: /Board/ }).click()
    await expect(page.getByRole('region', { name: 'Issue board' })).toBeVisible()
    await page.getByRole('tab', { name: /Epics/ }).click()
    await expect(page.getByRole('link', { name: 'Alpha' })).toBeVisible()
    await page.getByRole('tab', { name: /Issues/ }).click()

    await expect(page.getByLabel('Group by')).toHaveValue('epic')
    await expect(page.locator(`[data-pin-epic="${alpha.id}"]`)).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('h3[id^="issue-group-"]').first()).toHaveText('Alpha')
    expect(await skeletonFlashes(page)).toBe(0)
  })

  test('refocusing the browser tab reconciles silently and keeps the visible UI', async ({ page }) => {
    await installVisibilityControl(page)
    const listRequests = trackListRequests(page, project)
    await page.goto(`/projects/${project.identifier}`)
    await expect(page.getByRole('region', { name: 'Issues in this project' })).toBeVisible()
    await expect.poll(() => listRequests.length).toBe(1)

    await page.getByLabel('Group by').selectOption('status')
    await expect(page.getByRole('heading', { name: 'Todo' }).first()).toBeVisible()
    await tagListRow(page)
    await page.evaluate(() => window.scrollTo({ top: 200, behavior: 'instant' }))
    await watchSkeletonFlash(page, '#project-panel-issues')

    await setDocumentHidden(page, true)
    // Created while hidden: the abort of the SSE stream means no live event reaches the page.
    await createIssue(page.request, project.id, 'Missed while hidden', 'todo')
    await page.waitForTimeout(150)
    await setDocumentHidden(page, false)

    await expect(page.getByRole('link', { name: 'Missed while hidden' })).toBeVisible({ timeout: 8_000 })
    await expect.poll(() => listRequests.length).toBeGreaterThanOrEqual(2)
    await expect(page.getByLabel('Group by')).toHaveValue('status')
    expect(await taggedRowConnected(page)).toBe(true)
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThanOrEqual(199)
    expect(await skeletonFlashes(page)).toBe(0)
    await expect(page.locator('#project-panel-issues .animate-pulse')).toHaveCount(0)

    // The existing row node survived the background sync; no remount.
    const rowCount = await page.locator('#project-panel-issues [data-issue-id]').count()
    expect(rowCount).toBeGreaterThan(0)
  })

  test('applies a live SSE change visibly without a skeleton', async ({ page, request }) => {
    await page.goto(`/projects/${project.identifier}`)
    await expect(page.getByRole('region', { name: 'Issues in this project' })).toBeVisible()
    await page.getByLabel('Group by').selectOption('status')
    await expect(page.getByRole('heading', { name: 'Todo' }).first()).toBeVisible()
    await tagListRow(page)
    await page.evaluate(() => window.scrollTo({ top: 200, behavior: 'instant' }))
    await watchSkeletonFlash(page, '#project-panel-issues')

    await createIssue(request, project.id, 'Live issue', 'in-progress')

    await expect(page.getByRole('link', { name: 'Live issue' })).toBeVisible({ timeout: 8_000 })
    await expect(page.getByRole('heading', { name: 'In Progress' })).toBeVisible()
    expect(await taggedRowConnected(page)).toBe(true)
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThanOrEqual(199)
    expect(await skeletonFlashes(page)).toBe(0)
  })

  test('moves focus to the Issues tab when the board opens a hidden filter', async ({ page }) => {
    await page.goto(`/projects/${project.identifier}`)
    await page.getByRole('tab', { name: /Board/ }).click()
    await expect(page.getByRole('region', { name: 'Issue board' })).toBeVisible()

    await page.getByRole('button', { name: 'View backlog' }).click()
    await expect(page.getByRole('tab', { name: /Issues/ })).toBeFocused()
    await expect(page.locator('#project-panel-issues')).toBeVisible()
    await expect(page.getByRole('link', { name: 'backlog issue' }).first()).toBeVisible()
  })

  test('preserves tab state and layout from 360 to 1440', async ({ page }) => {
    for (const width of [360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(`/projects/${project.identifier}`)
      await expect(page.getByLabel('Group by')).toBeVisible()
      await expect(page.locator('#project-panel-issues [data-issue-id]').first()).toBeAttached()
      await page.getByLabel('Group by').selectOption('status')
      await expect(page.getByRole('heading', { name: 'Todo' }).first()).toBeVisible()
      await tagListRow(page)
      await watchSkeletonFlash(page, '#project-panel-issues')

      await page.getByRole('tab', { name: /Board/ }).click()
      await expect(page.getByRole('region', { name: 'Issue board' })).toBeVisible()
      await expectNoOverflow(page, width)

      await page.getByRole('tab', { name: /Issues/ }).click()
      await expect(page.getByLabel('Group by')).toBeVisible()
      await expect(page.getByLabel('Group by')).toHaveValue('status')
      expect(await taggedRowConnected(page), `row identity at ${width}px`).toBe(true)
      expect(await skeletonFlashes(page), `skeleton at ${width}px`).toBe(0)
      await expect(page.locator('#project-panel-issues .animate-pulse')).toHaveCount(0)
      await expectNoOverflow(page, width)
    }
  })
})
