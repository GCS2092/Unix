import { beforeEach, describe, expect, it, vi } from "vitest"
import type { Cart, CartItem } from "../types"

vi.mock("../api/cart", () => ({
  cartApi: {
    show: vi.fn(),
    add: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  },
}))

import { cartApi } from "../api/cart"
import { useCartStore } from "./cartStore"

const item = (id: number, qty = 1, price = 1000): CartItem => ({
  type: "product",
  id,
  title: `P${id}`,
  slug: `p${id}`,
  quantity: qty,
  unit_price: price,
  line_total: qty * price,
})

const cartOf = (items: CartItem[]): Cart => ({ items, total: items.reduce((n, i) => n + i.line_total, 0) })
const api = cartApi as unknown as Record<string, ReturnType<typeof vi.fn>>

const reset = () =>
  useCartStore.setState({ cart: { items: [], total: 0 }, loading: false, loaded: false, error: null })

beforeEach(() => {
  reset()
  vi.clearAllMocks()
})

describe("useCartStore.fetch", () => {
  it("charge le panier depuis l'API", async () => {
    const cart = cartOf([item(1, 2)])
    api.show.mockResolvedValue({ data: { data: cart } })
    await useCartStore.getState().fetch()
    expect(useCartStore.getState().cart).toEqual(cart)
    expect(useCartStore.getState().loaded).toBe(true)
    expect(useCartStore.getState().loading).toBe(false)
  })

  it("propage l'erreur et la garde dans error", async () => {
    const boom = new Error("reseau")
    api.show.mockRejectedValue(boom)
    await expect(useCartStore.getState().fetch()).rejects.toBe(boom)
    expect(useCartStore.getState().error).toBe(boom)
    expect(useCartStore.getState().loaded).toBe(true)
  })
})

describe("useCartStore.add", () => {
  it("remplace le panier par la reponse serveur", async () => {
    api.add.mockResolvedValue({ data: { data: cartOf([item(1)]) } })
    await useCartStore.getState().add("product", 1)
    expect(useCartStore.getState().cart.items).toHaveLength(1)
    expect(api.add).toHaveBeenCalledWith({ type: "product", id: 1, quantity: undefined })
  })
})

describe("useCartStore.update", () => {
  it("applique la mise a jour de facon optimiste", async () => {
    useCartStore.setState({ cart: cartOf([item(1, 1, 500), item(2, 3, 200)]) })
    let resolve!: (v: unknown) => void
    api.update.mockReturnValue(new Promise((r) => (resolve = r)))

    const p = useCartStore.getState().update("product", 1, 4)
    // etat optimiste immediat
    expect(useCartStore.getState().cart.items[0]).toMatchObject({ quantity: 4, line_total: 2000 })
    expect(useCartStore.getState().cart.total).toBe(2000 + 600)

    resolve({ data: { data: cartOf([item(1, 4, 500), item(2, 3, 200)]) } })
    await p
  })

  it("revient en arriere si le serveur refuse", async () => {
    const before = cartOf([item(1, 1, 500)])
    useCartStore.setState({ cart: before })
    api.update.mockRejectedValue(new Error("ko"))
    await expect(useCartStore.getState().update("product", 1, 9)).rejects.toThrow("ko")
    expect(useCartStore.getState().cart).toEqual(before)
  })
})

describe("useCartStore.remove", () => {
  it("retire l'article de facon optimiste", async () => {
    useCartStore.setState({ cart: cartOf([item(1), item(2, 2, 300)]) })
    api.remove.mockResolvedValue({ data: { data: cartOf([item(2, 2, 300)]) } })
    await useCartStore.getState().remove("product", 1)
    expect(useCartStore.getState().cart.items.map((i) => i.id)).toEqual([2])
  })

  it("restaure le panier en cas d'echec", async () => {
    const before = cartOf([item(1)])
    useCartStore.setState({ cart: before })
    api.remove.mockRejectedValue(new Error("ko"))
    await expect(useCartStore.getState().remove("product", 1)).rejects.toThrow("ko")
    expect(useCartStore.getState().cart).toEqual(before)
  })
})
