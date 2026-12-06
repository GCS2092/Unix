import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("../api/currency", () => ({
  currencyApi: { rates: vi.fn() },
}))

import { currencyApi } from "../api/currency"
import { BASE_CURRENCY, DEFAULT_RATES } from "../lib/currency"
import { useCurrencyStore } from "./currencyStore"

const api = currencyApi as unknown as { rates: ReturnType<typeof vi.fn> }

beforeEach(() => {
  vi.clearAllMocks()
  useCurrencyStore.setState({ currency: BASE_CURRENCY, rates: DEFAULT_RATES })
  localStorage.clear()
})

describe("useCurrencyStore", () => {
  it("demarre en XOF avec les taux de secours", () => {
    const s = useCurrencyStore.getState()
    expect(s.currency).toBe("XOF")
    expect(s.rates.XOF).toBe(1)
  })

  it("setCurrency change la devise", () => {
    useCurrencyStore.getState().setCurrency("EUR")
    expect(useCurrencyStore.getState().currency).toBe("EUR")
  })

  it("persiste la devise choisie dans localStorage", async () => {
    useCurrencyStore.getState().setCurrency("USD")
    await new Promise((r) => setTimeout(r, 0))
    expect(localStorage.getItem("currency")).toContain("USD")
  })

  it("loadRates fusionne les taux serveur avec les taux de secours", async () => {
    api.rates.mockResolvedValue({ data: { data: { rates: { EUR: 0.001, USD: 0.002 } } } })
    await useCurrencyStore.getState().loadRates()
    const { rates } = useCurrencyStore.getState()
    expect(rates.EUR).toBeCloseTo(0.001)
    expect(rates.USD).toBeCloseTo(0.002)
    expect(rates.XOF).toBe(1)
  })

  it("loadRates garde les taux de secours en cas d'echec", async () => {
    api.rates.mockRejectedValue(new Error("ko"))
    await useCurrencyStore.getState().loadRates()
    expect(useCurrencyStore.getState().rates).toEqual(DEFAULT_RATES)
  })
})
