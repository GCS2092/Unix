import { describe, expect, it } from "vitest"
import { ageFrom, citiesFor, countryOptions, MIN_AGE, MAX_AGE } from "./geo"

describe("ageFrom", () => {
  it("calcule l'age exact", () => {
    const y = new Date().getFullYear()
    expect(ageFrom(`${y}-01-01`)).toBe(0)
    expect(ageFrom(`${y - 30}-06-15`)).toBe(30)
  })

  it("tient compte de l'anniversaire pas encore passe", () => {
    const now = new Date()
    const future = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
    const iso = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, "0")}-${String(future.getDate()).padStart(2, "0")}`
    const y = now.getFullYear() - 20
    expect(ageFrom(`${y}-${iso.slice(5)}`)).toBe(19)
  })

  it("refuse les dates invalides", () => {
    expect(ageFrom("2024-13-40")).toBeNull()
    expect(ageFrom("2024-02-30")).toBeNull()
    expect(ageFrom("pas-une-date")).toBeNull()
    expect(ageFrom("2024-1-1")).toBeNull()
  })
})

describe("citiesFor", () => {
  it("retourne les villes du Senegal", () => {
    expect(citiesFor("SN")).toContain("Dakar")
    expect(citiesFor("SN").length).toBeGreaterThan(10)
  })

  it("retourne vide pour un pays inconnu", () => {
    expect(citiesFor("XX")).toEqual([])
    expect(citiesFor("")).toEqual([])
  })
})

describe("countryOptions", () => {
  it("place les pays prioritaires en tete", () => {
    const { top, all } = countryOptions("fr")
    expect(top[0].code).toBe("SN")
    expect(all.length).toBeGreaterThan(100)
  })

  it("trie la liste complete par nom localise", () => {
    const { all } = countryOptions("fr")
    const names = all.map((c) => c.name)
    expect([...names].sort((a, b) => a.localeCompare(b, "fr"))).toEqual(names)
  })
})

describe("bornes d'age", () => {
  it("expose des bornes coherentes", () => {
    expect(MIN_AGE).toBeLessThan(MAX_AGE)
    expect(MIN_AGE).toBeGreaterThanOrEqual(0)
  })
})
