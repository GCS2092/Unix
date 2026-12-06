import { beforeEach, describe, expect, it } from "vitest"
import { useRecentStore } from "./recentStore"
import type { RecentProduct } from "./recentStore"

const p = (id: number, slug = `p-${id}`): RecentProduct => ({
  id,
  slug,
  name: `Produit ${id}`,
  price: 1000,
  image: null,
})

beforeEach(() => {
  useRecentStore.getState().clear()
})

describe("useRecentStore", () => {
  it("demarre vide", () => {
    expect(useRecentStore.getState().items).toEqual([])
  })

  it("push ajoute en tete et dedoublonne par id", () => {
    const s = useRecentStore.getState()
    s.push(p(1))
    s.push(p(2))
    s.push(p(1))
    expect(useRecentStore.getState().items.map((x) => x.id)).toEqual([1, 2])
  })

  it("limite a 8 elements", () => {
    const s = useRecentStore.getState()
    for (let i = 1; i <= 10; i++) s.push(p(i))
    expect(useRecentStore.getState().items).toHaveLength(8)
    expect(useRecentStore.getState().items[0].id).toBe(10)
  })

  it("persiste dans localStorage et recharge", () => {
    useRecentStore.getState().push(p(42))
    const raw = localStorage.getItem("recent_products")
    expect(raw).toBeTruthy()
    expect(JSON.parse(raw!).some((x: RecentProduct) => x.id === 42)).toBe(true)
  })

  it("clear vide la liste et le stockage", () => {
    useRecentStore.getState().push(p(1))
    useRecentStore.getState().clear()
    expect(useRecentStore.getState().items).toEqual([])
    expect(localStorage.getItem("recent_products")).toBe("[]")
  })
})
