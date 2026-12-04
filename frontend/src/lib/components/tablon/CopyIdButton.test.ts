import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount, tick, unmount } from 'svelte'
import CopyIdButton from './CopyIdButton.svelte'

let app: ReturnType<typeof mount> | null = null

afterEach(() => {
  if (app) unmount(app)
  app = null
  document.body.innerHTML = ''
  Reflect.deleteProperty(navigator, 'clipboard')
})

function mountButton(value = 'TABLON-40') {
  app = mount(CopyIdButton, { target: document.body, props: { value } })
  const button = document.querySelector('button') as HTMLButtonElement
  return button
}

describe('CopyIdButton', () => {
  it('is a labelled button that copies only the identifier and announces success', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })

    const button = mountButton()
    expect(button.type).toBe('button')
    expect(button.getAttribute('aria-label')).toBe('Copy issue id TABLON-40')
    expect(button.dataset.copied).toBeUndefined()

    button.click()
    await tick()

    await vi.waitFor(() => expect(button.dataset.copied).toBe(''))
    expect(writeText).toHaveBeenCalledWith('TABLON-40')
    const status = document.querySelector('[role="status"]')
    expect(status?.textContent?.trim()).toBe('Copied TABLON-40')
    expect(button.querySelector('svg')).not.toBeNull()
  })

  it('keeps the copy name stable and announces a failure without a fake icon swap', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('NotAllowedError'))
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })

    const button = mountButton('TABLON-7')
    button.click()
    await tick()

    await vi.waitFor(() => expect(button.dataset.copyFailed).toBe(''))
    expect(button.dataset.copied).toBeUndefined()
    expect(button.getAttribute('aria-label')).toBe('Copy issue id TABLON-7')
    expect(document.querySelector('[role="status"]')?.textContent?.trim()).toBe(
      'Could not copy TABLON-7',
    )
  })
})
