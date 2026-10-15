/** Browser-level contrast sampling for visible controls and text. Uses computed
 * colors composited over ancestor surfaces, independent of application tokens.
 * Canvas normalizes modern color(srgb …)/color-mix() into 8-bit sRGB first. */
export async function textContrasts(root, selector) {
  return root.evaluate((container, selector) => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1
    const context = canvas.getContext('2d', { willReadFrequently: true })
    const rgb = value => {
      context.clearRect(0, 0, 1, 1); context.fillStyle = value; context.fillRect(0, 0, 1, 1)
      const result = [...context.getImageData(0, 0, 1, 1).data]
      return [result[0], result[1], result[2], result[3] / 255]
    }
    const over = (front, back) => {
      const alpha = front[3] + back[3] * (1 - front[3])
      return [...front.slice(0, 3).map((value, index) => alpha ? (value * front[3] + back[index] * back[3] * (1 - front[3])) / alpha : 0), alpha]
    }
    const luminance = values => values.slice(0, 3).map(value => value / 255).map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0)
    return Array.from(container.querySelectorAll(selector)).filter(element => element.getClientRects().length && element.getBoundingClientRect().top < innerHeight).map(element => {
      let parent = element
      let background = [0, 0, 0, 0]
      while (parent) {
        const value = rgb(getComputedStyle(parent).backgroundColor)
        background = over(background, value)
        if (background[3] === 1) break
        parent = parent.parentElement
      }
      background = over(background, [255, 255, 255, 1])
      const fg = luminance(over(rgb(getComputedStyle(element).color), background)), bg = luminance(background)
      return { label: (element.textContent.trim() || element.getAttribute('aria-label') || element.className).slice(0, 65), ratio: (Math.max(fg, bg) + .05) / (Math.min(fg, bg) + .05) }
    })
  }, selector)
}
