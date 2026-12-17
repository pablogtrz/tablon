import { expect, test, type Locator, type Page } from '@playwright/test'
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

function groupSection(page: Page, key: string) {
  return page.locator(`section[data-group="${key}"]`)
}

function groupToggle(page: Page, key: string) {
  return page.locator(`[data-group-toggle="${key}"]`)
}

async function groupByEpic(page: Page) {
  await page.getByLabel('Group by').selectOption('epic')
  await expect(page.locator('h3[id^="issue-group-"]').first()).toBeVisible()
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

async function sectionStyles(page: Page, key: string) {
  return page.evaluate((groupKey) => {
    const section = document.querySelector<HTMLElement>(`section[data-group="${groupKey}"]`)
    if (!section) throw new Error(`section ${groupKey} not found`)
    const header = section.firstElementChild as HTMLElement | null
    if (!header) throw new Error(`header for ${groupKey} not found`)
    const sectionStyle = getComputedStyle(section)
    const headerStyle = getComputedStyle(header)
    return {
      sectionBg: sectionStyle.backgroundColor,
      sectionBorderTopWidth: parseFloat(sectionStyle.borderTopWidth),
      sectionBorderRadius: parseFloat(sectionStyle.borderTopLeftRadius),
      headerBg: headerStyle.backgroundColor,
      headerBorderTopWidth: parseFloat(headerStyle.borderTopWidth),
      headerBorderBottomWidth: parseFloat(headerStyle.borderBottomWidth),
      headerBorderRadius: parseFloat(headerStyle.borderTopLeftRadius),
      headerPaddingLeft: parseFloat(headerStyle.paddingLeft),
      headerPaddingTop: parseFloat(headerStyle.paddingTop),
    }
  }, key)
}

function isTransparent(color: string) {
  return color === 'transparent' || /rgba\(0,\s*0,\s*0,\s*0\)/.test(color)
}

async function sectionBoxes(page: Page) {
  return page.locator('section[data-group]').evaluateAll((elements) =>
    elements.map((element) => {
      const rect = element.getBoundingClientRect()
      return { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right }
    }),
  )
}

async function tabTo(page: Page, selector: string) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    await page.keyboard.press('Tab')
    const matched = await page.evaluate((target) => {
      const active = document.activeElement
      return Boolean(active && active.matches(target))
    }, selector)
    if (matched) return
  }
  throw new Error(`could not reach ${selector} with Tab`)
}

async function expectFocusRingInsideSection(page: Page, target: Locator) {
  const focused = await target.evaluate((element) => {
    const style = getComputedStyle(element)
    const rect = element.getBoundingClientRect()
    return {
      focusVisible: element.matches(':focus-visible'),
      boxShadow: style.boxShadow,
      left: rect.left,
      right: rect.right,
      top: rect.top,
      bottom: rect.bottom,
    }
  })
  expect(focused.focusVisible).toBe(true)
  expect(focused.boxShadow).not.toBe('none')
  expect(focused.boxShadow).not.toBe('')
  return focused
}

test.describe('mobile grouped list separation', () => {
  let project: TestProject
  let alpha: TestEpic
  let beta: TestEpic
  let alphaIssue: TestIssue
  let betaIssue: TestIssue

  test.beforeEach(async ({ page, request }) => {
    project = await createProject(request, 'Mobile groups project')
    alpha = await createEpic(request, project.id, 'Alpha')
    beta = await createEpic(request, project.id, 'Beta')
    alphaIssue = await createIssue(request, project.id, 'Alpha issue', 'todo', alpha.id)
    betaIssue = await createIssue(request, project.id, 'Beta issue', 'done', beta.id)
    await setToken(page)
  })

  test.afterEach(async ({ request }) => {
    if (project) await deleteProject(request, project.id)
  })

  for (const width of [360, 390]) {
    test(`renders flat rows under rounded header strips with clear gaps at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(`/projects/${project.identifier}`)
      await groupByEpic(page)

      await expect(page.locator('section[data-group]')).toHaveCount(2)

      const alphaBox = await groupSection(page, alpha.id).boundingBox()
      const betaBox = await groupSection(page, beta.id).boundingBox()
      expect(alphaBox).not.toBeNull()
      expect(betaBox).not.toBeNull()

      for (const epic of [alpha, beta]) {
        const section = groupSection(page, epic.id)
        const styles = await sectionStyles(page, epic.id)
        expect(
          isTransparent(styles.sectionBg),
          `section ${epic.title} is flat on the page surface, not a card shell`,
        ).toBe(true)
        expect(styles.sectionBorderTopWidth, `section ${epic.title} has no outer border`).toBe(0)
        expect(styles.sectionBorderRadius, `section ${epic.title} has no outer radius`).toBe(0)
        expect(
          isTransparent(styles.headerBg),
          `header ${epic.title} has a tinted strip`,
        ).toBe(false)
        expect(styles.headerBorderTopWidth, `header ${epic.title} has a border`).toBeGreaterThanOrEqual(1)
        expect(styles.headerBorderRadius, `header ${epic.title} is rounded`).toBeGreaterThan(0)
        expect(styles.headerPaddingLeft).toBeGreaterThan(0)
        expect(styles.headerPaddingTop).toBeGreaterThan(0)
        expect(styles.headerBorderBottomWidth).toBeGreaterThanOrEqual(1)
        await expect(section).toBeVisible()
      }

      const boxes = await sectionBoxes(page)
      for (let index = 0; index < boxes.length - 1; index += 1) {
        const gap = boxes[index + 1].top - boxes[index].bottom
        expect(gap, `gap between group ${index} and ${index + 1}`).toBeGreaterThanOrEqual(16)
      }
      await expectNoOverflow(page, width)
    })
  }

  test('keeps a collapsed group as a header-only strip on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 })
    await page.goto(`/projects/${project.identifier}`)
    await groupByEpic(page)

    const section = groupSection(page, alpha.id)
    const expandedStyles = await sectionStyles(page, alpha.id)
    const expandedBox = await section.boundingBox()

    await groupToggle(page, alpha.id).click()
    await expect(section).toHaveAttribute('data-collapsed', 'true')
    await expect(section.locator('li[data-issue-id]')).toBeHidden()

    const collapsedStyles = await sectionStyles(page, alpha.id)
    expect(isTransparent(collapsedStyles.sectionBg)).toBe(true)
    expect(isTransparent(collapsedStyles.headerBg)).toBe(false)
    expect(collapsedStyles.headerBorderTopWidth).toBeGreaterThanOrEqual(1)
    expect(collapsedStyles.headerBorderRadius).toBeGreaterThan(0)
    expect(collapsedStyles.headerBg).toBe(expandedStyles.headerBg)
    expect(collapsedStyles.headerBorderBottomWidth).toBeGreaterThanOrEqual(1)

    const collapsedBox = await section.boundingBox()
    expect(collapsedBox).not.toBeNull()
    expect(expandedBox).not.toBeNull()
    expect(collapsedBox!.height).toBeLessThan(expandedBox!.height)
    const headerBox = await section.locator(':scope > div').first().boundingBox()
    expect(headerBox).not.toBeNull()
    expect(Math.abs(collapsedBox!.height - headerBox!.height)).toBeLessThanOrEqual(3)

    const boxes = await sectionBoxes(page)
    expect(boxes[1].top - boxes[0].bottom).toBeGreaterThanOrEqual(16)
    await expectNoOverflow(page, 390)
  })

  test('resets the header strip to the quiet desktop layout at 1024px', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 900 })
    await page.goto(`/projects/${project.identifier}`)
    await groupByEpic(page)

    for (const epic of [alpha, beta]) {
      const styles = await sectionStyles(page, epic.id)
      expect(isTransparent(styles.sectionBg), `section ${epic.title} transparent on desktop`).toBe(
        true,
      )
      expect(styles.sectionBorderTopWidth, `section ${epic.title} borderless on desktop`).toBe(0)
      expect(styles.sectionBorderRadius, `section ${epic.title} square on desktop`).toBe(0)
      expect(isTransparent(styles.headerBg), `header ${epic.title} transparent on desktop`).toBe(
        true,
      )
      expect(styles.headerBorderTopWidth).toBe(0)
      expect(styles.headerBorderRadius).toBe(0)
      expect(styles.headerPaddingLeft).toBe(0)
      expect(styles.headerPaddingTop).toBe(8)
      expect(styles.headerBorderBottomWidth).toBe(1)
    }

    const boxes = await sectionBoxes(page)
    expect(boxes[1].top - boxes[0].bottom).toBeGreaterThanOrEqual(20)
    await expect(groupSection(page, alpha.id).locator(`tr[data-issue-id="${alphaIssue.id}"]`)).toBeVisible()
    await expect(groupSection(page, beta.id).locator(`tr[data-issue-id="${betaIssue.id}"]`)).toBeVisible()
    await expectNoOverflow(page, 1024)
  })

  test('keeps header toggle and row focus rings visible inside the section on mobile', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 900 })
    await page.goto(`/projects/${project.identifier}`)
    await groupByEpic(page)

    const sectionBox = await groupSection(page, alpha.id).boundingBox()
    expect(sectionBox).not.toBeNull()

    await tabTo(page, `[data-group-toggle="${alpha.id}"]`)
    const toggleRect = await expectFocusRingInsideSection(
      page,
      groupToggle(page, alpha.id),
    )
    expect(toggleRect.left - 2).toBeGreaterThanOrEqual(sectionBox!.x)
    expect(toggleRect.right + 2).toBeLessThanOrEqual(sectionBox!.x + sectionBox!.width)
    expect(toggleRect.top - 2).toBeGreaterThanOrEqual(sectionBox!.y)
    expect(toggleRect.bottom + 2).toBeLessThanOrEqual(sectionBox!.y + sectionBox!.height)

    const rowLink = groupSection(page, alpha.id)
      .locator('li[data-issue-id] a')
      .first()
    await rowLink.focus()
    const linkRect = await expectFocusRingInsideSection(page, rowLink)
    expect(linkRect.left - 2).toBeGreaterThanOrEqual(sectionBox!.x)
    expect(linkRect.right + 2).toBeLessThanOrEqual(sectionBox!.x + sectionBox!.width)
    await expectNoOverflow(page, 360)
  })

  test('has no horizontal overflow from 360 to 1440 with a collapsed group', async ({ page }) => {
    await page.goto(`/projects/${project.identifier}`)
    await groupByEpic(page)
    await groupToggle(page, alpha.id).click()

    for (const width of [360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await expect(groupToggle(page, alpha.id)).toBeVisible()
      await expect(groupToggle(page, beta.id)).toBeVisible()
      await expectNoOverflow(page, width)
    }
  })
})
