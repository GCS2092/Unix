import { describe, expect, it } from "vitest"
import { plain } from "./plain"

describe("plain", () => {
  it("retire les titres markdown", () => {
    expect(plain("## Titre\n### Sous-titre")).toBe("Titre Sous-titre")
  })

  it("retire les puces et listes numerotees", () => {
    expect(plain("- premier\n- second\n1. troisieme")).toBe("premier second troisieme")
  })

  it("retire le gras et normalise les espaces", () => {
    expect(plain("du **texte**   en\n\nplus")).toBe("du texte en plus")
  })

  it("gere null et undefined", () => {
    expect(plain(null)).toBe("")
    expect(plain(undefined)).toBe("")
  })

  it("tronque avec ellipsis quand limit > 0", () => {
    expect(plain("un texte assez long", 10)).toBe("un texte…")
    expect(plain("court", 10)).toBe("court")
  })

  it("ne tronque pas quand limit = 0", () => {
    expect(plain("tout le texte", 0)).toBe("tout le texte")
  })
})
