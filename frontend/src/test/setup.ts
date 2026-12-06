import { vi } from "vitest"

// localStorage en memoire pour les tests Node (zustand persist utilise window.localStorage)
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
