import { expect, test, type Page } from '@playwright/test'
import {
  createEpic,
  createIssue,
  createProject,
  deleteProject,
  setToken,
  type TestEpic,
  type TestIssue,
  type TestProject,
} from './helpers'

function collapsedKey(project: TestProject, groupBy: string) {
  return `tablon.list.collapsedGroups.${project.identifier}.${groupBy}`
}

function groupToggle(page: Page, key: string) {
  return page.locator(`[data-group-toggle="${key}"]`)
}

function groupSection(page: Page, key: string) {
  return page.locator(`section[data-group="${key}"]`)
}

function groupHeadings(page: Page) {
  return page.locator('h3[id^="issue-group-"]')
}

async function groupBy(page: Page, mode: string) {
  await page.getByLabel('Group by').selectOption(mode)
  await expect(groupHeadings(page).first()).toBeVisible()
}

async function expectNoOverflow(page: Page, width: number) {
  const metrics = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }))
  expect(metrics.scroll, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(
    metrics.client + 1,
  )
}

test.describe('collapsible grouped list groups', () => {
  let project: TestProject
  let alpha: TestEpic
  let beta: TestEpic
  let gamma: TestEpic
  let alphaIssue: TestIssue
  let betaIssue: TestIssue
  let gammaIssue: TestIssue

  test.beforeEach(async ({ page, request }) => {
    project = await createProject(request, 'Collapse project')
    alpha = await createEpic(request, project.id, 'Alpha')
    beta = await createEpic(request, project.id, 'Beta')
    gamma = await createEpic(request, project.id, 'Gamma')
    alphaIssue = await createIssue(request, project.id, 'Alpha issue', 'todo', alpha.id, '', 'agent-a')
    betaIssue = await createIssue(request, project.id, 'Beta issue', 'done', beta.id, '', 'agent-b')
    gammaIssue = await createIssue(request, project.id, 'Gamma issue', 'todo', gamma.id)
    await createIssue(request, project.id, 'Loose issue', 'done', undefined, '', 'agent-a')
    await setToken(page)
  })

  test.afterEach(async ({ request }) => {
    if (project) await deleteProject(request, project.id)
  })

  test('toggles a status group by click and keeps heading and count visible', async ({ page }) => {
    await page.goto(`/projects/${project.identifier}`)
    await groupBy(page, 'status')
    const url = page.url()

    const toggle = groupToggle(page, 'todo')
    const section = groupSection(page, 'todo')
    const heading = page.getByRole('heading', { name: 'Todo' })
    const count = section.locator('span.tnum')
    const row = section.locator(`tr[data-issue-id="${alphaIssue.id}"]`)

    await expect(heading).toBeVisible()
    await expect(count).toHaveText('2')
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(toggle).toHaveAttribute('aria-controls', /^issue-group-body-\d+$/)
    const bodyId = await toggle.getAttribute('aria-controls')
    const body = page.locator(`[id="${bodyId}"]`)
    await expect(body).toBeVisible()
    await expect(row).toBeVisible()
    await expect(section).not.toHaveAttribute('data-collapsed')

    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(toggle).toHaveAttribute('data-collapsed', 'true')
    await expect(section).toHaveAttribute('data-collapsed', 'true')
    await expect(body).toHaveAttribute('hidden', '')
    await expect(body).toBeHidden()
    await expect(row).toBeHidden()
    await expect(heading).toBeVisible()
    await expect(count).toHaveText('2')
    await expect(page).toHaveURL(url)

    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(section).not.toHaveAttribute('data-collapsed')
    await expect(body).not.toHaveAttribute('hidden')
    await expect(row).toBeVisible()
  })

  test('collapses agent groups with the agent chip inside the heading', async ({ page }) => {
    await page.goto(`/projects/${project.identifier}`)
    await groupBy(page, 'agent')

    const toggle = groupToggle(page, 'agent-a')
    const section = groupSection(page, 'agent-a')
    await expect(section.locator(`tr[data-issue-id="${alphaIssue.id}"]`)).toBeVisible()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')

    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(section.locator(`tr[data-issue-id="${alphaIssue.id}"]`)).toBeHidden()
    await expect(section.locator('span.tnum')).toHaveText('2')
    await expect(section.locator('h3[id^="issue-group-"]')).toContainText('agent-a')
  })

  test('toggles with Enter and Space and keeps focus on the toggle', async ({ page }) => {
    await page.goto(`/projects/${project.identifier}`)
    await groupBy(page, 'status')

    const toggle = groupToggle(page, 'todo')
    await toggle.focus()
    await expect(toggle).toBeFocused()

    await page.keyboard.press('Enter')
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(toggle).toBeFocused()

    await page.keyboard.press('Space')
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(toggle).toBeFocused()
  })

  test('persists collapsed and expanded state per project and grouping mode', async ({ page }) => {
    await page.goto(`/projects/${project.identifier}`)
    await groupBy(page, 'status')

    await groupToggle(page, 'todo').click()
    await expect(groupToggle(page, 'todo')).toHaveAttribute('aria-expanded', 'false')
    const stored = await page.evaluate((key) => window.localStorage.getItem(key), collapsedKey(project, 'status'))
    expect(JSON.parse(stored ?? '[]')).toEqual(['todo'])

    await page.reload()
    await expect(page.getByLabel('Group by')).toHaveValue('status')
    await expect(groupToggle(page, 'todo')).toHaveAttribute('aria-expanded', 'false')
    await expect(groupSection(page, 'todo').locator(`tr[data-issue-id="${alphaIssue.id}"]`)).toBeHidden()
    await expect(groupToggle(page, 'done')).toHaveAttribute('aria-expanded', 'true')

    await groupToggle(page, 'todo').click()
    await expect(groupToggle(page, 'todo')).toHaveAttribute('aria-expanded', 'true')
    await page.reload()
    await expect(page.getByLabel('Group by')).toHaveValue('status')
    await expect(groupToggle(page, 'todo')).toHaveAttribute('aria-expanded', 'true')
    await expect(groupSection(page, 'todo').locator(`tr[data-issue-id="${alphaIssue.id}"]`)).toBeVisible()
  })

  test('scopes collapse state by grouping mode and by project', async ({ page, request }) => {
    const other = await createProject(request, 'Collapse isolation project')
    try {
      await createIssue(request, other.id, 'Other issue', 'todo')

      await page.goto(`/projects/${project.identifier}`)
      await groupBy(page, 'status')
      await groupToggle(page, 'todo').click()
      await expect(groupToggle(page, 'todo')).toHaveAttribute('aria-expanded', 'false')

      await groupBy(page, 'epic')
      for (const key of [alpha.id, beta.id, gamma.id, 'no-epic']) {
        await expect(groupToggle(page, key)).toHaveAttribute('aria-expanded', 'true')
      }
      await groupToggle(page, gamma.id).click()
      await expect(groupToggle(page, gamma.id)).toHaveAttribute('aria-expanded', 'false')

      await groupBy(page, 'status')
      await expect(groupToggle(page, 'todo')).toHaveAttribute('aria-expanded', 'false')
      await expect(groupToggle(page, 'done')).toHaveAttribute('aria-expanded', 'true')

      await groupBy(page, 'epic')
      await expect(groupToggle(page, gamma.id)).toHaveAttribute('aria-expanded', 'false')
      await expect(groupToggle(page, beta.id)).toHaveAttribute('aria-expanded', 'true')

      await page.goto(`/projects/${other.identifier}`)
      await groupBy(page, 'status')
      await expect(groupToggle(page, 'todo')).toHaveAttribute('aria-expanded', 'true')
    } finally {
      await deleteProject(request, other.id)
    }
  })

  test('tolerates stale stored keys without pruning them', async ({ page }) => {
    await page.addInitScript(
      ({ key, value }) => window.localStorage.setItem(key, value),
      {
        key: collapsedKey(project, 'status'),
        value: JSON.stringify(['missing-group', 'todo']),
      },
    )
    await page.goto(`/projects/${project.identifier}`)
    await groupBy(page, 'status')

    await expect(groupToggle(page, 'todo')).toHaveAttribute('aria-expanded', 'false')
    await expect(groupToggle(page, 'done')).toHaveAttribute('aria-expanded', 'true')
    await expect(groupHeadings(page)).toHaveText(['Todo', 'Done'])

    await groupToggle(page, 'done').click()
    const stored = await page.evaluate((key) => window.localStorage.getItem(key), collapsedKey(project, 'status'))
    expect(JSON.parse(stored ?? '[]')).toEqual(['missing-group', 'todo', 'done'])
  })

  test('keeps a collapsed epic collapsed when pinning reorders epic groups', async ({ page }) => {
    await page.goto(`/projects/${project.identifier}`)
    await groupBy(page, 'epic')
    await expect(groupHeadings(page)).toHaveText(['Gamma', 'Beta', 'Alpha', 'No epic'])

    await groupToggle(page, gamma.id).click()
    await expect(groupToggle(page, gamma.id)).toHaveAttribute('aria-expanded', 'false')

    const pin = page.locator(`[data-pin-epic="${beta.id}"]`)
    await pin.focus()
    await page.keyboard.press('Enter')

    await expect(groupHeadings(page)).toHaveText(['Beta', 'Gamma', 'Alpha', 'No epic'])
    await expect(pin).toHaveAttribute('aria-pressed', 'true')
    await expect(pin).toBeFocused()
    await expect(groupToggle(page, beta.id)).toHaveAttribute('aria-expanded', 'true')
    await expect(groupToggle(page, gamma.id)).toHaveAttribute('aria-expanded', 'false')
    await expect(groupSection(page, gamma.id)).toHaveAttribute('data-collapsed', 'true')
    await expect(groupSection(page, gamma.id).locator(`tr[data-issue-id="${gammaIssue.id}"]`)).toBeHidden()
  })

  test('has no toggles for ungrouped issues and no horizontal overflow from 360 to 1440', async ({
    page,
  }) => {
    await page.goto(`/projects/${project.identifier}`)
    await groupBy(page, 'status')
    await groupToggle(page, 'todo').click()

    for (const width of [360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await expect(groupHeadings(page).first()).toBeVisible()
      await expect(groupToggle(page, 'todo')).toBeVisible()
      await expectNoOverflow(page, width)
    }

    await page.setViewportSize({ width: 360, height: 900 })
    await expect(groupToggle(page, 'todo')).toBeVisible()
    await expect(groupHeadings(page).first()).toBeVisible()
    await expectNoOverflow(page, 360)

    await page.getByLabel('Group by').selectOption('none')
    await expect(page.locator('[data-group-toggle]')).toHaveCount(0)
    await expect(page.locator('h3[id^="issue-group-"]')).toHaveCount(0)
    await expect(page.locator(`li[data-issue-id="${betaIssue.id}"]`)).toBeVisible()
    await expectNoOverflow(page, 360)
  })
})

test.describe('group toggle target on a coarse pointer', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 900 } })

  let project: TestProject

  test.beforeEach(async ({ page, request }) => {
    project = await createProject(request, 'Collapse touch project')
    await createIssue(request, project.id, 'Touch issue', 'todo')
    await setToken(page)
  })

  test.afterEach(async ({ request }) => {
    if (project) await deleteProject(request, project.id)
  })

  test('uses a 40px target', async ({ page }) => {
    await page.goto(`/projects/${project.identifier}`)
    await groupBy(page, 'status')

    const toggle = groupToggle(page, 'todo')
    await expect(toggle).toBeVisible()
    const box = await toggle.boundingBox()
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(40)
    await expectNoOverflow(page, 390)
  })
})
