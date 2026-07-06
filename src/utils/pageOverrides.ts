function markAsHidden(el: Element): void {
  el.setAttribute('data-lcr-hidden', '1')
}

function removeAnnoyingOverlays(doc: Document): void {
  const selectors = [
    '[class*="modal"]',
    '[id*="modal"]',
    '[class*="overlay"]',
    '[id*="overlay"]',
    '[class*="interstitial"]',
    '[id*="interstitial"]',
    '[class*="popup"]',
    '[id*="popup"]',
  ]

  for (const selector of selectors) {
    doc.querySelectorAll(selector).forEach((el) => {
      const text = (el.textContent || '').toLowerCase()
      if (text.includes('subscribe') || text.includes('sign up') || text.includes('cookie')) {
        markAsHidden(el)
      }
    })
  }
}

function applyArticleOverrides(doc: Document): void {
  // Keep the page chrome, but remove comment forms and third-party widgets.
  const selectors = [
    'form[action*="comment"]',
    '#comment-form',
    '.comment-form',
    '.fb-comments',
    '[id*="disqus"]',
    '[class*="disqus"]',
  ]

  for (const selector of selectors) {
    doc.querySelectorAll(selector).forEach((el) => markAsHidden(el))
  }
}

function applyBookedOverrides(doc: Document): void {
  // Booked pages can be very media-heavy; hide obvious ad rails while keeping booking list layout.
  const selectors = ['.right-rail', '.sidebar-ad', '.booked-promo', '.sponsored']
  for (const selector of selectors) {
    doc.querySelectorAll(selector).forEach((el) => markAsHidden(el))
  }
}

export function applyPageOverrides(doc: Document, url: string): void {
  removeAnnoyingOverlays(doc)

  const path = (() => {
    try {
      return new URL(url).pathname
    } catch {
      return ''
    }
  })()

  if (/^\/\d{4}\/([a-z]{3})\/\d+\//i.test(path)) {
    applyArticleOverrides(doc)
  }

  if (/^\/booked\//i.test(path)) {
    applyBookedOverrides(doc)
  }
}
