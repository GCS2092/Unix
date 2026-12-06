import { describe, expect, it } from "vitest"
import { formatPrice } from "./format"
import { formatMoney, DEFAULT_RATES } from "./currency"

describe("formatPrice", () => {
  it("formate XOF en FCFA", () => {
    expect(formatPrice(15000)).toBe("15 000 FCFA")
  })

  it("formate les autres devises avec leur code", () => {
    expect(formatPrice(100, "EUR")).toBe("100 EUR")
    expect(formatPrice(100, "USD")).toBe("100 USD")
  })
})

describe("formatMoney", () => {
  it("convertit XOF sans fraction", () => {
    expect(formatMoney(20000, "XOF", DEFAULT_RATES, "fr-FR")).toMatch(/20.?000 FCFA/)
  })

  it("convertit vers EUR via les taux", () => {
    const out = formatMoney(655.957, "EUR", DEFAULT_RATES, "fr-FR")
    expect(out).toContain("€")
  })

  it("utilise un taux absent = 1 par defaut", () => {
    expect(formatMoney(1000, "XOF", {}, "fr-FR")).toMatch(/1.?000 FCFA/)
  })
})
