import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import {
  API_URL,
  authHeaders,
  createIssue,
  createProject,
  deleteProject,
  setIssueBlockedBy,
  setToken,
  type TestIssue,
  type TestProject,
} from './helpers'

async function blockedByIdentifiers(request: APIRequestContext, ref: string): Promise<string[]> {
  const response = await request.get(`${API_URL}/api/v1/issues/${encodeURIComponent(ref)}`, {
    headers: authHeaders(),
  })
  expect(response.ok(), `GET issue ${ref}`).toBeTruthy()
  const issue = (await response.json()) as { blocked_by: { identifier: string }[] }
  return issue.blocked_by.map((blocker) => blocker.identifier)
}

async function expectNoOverflow(page: Page, width: number) {
  const metrics = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }))
  expect(metrics.scroll, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(metrics.client + 1)
}

async function backgroundColorOf(page: Page, panelSelector: string, issueId: string) {
  return page.evaluate(
    ({ panelSelector, issueId }) => {
      const panel = document.querySelector(panelSelector)
      if (!panel) return ''
      const nodes = [...panel.querySelectorAll(`[data-issue-id="${issueId}"]`)]
      const visible = nodes.find((node) => node.getBoundingClientRect().width > 0) ?? nodes[0]
      return visible ? getComputedStyle(visible).backgroundColor : ''
    },
    { panelSelector, issueId },
  )
}

test.describe('issue blocking UI', () => {
  let project: TestProject
  let target: TestIssue
  let blocker: TestIssue
  let otherBlocker: TestIssue

  test.beforeEach(async ({ page, request }) => {
    project = await createProject(request, 'Blocking project')
    target = await createIssue(request, project.id, 'Blocked target', 'todo')
    blocker = await createIssue(request, project.id, 'First blocker', 'todo')
    otherBlocker = await createIssue(request, project.id, 'Second blocker', 'todo')
    await setToken(page)
  })

  test.afterEach(async ({ request }) => {
    if (project) await deleteProject(request, project.id)
  })

  test('manages blockers from the issue detail and persists changes', async ({ page, request }) => {
    await page.goto(`/projects/${project.identifier}/issues/${target.identifier}`)

    const properties = page.locator('section', {
      has: page.getByRole('heading', { name: 'Properties' }),
    })
    await expect(properties.getByText('Blocked by', { exact: true })).toBeVisible()
    await expect(properties.getByText('Not blocked.')).toBeVisible()

    const addSelect = page.locator('#issue-add-blocker')
    await expect(addSelect).toBeVisible()
    await addSelect.selectOption(blocker.identifier)

    const blockersList = properties.locator('ul[aria-label="Blocked by"]')
    await expect(blockersList).toContainText(blocker.identifier)
    await expect(blockersList).toContainText(blocker.title)
    const blockerLink = blockersList.locator('a', { hasText: blocker.identifier })
    await expect(blockerLink).toHaveAttribute(
      'href',
      `/projects/${encodeURIComponent(project.identifier)}/issues/${encodeURIComponent(blocker.identifier)}`,
    )
    await expect(
      properties.getByRole('button', { name: `Remove blocker ${blocker.identifier}` }),
    ).toBeVisible()
    await expect(addSelect).toBeFocused()

    await page.reload()
    await expect(
      properties.locator('ul[aria-label="Blocked by"]'),
    ).toContainText(blocker.identifier)

    await page.locator('#issue-add-blocker').selectOption(otherBlocker.identifier)
    await expect(properties.locator('ul[aria-label="Blocked by"]')).toContainText(
      otherBlocker.identifier,
    )
    await expect(page.locator('#issue-add-blocker')).toBeFocused()

    await properties
      .getByRole('button', { name: `Remove blocker ${blocker.identifier}` })
      .click()
    await expect(
      properties.getByRole('button', { name: `Remove blocker ${blocker.identifier}` }),
    ).toHaveCount(0)
    await expect(
      properties.getByRole('button', { name: `Remove blocker ${otherBlocker.identifier}` }),
    ).toBeVisible()
    await expect(page.locator('#issue-add-blocker')).toBeFocused()

    expect(await blockedByIdentifiers(request, target.identifier)).toEqual([
      otherBlocker.identifier,
    ])
  })

  test('shows an inline alert and keeps blockers unchanged when a cycle is rejected', async ({
    page,
    request,
  }) => {
    await setIssueBlockedBy(request, target.identifier, [blocker.identifier])
    await page.goto(`/projects/${project.identifier}/issues/${blocker.identifier}`)

    const properties = page.locator('section', {
      has: page.getByRole('heading', { name: 'Properties' }),
    })
    await expect(properties.getByText('Not blocked.')).toBeVisible()

    const addSelect = page.locator('#issue-add-blocker')
    await addSelect.selectOption(target.identifier)

    const alert = page.locator('[data-blocker-error]')
    await expect(alert).toBeVisible()
    await expect(alert).toHaveAttribute('role', 'alert')
    await expect(alert).toContainText(/cycle/i)
    await expect(properties.getByText('Not blocked.')).toBeVisible()
    await expect(properties.locator('ul[aria-label="Blocked by"]')).toHaveCount(0)
    await expect(addSelect).toHaveValue('')
    await expect(addSelect).toBeFocused()

    expect(await blockedByIdentifiers(request, blocker.identifier)).toEqual([])
    expect(await blockedByIdentifiers(request, target.identifier)).toEqual([blocker.identifier])
  })

  test('shows blocked hints and surfaces in the list and board without overflow', async ({
    page,
    request,
  }) => {
    const plain = await createIssue(request, project.id, 'Unblocked issue', 'todo')
    await setIssueBlockedBy(request, target.identifier, [blocker.identifier])

    await page.goto(`/projects/${project.identifier}`)
    await expect(page.getByRole('region', { name: 'Issues in this project' })).toBeVisible()

    for (const width of [360, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await page.getByRole('tab', { name: /Issues/ }).click()

      const blockedRow = page.locator(
        `#project-panel-issues [data-issue-id="${target.id}"]:visible`,
      )
      await expect(blockedRow).toHaveAttribute('data-blocked', 'true')
      const hint = blockedRow.locator('[data-blocked-hint]')
      await expect(hint).toBeVisible()
      await expect(hint).toContainText(`Blocked by ${blocker.identifier}`)
      await expect(hint).toHaveAttribute('title', `Blocked by ${blocker.identifier}`)
      await expect(blockedRow).toHaveClass(/bg-\[var\(--blocked-bg\)\]/)

      const blockedColor = await backgroundColorOf(
        page,
        '#project-panel-issues',
        target.id,
      )
      const plainColor = await backgroundColorOf(page, '#project-panel-issues', plain.id)
      expect(blockedColor, `blocked row background at ${width}px`).not.toBe(plainColor)

      const plainRow = page.locator(
        `#project-panel-issues [data-issue-id="${plain.id}"]:visible`,
      )
      await expect(plainRow).not.toHaveAttribute('data-blocked', 'true')
      await expect(plainRow.locator('[data-blocked-hint]')).toHaveCount(0)
      await expectNoOverflow(page, width)
    }

    await page.setViewportSize({ width: 1024, height: 900 })
    await page.getByRole('tab', { name: /Board/ }).click()
    await expect(page.getByRole('region', { name: 'Issue board' })).toBeVisible()

    for (const width of [360, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      const blockedCard = page.locator(
        `#project-panel-board [data-issue-id="${target.id}"]:visible`,
      )
      await expect(blockedCard).toHaveAttribute('data-blocked', 'true')
      const hint = blockedCard.locator('[data-blocked-hint]')
      await expect(hint).toBeVisible()
      await expect(hint).toContainText(`Blocked by ${blocker.identifier}`)
      await expect(blockedCard).toHaveClass(/bg-\[var\(--blocked-bg\)\]/)

      const blockedColor = await backgroundColorOf(page, '#project-panel-board', target.id)
      const plainColor = await backgroundColorOf(page, '#project-panel-board', plain.id)
      expect(blockedColor, `blocked card background at ${width}px`).not.toBe(plainColor)

      const plainCard = page.locator(
        `#project-panel-board [data-issue-id="${plain.id}"]:visible`,
      )
      await expect(plainCard).not.toHaveAttribute('data-blocked', 'true')
      await expect(plainCard.locator('[data-blocked-hint]')).toHaveCount(0)
      await expectNoOverflow(page, width)
    }
  })
})
