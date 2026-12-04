import { expect, test, type Page } from '@playwright/test'
import {
  createIssue,
  createProject,
  deleteProject,
  setToken,
  type TestIssue,
  type TestProject,
} from './helpers'

test.describe('status update from the list', () => {
  let project: TestProject
  let issue: TestIssue

  test.beforeEach(async ({ page, request }) => {
    project = await createProject(request, 'List status project')
    issue = await createIssue(request, project.id, 'Status target', 'todo')
    await createIssue(request, project.id, 'Already done', 'done')
    await setToken(page)
  })

  test.afterEach(async ({ request }) => {
    if (project) await deleteProject(request, project.id)
  })

  function pill(page: Page) {
    // The table and the stacked mobile list both render a select; only one is
    // visible at a given breakpoint.
    return page.locator(`select.status-select[aria-label="Status for ${issue.identifier}"]:visible`)
  }

  async function expectNoOverflow(page: Page, width: number) {
    const metrics = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }))
    expect(metrics.scroll, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(metrics.client + 1)
  }

  test('saves a status from the ungrouped list and persists on reload', async ({ page }) => {
    await page.goto(`/projects/${project.identifier}`)
    const url = page.url()

    const control = pill(page)
    await expect(control).toHaveValue('todo')

    await control.selectOption('done')
    await expect(control).toHaveValue('done')
    await expect(page).toHaveURL(url)

    await page.reload()
    await expect(pill(page)).toHaveValue('done')
  })

  test('moves the row between status groups and keeps focus on the same issue', async ({ page }) => {
    await page.goto(`/projects/${project.identifier}`)
    await page.getByLabel('Group by').selectOption('status')

    const control = pill(page)
    await control.selectOption('done')

    const doneGroup = page.locator('section', { has: page.getByRole('heading', { name: 'Done' }) })
    await expect(doneGroup.locator(`tr[data-issue-id="${issue.id}"]`)).toHaveCount(1)
    await expect(pill(page)).toHaveValue('done')
    await expect(pill(page)).toBeFocused()

    await page.reload()
    await page.getByLabel('Group by').selectOption('status')
    await expect(
      page
        .locator('section', { has: page.getByRole('heading', { name: 'Done' }) })
        .locator(`tr[data-issue-id="${issue.id}"]`),
    ).toHaveCount(1)
  })

  test('changes status from the keyboard and never navigates the row', async ({ page }) => {
    await page.goto(`/projects/${project.identifier}`)
    const url = page.url()
    const control = pill(page)

    const readState = () =>
      control.evaluate((el: HTMLSelectElement) => {
        let open = false
        try {
          open = el.matches(':open')
        } catch {
          open = false
        }
        return { open, value: el.value, active: document.activeElement?.tagName ?? '' }
      })

    const waitForPicker = () =>
      expect.poll(async () => (await readState()).open).toBe(true)

    await control.focus()
    await expect(control).toBeFocused()

    // Escape on a closed control keeps the value and focus.
    await page.keyboard.press('Escape')
    await expect(control).toHaveValue('todo')
    await expect(control).toBeFocused()

    // Keyboard models differ: base-select opens on ArrowDown, Firefox commits
    // on ArrowDown, WebKit opens on Enter. Drive whatever this browser does.
    // Native pickers keep focus inside the listbox, so use page-level keys.
    await page.keyboard.press('ArrowDown')
    await page.waitForTimeout(250)

    const state = await readState()
    if (state.value === 'todo' && state.open) {
      await expect.poll(async () => (await readState()).active).toBe('OPTION')
      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('Enter')
    } else if (state.value === 'todo') {
      // WebKit: Enter opens the picker, Escape cancels it.
      await page.keyboard.press('Enter')
      await waitForPicker()
      await page.keyboard.press('Escape')
      await expect(control).toHaveValue('todo')
      await expect(control).toBeFocused()

      await page.keyboard.press('Enter')
      await waitForPicker()
      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('Enter')
    }

    await expect(control).toHaveValue('in-progress')
    await expect(control).toBeFocused()
    await expect(page).toHaveURL(url)

    await page.reload()
    await expect(pill(page)).toHaveValue('in-progress')
  })

  test('reverts and announces politely when the update fails', async ({ page }) => {
    await page.route('**/api/v1/issues/*/status', (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'internal', message: 'Could not update status' } }),
      }),
    )

    await page.goto(`/projects/${project.identifier}`)
    const control = pill(page)
    await control.selectOption('done')

    const error = page.locator('[data-status-error]')
    await expect(error).toBeVisible()
    await expect(error).toHaveAttribute('role', 'status')
    await expect(error).toContainText('Could not update status')
    await expect(control).toHaveValue('todo')
    await expect(control).toBeFocused()
  })

  test('locks the pill while a save is in flight so a second change cannot desync', async ({ page }) => {
    let patches = 0
    await page.route('**/api/v1/issues/*/status', async (route) => {
      patches += 1
      await new Promise((resolve) => setTimeout(resolve, 600))
      await route.continue()
    })

    await page.goto(`/projects/${project.identifier}`)
    const control = pill(page)
    await expect(control).toHaveValue('todo')

    await control.selectOption('done')
    // The optimistic pill is disabled until the request settles, so the dropped
    // second change can never leave the select showing a status the API rejected.
    await expect(control).toBeDisabled()
    await expect(control.selectOption('in-progress', { timeout: 200 })).rejects.toThrow()
    await expect(control).toHaveValue('done')
    await expect(control).toBeEnabled()
    await expect(control).toHaveValue('done')
    await expect(control).toBeFocused()
    expect(patches).toBe(1)

    await page.reload()
    await expect(pill(page)).toHaveValue('done')
  })

  test('keeps the pill at one width and the page overflow-free from 360 to 1440', async ({ page }) => {
    await page.goto(`/projects/${project.identifier}`)

    for (const width of [360, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await expect(pill(page)).toBeVisible()
      const box = await pill(page).boundingBox()
      expect(box?.width ?? 0, `pill width at ${width}px`).toBeCloseTo(104, 0)
      await expectNoOverflow(page, width)
    }

    await page.setViewportSize({ width: 360, height: 900 })
    const url = page.url()
    await pill(page).selectOption('done')
    await expect(pill(page)).toHaveValue('done')
    await expect(page).toHaveURL(url)
    await expectNoOverflow(page, 360)
  })
})
