import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

afterEach(() => cleanup())

// Minimal ResizeObserver mock for components that may measure layout.
if (typeof globalThis !== 'undefined' && !globalThis.ResizeObserver) {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
}

if (typeof window !== 'undefined') {
  if (!window.matchMedia) {
    window.matchMedia = () => ({ matches: false, media: '', addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent() { return false } })
  }
  if (typeof Element !== 'undefined' && !Element.prototype.scrollTo) {
    Element.prototype.scrollTo = () => {}
  }
  // Avoid jsdom navigation errors for anchor clicks in tests.
  try { Object.defineProperty(window, 'open', { value: vi.fn(), writable: true }) } catch { /* noop */ }
}
