/** Browser-level contrast sampling for visible controls and text. Uses computed
 * colors and the nearest opaque surface, independent of application theme tokens. */
export async function textContrasts(root, selector) {
  return root.evaluate((container, selector) => {
    const rgb = value => (value.match(/[\d.]+/g) ?? []).map(Number)
    const luminance = values => values.slice(0, 3).map(value => value / 255).map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0)
    return Array.from(container.querySelectorAll(selector)).filter(element => element.getClientRects().length && element.getBoundingClientRect().top < innerHeight).map(element => {
      let parent = element
      let background
      while (parent) {
        const value = rgb(getComputedStyle(parent).backgroundColor)
        if (value.length === 3 || value[3] === 1) { background = value; break }
        parent = parent.parentElement
      }
      const fg = luminance(rgb(getComputedStyle(element).color)), bg = luminance(background ?? [255, 255, 255])
      return { label: (element.textContent.trim() || element.getAttribute('aria-label') || element.className).slice(0, 65), ratio: (Math.max(fg, bg) + .05) / (Math.min(fg, bg) + .05) }
    })
  }, selector)
}
