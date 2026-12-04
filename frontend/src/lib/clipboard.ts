/**
 * Writes text to the system clipboard.
 *
 * Prefers the async Clipboard API. When it is unavailable (older browsers,
 * insecure contexts) it falls back to a hidden textarea plus `execCommand`.
 * Rejects when neither path works so callers can announce a failure instead of
 * pretending the copy succeeded.
 */
export async function writeClipboard(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    return
  }

  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.top = '-1000px'
  document.body.append(area)
  try {
    area.select()
    const copied = typeof document.execCommand === 'function' && document.execCommand('copy')
    if (!copied) throw new Error('clipboard unavailable')
  } finally {
    area.remove()
  }
}
