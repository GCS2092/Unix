import "@testing-library/jest-dom/vitest"
import { cleanup } from "@testing-library/react"
import { afterEach, vi } from "vitest"

afterEach(() => cleanup())

// jsdom n'implemente pas scrollIntoView
if (typeof Element !== "undefined" && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {}
}

// localStorage en memoire pour les tests Node (zustand persist utilise window.localStorage)
// Sous jsdom, window.localStorage existe deja : on ne stubbe que si absent.
if (typeof window === "undefined" || !window.localStorage) {
  const mem = new Map<string, string>()

  const storage = {
    getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
    setItem: (k: string, v: string) => void mem.set(k, String(v)),
    removeItem: (k: string) => void mem.delete(k),
    clear: () => mem.clear(),
    key: () => null,
    get length() {
      return mem.size
    },
  }

  vi.stubGlobal("localStorage", storage)
  vi.stubGlobal("window", { localStorage: storage })
}
