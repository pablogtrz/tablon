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

function groupOrder(page: Page) {
  return page.locator('h3[id^="issue-group-"]')
}

function pinButton(page: Page, epic: TestEpic) {
  return page.locator(`[data-pin-epic="${epic.id}"]`)
}

async function groupByEpic(page: Page) {
  await page.getByLabel('Group by').selectOption('epic')
  await expect(groupOrder(page).first()).toBeVisible()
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

test.describe('epic group pinning', () => {
  let project: TestProject
  let alpha: TestEpic
  let beta: TestEpic
  let gamma: TestEpic

  test.beforeEach(async ({ page, request }) => {
    project = await createProject(request, 'Pin project')
    alpha = await createEpic(request, project.id, 'Alpha')
    beta = await createEpic(request, project.id, 'Beta')
    gamma = await createEpic(request, project.id, 'Gamma')
    await createIssue(request, project.id, 'Alpha issue', 'todo', alpha.id)
    await createIssue(request, project.id, 'Beta issue', 'todo', beta.id)
    await createIssue(request, project.id, 'Gamma issue', 'todo', gamma.id)
    await createIssue(request, project.id, 'Loose issue', 'todo')
    await setToken(page)
  })

  test.afterEach(async ({ request }) => {
    if (project) await deleteProject(request, project.id)
  })

  test('pins an epic first, survives reload and unpins back to epic order', async ({ page }) => {
    await page.goto(`/projects/${project.identifier}`)
    await groupByEpic(page)
    // The API returns epics newest first; Phase 5 must not change that base order.
    await expect(groupOrder(page)).toHaveText(['Gamma', 'Beta', 'Alpha', 'No epic'])

    const pin = pinButton(page, beta)
    await expect(pin).toHaveAccessibleName('Pin epic Beta')
    await expect(pin).toHaveAttribute('aria-pressed', 'false')
    await pin.click()

    await expect(groupOrder(page)).toHaveText(['Beta', 'Gamma', 'Alpha', 'No epic'])
    await expect(pin).toHaveAttribute('aria-pressed', 'true')
    await expect(pin).toHaveAttribute('data-pinned', 'true')
    await expect(pin).toHaveAccessibleName('Unpin epic Beta')

    await page.reload()
    await expect(groupOrder(page)).toHaveText(['Beta', 'Gamma', 'Alpha', 'No epic'])
    await expect(pinButton(page, beta)).toHaveAttribute('aria-pressed', 'true')

    await pinButton(page, beta).click()
    await expect(groupOrder(page)).toHaveText(['Gamma', 'Beta', 'Alpha', 'No epic'])
    await expect(pinButton(page, beta)).toHaveAttribute('aria-pressed', 'false')
  })

  test('keeps multiple pins in epic order, not click order', async ({ page }) => {
    await page.goto(`/projects/${project.identifier}`)
    await groupByEpic(page)

    // Alpha is last and Gamma is first, so pinning Alpha then Beta proves the
    // result follows epic order (Beta, Alpha), not click order (Alpha, Beta).
    await pinButton(page, alpha).click()
    await expect(groupOrder(page)).toHaveText(['Alpha', 'Gamma', 'Beta', 'No epic'])

    await pinButton(page, beta).click()
    await expect(groupOrder(page)).toHaveText(['Beta', 'Alpha', 'Gamma', 'No epic'])
    await expect(pinButton(page, beta)).toHaveAttribute('aria-pressed', 'true')
    await expect(pinButton(page, alpha)).toHaveAttribute('aria-pressed', 'true')
    await expect(pinButton(page, gamma)).toHaveAttribute('aria-pressed', 'false')
  })

  test('toggles with the keyboard and keeps focus on the control', async ({ page }) => {
    await page.goto(`/projects/${project.identifier}`)
    await groupByEpic(page)

    const pin = pinButton(page, beta)
    await pin.focus()
    await expect(pin).toBeFocused()

    await page.keyboard.press('Enter')
    await expect(pin).toHaveAttribute('aria-pressed', 'true')
    await expect(pin).toBeFocused()
    await expect(groupOrder(page).first()).toHaveText('Beta')

    await page.keyboard.press('Space')
    await expect(pin).toHaveAttribute('aria-pressed', 'false')
    await expect(pin).toBeFocused()
    await expect(groupOrder(page).first()).toHaveText('Gamma')
  })

  test('keeps pins when leaving and returning to epic grouping', async ({ page }) => {
    await page.goto(`/projects/${project.identifier}`)
    await groupByEpic(page)
    await pinButton(page, alpha).click()
    await expect(groupOrder(page).first()).toHaveText('Alpha')

    await page.getByLabel('Group by').selectOption('status')
    await expect(page.locator('[data-pin-epic]')).toHaveCount(0)

    await page.getByLabel('Group by').selectOption('none')
    await expect(page.locator('[data-pin-epic]')).toHaveCount(0)

    await page.getByLabel('Group by').selectOption('epic')
    await expect(groupOrder(page).first()).toHaveText('Alpha')
    await expect(pinButton(page, alpha)).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('[data-pin-epic="no-epic"]')).toHaveCount(0)
  })

  test('scopes pins per project', async ({ page, request }) => {
    const other = await createProject(request, 'Pin isolation project')
    try {
      const zeta = await createEpic(request, other.id, 'Zeta')
      const eta = await createEpic(request, other.id, 'Eta')
      await createIssue(request, other.id, 'Zeta issue', 'todo', zeta.id)
      await createIssue(request, other.id, 'Eta issue', 'todo', eta.id)

      await page.goto(`/projects/${project.identifier}`)
      await groupByEpic(page)
      await pinButton(page, beta).click()
      await expect(groupOrder(page).first()).toHaveText('Beta')

      await page.goto(`/projects/${other.identifier}`)
      await groupByEpic(page)
      await expect(groupOrder(page)).toHaveText(['Eta', 'Zeta'])
      await expect(page.locator('[data-pinned="true"]')).toHaveCount(0)

      await pinButton(page, zeta).click()
      await expect(groupOrder(page)).toHaveText(['Zeta', 'Eta'])

      await page.goto(`/projects/${project.identifier}`)
      await groupByEpic(page)
      await expect(groupOrder(page)).toHaveText(['Beta', 'Gamma', 'Alpha', 'No epic'])
      await expect(pinButton(page, beta)).toHaveAttribute('aria-pressed', 'true')
      await expect(pinButton(page, alpha)).toHaveAttribute('aria-pressed', 'false')
    } finally {
      await deleteProject(request, other.id)
    }
  })

  test('degrades to no pins for corrupt or stale stored values', async ({ page }) => {
    await page.goto(`/projects/${project.identifier}`)
    await groupByEpic(page)

    await page.evaluate((key) => window.localStorage.setItem(key, '{not json'), `tablon.list.pinnedEpics.${project.identifier}`)
    await page.reload()
    await groupByEpic(page)
    await expect(groupOrder(page)).toHaveText(['Gamma', 'Beta', 'Alpha', 'No epic'])
    await expect(page.locator('[data-pinned="true"]')).toHaveCount(0)

    await page.evaluate((key) => window.localStorage.setItem(key, '["missing-epic"]'), `tablon.list.pinnedEpics.${project.identifier}`)
    await page.reload()
    await groupByEpic(page)
    await expect(groupOrder(page)).toHaveText(['Gamma', 'Beta', 'Alpha', 'No epic'])

    await pinButton(page, beta).click()
    await expect(groupOrder(page).first()).toHaveText('Beta')
    const stored = await page.evaluate((key) => window.localStorage.getItem(key), `tablon.list.pinnedEpics.${project.identifier}`)
    expect(JSON.parse(stored ?? '[]')).toContain(beta.id)
  })

  test('keeps the pin control 24px and the page inside the viewport from 360 to 1440', async ({
    page,
  }) => {
    await page.goto(`/projects/${project.identifier}`)
    await groupByEpic(page)
    await pinButton(page, beta).click()

    for (const width of [360, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      const pin = pinButton(page, beta)
      await expect(pin).toBeVisible()
      const box = await pin.boundingBox()
      expect(box?.width ?? 0, `pin width at ${width}px`).toBeCloseTo(24, 0)
      await expectNoOverflow(page, width)
    }
  })
})

test.describe('epic pin target on a coarse pointer', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 900 } })

  let project: TestProject
  let epic: TestEpic

  test.beforeEach(async ({ page, request }) => {
    project = await createProject(request, 'Pin touch project')
    epic = await createEpic(request, project.id, 'Touch epic')
    await createIssue(request, project.id, 'Touch issue', 'todo', epic.id)
    await setToken(page)
  })

  test.afterEach(async ({ request }) => {
    if (project) await deleteProject(request, project.id)
  })

  test('uses a 40px target next to the group count', async ({ page }) => {
    await page.goto(`/projects/${project.identifier}`)
    await groupByEpic(page)

    const pin = pinButton(page, epic)
    await expect(pin).toBeVisible()
    const box = await pin.boundingBox()
    expect(box?.width ?? 0).toBeCloseTo(40, 0)
    expect(box?.height ?? 0).toBeCloseTo(40, 0)
    await expectNoOverflow(page, 390)
  })
})
