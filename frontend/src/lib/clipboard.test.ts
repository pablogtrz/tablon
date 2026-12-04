import { afterEach, describe, expect, it, vi } from 'vitest'
import { writeClipboard } from './clipboard'

afterEach(() => {
  Reflect.deleteProperty(navigator, 'clipboard')
  Reflect.deleteProperty(document, 'execCommand')
  document.body.innerHTML = ''
})

function setClipboard(clipboard: { writeText?: (text: string) => Promise<void> } | undefined) {
  Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true })
}

describe('writeClipboard', () => {
  it('writes the exact text through the Clipboard API', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    setClipboard({ writeText })

    await writeClipboard('TABLON-40')

    expect(writeText).toHaveBeenCalledWith('TABLON-40')
    expect(document.querySelector('textarea')).toBeNull()
  })

  it('propagates a denied Clipboard API write', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('NotAllowedError'))
    setClipboard({ writeText })

    await expect(writeClipboard('TABLON-40')).rejects.toThrow('NotAllowedError')
    expect(document.querySelector('textarea')).toBeNull()
  })

  it('falls back to execCommand and cleans up the textarea', async () => {
    setClipboard(undefined)
    let selected: string | undefined
    const exec = vi.fn(() => {
      selected = document.querySelector('textarea')?.value
      return true
    })
    Object.defineProperty(document, 'execCommand', { value: exec, configurable: true })

    await writeClipboard('TABLON-40')

    expect(exec).toHaveBeenCalledWith('copy')
    expect(selected).toBe('TABLON-40')
    expect(document.querySelector('textarea')).toBeNull()
  })

  it('rejects and cleans up when no clipboard mechanism exists', async () => {
    setClipboard(undefined)
    Object.defineProperty(document, 'execCommand', { value: undefined, configurable: true })

    await expect(writeClipboard('TABLON-40')).rejects.toThrow('clipboard unavailable')
    expect(document.querySelector('textarea')).toBeNull()
  })

  it('rejects and cleans up when execCommand reports failure', async () => {
    setClipboard(undefined)
    const exec = vi.fn(() => false)
    Object.defineProperty(document, 'execCommand', { value: exec, configurable: true })

    await expect(writeClipboard('TABLON-40')).rejects.toThrow('clipboard unavailable')
    expect(exec).toHaveBeenCalledWith('copy')
    expect(document.querySelector('textarea')).toBeNull()
  })
})
