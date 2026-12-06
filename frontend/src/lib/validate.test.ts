import { describe, expect, it } from "vitest"
import { hasLetters, isEmail, isName, phoneDigits, suggestEmail } from "./validate"

describe("isEmail", () => {
  it("accepte les emails valides", () => {
    expect(isEmail("jean@gmail.com")).toBe(true)
    expect(isEmail("a.b+tag@domaine.sn")).toBe(true)
  })

  it("refuse les emails invalides", () => {
    expect(isEmail("jean@gmail")).toBe(false)
    expect(isEmail("jean@gmail..")).toBe(false)
    expect(isEmail("@gmail.com")).toBe(false)
    expect(isEmail("jean@gmail.com.")).toBe(false)
    expect(isEmail("jean..doe@gmail.com")).toBe(false)
    expect(isEmail(".")).toBe(false)
    expect(isEmail("   ")).toBe(false)
  })

  it("ignore les espaces en bordure", () => {
    expect(isEmail("  jean@gmail.com  ")).toBe(true)
  })
})

describe("isName / hasLetters", () => {
  it("accepte les noms avec lettres", () => {
    expect(isName("Marie Diallo")).toBe(true)
    expect(isName("Jean-Luc O'Brien")).toBe(true)
    expect(isName("Moussa Ndiaye")).toBe(true)
  })

  it("refuse les noms trop courts ou sans lettres", () => {
    expect(isName("J")).toBe(false)
    expect(isName("12345")).toBe(false)
    expect(isName("")).toBe(false)
    expect(hasLetters("ab")).toBe(true)
    expect(hasLetters("12")).toBe(false)
  })
})

describe("phoneDigits", () => {
  it("ne garde que les chiffres", () => {
    expect(phoneDigits("+221 77 123 45 67")).toBe("221771234567")
    expect(phoneDigits("abc")).toBe("")
  })
})

describe("suggestEmail", () => {
  it("corrige les domaines proches", () => {
    expect(suggestEmail("jean@gmial.com")).toBe("jean@gmail.com")
    expect(suggestEmail("jean@hotmial.com")).toBe("jean@hotmail.com")
  })

  it("retourne null sans suggestion", () => {
    expect(suggestEmail("jean@gmail.com")).toBeNull()
    expect(suggestEmail("pas-un-email")).toBeNull()
    expect(suggestEmail("@x.com")).toBeNull()
    expect(suggestEmail("jean@domaine-inconnu-abcdef.com")).toBeNull()
  })
})
