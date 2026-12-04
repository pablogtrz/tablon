import { expect, test, type Page } from '@playwright/test'
import {
  createEpic,
  createIssue,
  createProject,
  deleteProject,
  setToken,
  type TestProject,
} from './helpers'

test.describe('list and board preferences', () => {
  let project: TestProject

  test.beforeEach(async ({ page, request }) => {
    project = await createProject(request, 'Preference project')
    await createIssue(request, project.id, 'Preference one', 'todo')
    await createIssue(request, project.id, 'Preference two', 'done')
    await setToken(page)
  })

  test.afterEach(async ({ request }) => {
    if (project) await deleteProject(request, project.id)
  })

  test('persists group by status across reloads', async ({ page }) => {
    await page.goto(`/projects/${project.identifier}`)
    await page.getByLabel('Group by').selectOption('status')
    await expect(page.getByRole('heading', { name: 'Todo' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Done' })).toBeVisible()

    await page.reload()
    await expect(page.getByLabel('Group by')).toHaveValue('status')
    await expect(page.getByRole('heading', { name: 'Todo' })).toBeVisible()
  })

  test('shows the optional backlog column and remembers it', async ({ page }) => {
    await page.goto(`/projects/${project.identifier}`)
    await page.getByRole('tab', { name: /Board/ }).click()

    const toggle = page.getByLabel('Show Backlog column')
    await expect(toggle).not.toBeChecked()
    await toggle.check()
    await expect(page.locator('[data-column-status="backlog"]')).toBeVisible()

    await page.reload()
    await page.getByRole('tab', { name: /Board/ }).click()
    await expect(page.getByLabel('Show Backlog column')).toBeChecked()
    await expect(page.locator('[data-column-status="backlog"]')).toBeVisible()
  })

  test('previews ten Done cards and expands or collapses them', async ({ page, request }) => {
    for (let index = 1; index <= 11; index += 1) {
      await createIssue(request, project.id, `Done ${index}`, 'done')
    }

    await page.goto(`/projects/${project.identifier}`)
    await page.getByRole('tab', { name: /Board/ }).click()

    const done = page.locator('[data-column-status="done"]')
    await expect(done.locator('[data-issue-id]')).toHaveCount(10)
    await done.getByRole('button', { name: 'See all 12' }).click()
    await expect(done.locator('[data-issue-id]')).toHaveCount(12)
    await done.getByRole('button', { name: 'Show less' }).click()
    await expect(done.locator('[data-issue-id]')).toHaveCount(10)
  })

  test('moves across project tabs with the keyboard', async ({ page }) => {
    await page.goto(`/projects/${project.identifier}`)

    const issues = page.getByRole('tab', { name: /Issues/ })
    const board = page.getByRole('tab', { name: /Board/ })
    const epics = page.getByRole('tab', { name: /Epics/ })

    await issues.focus()
    await issues.press('ArrowRight')
    await expect(board).toBeFocused()
    await expect(board).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'project-tab-board')

    await board.press('End')
    await expect(epics).toBeFocused()
    await expect(epics).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'project-tab-epics')
  })
})

test.describe('status cell sizing', () => {
  let project: TestProject
  const statuses = ['backlog', 'todo', 'in-progress', 'in-review', 'done', 'canceled'] as const

  test.beforeEach(async ({ page, request }) => {
    project = await createProject(request, 'Status sizing project')
    for (const status of statuses) {
      await createIssue(request, project.id, `Status ${status}`, status)
    }
    await setToken(page)
  })

  test.afterEach(async ({ request }) => {
    if (project) await deleteProject(request, project.id)
  })

  async function readBadges(page: Page) {
    return page
      .locator('table [data-status-cell], ul [data-status-cell]')
      .evaluateAll((nodes) =>
        nodes
          .filter((node) => node.getBoundingClientRect().width > 0)
          .map((node) => {
            const select = node.querySelector('select')
            const labelNode = select
              ? node.querySelector('selectedcontent .select-option-label')
              : node.querySelector('span:last-child')
            return {
              label: select
                ? (select.selectedOptions[0]?.textContent?.trim() ?? '')
                : (node.textContent?.trim() ?? ''),
              width: node.getBoundingClientRect().width,
              cell: node.closest('td')?.getBoundingClientRect().width ?? null,
              clipped: labelNode ? labelNode.scrollWidth > labelNode.clientWidth + 1 : false,
            }
          }),
      )
  }

  function expectMatchingBadges(page: Page, context: string) {
    // The project view re-renders on resize, so poll until the DOM settles.
    return expect
      .poll(
        async () => {
          const badges = await readBadges(page)
          if (badges.length !== statuses.length) return `count ${badges.length}`
          const [first] = badges
          for (const badge of badges) {
            if (Math.abs(badge.width - first.width) > 0.5) return `${badge.label} width ${badge.width}`
            if (badge.clipped) return `${badge.label} clipped`
            if (badge.cell !== null && badge.cell - badge.width < 24) {
              return `${badge.label} fills its ${badge.cell}px cell`
            }
          }
          if (!badges.some((badge) => badge.label === 'In Progress')) return 'missing In Progress'
          return 'ok'
        },
        { message: context, timeout: 10_000 },
      )
      .toBe('ok')
  }

  test('renders every status at one fixed width without stretching or clipping', async ({ page }) => {
    await page.goto(`/projects/${project.identifier}`)
    await expect(page.getByRole('region', { name: 'Issues in this project' })).toBeVisible()

    for (const width of [360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await expectMatchingBadges(page, `at ${width}px`)

      const overflow = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }))
      expect(overflow.scroll, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(overflow.client + 1)
    }

    await page.setViewportSize({ width: 1024, height: 900 })
    await page.getByLabel('Group by').selectOption('status')
    await expect(page.getByRole('heading', { name: 'In Progress' })).toBeVisible()
    await expectMatchingBadges(page, 'grouped by status')
  })
})

test.describe('epic detail', () => {
  let project: TestProject

  test.beforeEach(async ({ page, request }) => {
    project = await createProject(request, 'Epic project')
    await setToken(page)
  })

  test.afterEach(async ({ request }) => {
    if (project) await deleteProject(request, project.id)
  })

  test('opens an epic card into a Markdown detail view with its tasks', async ({ page, request }) => {
    const epic = await createEpic(request, project.id, 'Epic launch', '**Ship** the thing')
    await createIssue(request, project.id, 'Epic task', 'in-progress', epic.id)

    await page.goto(`/projects/${project.identifier}`)
    await page.getByRole('tab', { name: /Epics/ }).click()
    await page.getByRole('link', { name: 'Epic launch' }).click()

    await expect(page).toHaveURL(new RegExp(`/epics/${epic.id}$`))
    await expect(page.getByRole('heading', { name: 'Epic launch' })).toBeVisible()
    await expect(page.getByText('Ship', { exact: true })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Epic task' }).first()).toBeVisible()
  })
})
