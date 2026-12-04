import { expect, test, type Page } from '@playwright/test'
import {
  createIssue,
  createProject,
  deleteProject,
  setToken,
  type TestIssue,
  type TestProject,
} from './helpers'

const DESCRIPTION = [
  '- one',
  '  - two',
  '    - three',
  '',
  '1. first',
  '   1. alpha',
  '      1. roman',
  '',
  '1. mixed number',
  '   - bullet child',
  '',
  '- mixed bullet',
  '  1. numbered child',
  '     - bullet grandchild',
  '',
  '- [ ] task',
  '- [x] done task',
  '',
  '> - quoted',
].join('\n')

const BASE_SELECTION = 'rgb(215, 212, 240)'
const TEXT_COLOR = 'rgb(242, 245, 243)'

function markdown(page: Page) {
  return page.locator('.markdown-body').first()
}

async function expectListStyle(page: Page, selector: string, value: string) {
  await expect(markdown(page).locator(selector).first()).toHaveCSS('list-style-type', value)
}

test.describe('Markdown theme', () => {
  let project: TestProject
  let issue: TestIssue

  test.beforeEach(async ({ page, request }) => {
    project = await createProject(request, 'Markdown theme project')
    issue = await createIssue(
      request,
      project.id,
      'Markdown theme target',
      'todo',
      undefined,
      DESCRIPTION,
    )
    await setToken(page)
  })

  test.afterEach(async ({ request }) => {
    if (project) await deleteProject(request, project.id)
  })

  test('renders visible list markers in issue detail', async ({ page }) => {
    await page.goto(`/projects/${project.identifier}/issues/${issue.identifier}`)
    await expect(markdown(page)).toContainText('quoted')

    await expectListStyle(page, 'ul', 'disc')
    await expectListStyle(page, 'ul li ul', 'circle')
    await expectListStyle(page, 'ul li ul li ul', 'square')
    await expectListStyle(page, 'ol', 'decimal')
    await expectListStyle(page, 'ol li ol', 'lower-alpha')
    await expectListStyle(page, 'ol li ol li ol', 'lower-roman')
    await expectListStyle(page, 'blockquote ul', 'disc')

    // Depth wins over the parent list type: mixed nesting still cycles.
    await expectListStyle(page, 'ul li ol', 'lower-alpha')
    await expectListStyle(page, 'ul li ol li ul', 'square')
    await expectListStyle(page, 'ol li ul', 'circle')

    // Task lists stay marker-less and keep their checkboxes.
    await expectListStyle(page, 'ul.contains-task-list', 'none')
    await expectListStyle(page, 'li.task-list-item', 'none')
    await expect(markdown(page).locator('li.task-list-item input[type="checkbox"]').first()).toBeVisible()
  })

  test('shows a readable caret and brand-tinted selection in the editor', async ({ page }) => {
    await page.goto(`/projects/${project.identifier}/issues/${issue.identifier}`)
    await page.getByRole('button', { name: 'Edit', exact: true }).click()

    const editor = page.locator('[data-testid="markdown-editor"] .cm-content').first()
    await expect(editor).toBeVisible()
    await editor.click()
    await page.keyboard.press('ControlOrMeta+A')

    await expect(page.locator('[data-testid="markdown-editor"] .cm-cursor').first()).toHaveCSS(
      'border-left-color',
      TEXT_COLOR,
    )

    const selection = page
      .locator('[data-testid="markdown-editor"] .cm-selectionBackground')
      .first()
    await expect
      .poll(() => selection.evaluate((el) => getComputedStyle(el).backgroundColor))
      .not.toBe(BASE_SELECTION)
    const selectionStyle = await selection.evaluate((el) => {
      const style = getComputedStyle(el)
      return { background: style.backgroundColor, color: style.color }
    })
    expect(selectionStyle.background).not.toBe('rgba(0, 0, 0, 0)')
    expect(selectionStyle.background).not.toBe('transparent')
    expect(selectionStyle.color).toBe(TEXT_COLOR)
  })
})
