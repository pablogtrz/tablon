import { expect, test, type Page } from '@playwright/test'
import {
  createIssue,
  createProject,
  deleteProject,
  setToken,
  type TestIssue,
  type TestProject,
} from './helpers'

test.describe('copy issue id', () => {
  let project: TestProject
  let issue: TestIssue

  test.beforeEach(async ({ page, request, context, browserName }) => {
    project = await createProject(request, 'Copy id project')
    issue = await createIssue(request, project.id, 'Copy target', 'todo')
    await setToken(page)
    if (browserName === 'chromium') {
      await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    }
  })

  test.afterEach(async ({ request }) => {
    if (project) await deleteProject(request, project.id)
  })

  function copyButton(page: Page) {
    return page.locator(`button[data-copy-id="${issue.identifier}"]:visible`)
  }

  function copyStatus(page: Page) {
    return page.locator(`[data-copy-status="${issue.identifier}"]:visible`)
  }

  async function expectNoOverflow(page: Page, width: number) {
    const metrics = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }))
    expect(metrics.scroll, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(metrics.client + 1)
  }

  test('copies from the list without navigating, swaps the icon and reverts', async ({
    page,
    browserName,
  }) => {
    await page.goto(`/projects/${project.identifier}`)
    const url = page.url()
    const button = copyButton(page)

    await expect(button).toHaveCount(1)
    await expect(button).toHaveAccessibleName(`Copy issue id ${issue.identifier}`)

    await button.click()
    await expect(button).toHaveAttribute('data-copied', '')
    await expect(copyStatus(page)).toHaveText(`Copied ${issue.identifier}`)
    await expect(page).toHaveURL(url)

    if (browserName === 'chromium') {
      await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(
        issue.identifier,
      )
    }

    await expect(button).not.toHaveAttribute('data-copied', '')
    await expect(copyStatus(page)).toHaveText('')
  })

  test('copies with the keyboard and keeps focus on the button', async ({ page }) => {
    await page.goto(`/projects/${project.identifier}`)
    const button = copyButton(page)

    await button.focus()
    await expect(button).toBeFocused()
    await page.keyboard.press('Enter')

    await expect(button).toHaveAttribute('data-copied', '')
    await expect(button).toBeFocused()
    await expect(copyStatus(page)).toHaveText(`Copied ${issue.identifier}`)
  })

  test('copies the id from the issue detail header', async ({ page, browserName }) => {
    await page.goto(`/projects/${project.identifier}/issues/${issue.identifier}`)
    const url = page.url()
    const button = copyButton(page)

    await expect(button).toHaveCount(1)
    await button.click()
    await expect(button).toHaveAttribute('data-copied', '')
    await expect(page).toHaveURL(url)

    if (browserName === 'chromium') {
      await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(
        issue.identifier,
      )
    }
  })

  test('stays a 24px target with no overflow from 360 to 1440', async ({ page }) => {
    await page.goto(`/projects/${project.identifier}`)
    const button = copyButton(page)

    for (const width of [360, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await expect(button).toBeVisible()
      const box = await button.boundingBox()
      expect(box?.width ?? 0, `button width at ${width}px`).toBeCloseTo(24, 0)
      await expectNoOverflow(page, width)
    }
  })
})

test.describe('copy issue id on a coarse pointer', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 900 } })

  let project: TestProject
  let issue: TestIssue

  test.beforeEach(async ({ page, request }) => {
    project = await createProject(request, 'Copy id touch project')
    issue = await createIssue(request, project.id, 'Copy touch target', 'todo')
    await setToken(page)
  })

  test.afterEach(async ({ request }) => {
    if (project) await deleteProject(request, project.id)
  })

  test('uses a 40px target next to the mobile id', async ({ page }) => {
    await page.goto(`/projects/${project.identifier}`)
    const button = page.locator(`button[data-copy-id="${issue.identifier}"]:visible`)

    await expect(button).toHaveCount(1)
    const box = await button.boundingBox()
    expect(box?.width ?? 0).toBeCloseTo(40, 0)
    expect(box?.height ?? 0).toBeCloseTo(40, 0)
  })
})
