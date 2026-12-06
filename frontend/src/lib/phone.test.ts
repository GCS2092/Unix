import { describe, expect, it } from "vitest"
import {
  composePhone,
  countryFromValue,
  isPhone,
  isValidSnPhone,
  nationalFromValue,
  normalizePhone,
  parseSnPhone,
  sanitizePhoneInput,
  splitInternational,
} from "./phone"

describe("isPhone / normalizePhone", () => {
  it("valide un numero senegalais", () => {
    expect(isPhone("+221 77 123 45 67")).toBe(true)
    expect(isPhone("771234567")).toBe(true)
  })

  it("refuse un numero invalide", () => {
    expect(isPhone("123")).toBe(false)
    expect(isPhone("")).toBe(false)
  })

  it("normalise vers le format international", () => {
    expect(normalizePhone("77 123 45 67")).toBe("+221771234567")
    expect(normalizePhone("+221 77 123 45 67")).toBe("+221771234567")
  })

  it("conserve la saisie brute si invalide", () => {
    expect(normalizePhone("abc")).toBe("abc")
  })
})

describe("composePhone", () => {
  it("compose un numero national senegalais", () => {
    expect(composePhone("SN", "77 123 45 67")).toBe("+221771234567")
  })

  it("retourne vide pour saisie vide", () => {
    expect(composePhone("SN", "   ")).toBe("")
  })

  it("respecte un numero international colle", () => {
    expect(composePhone("SN", "+33612345678")).toBe("+33612345678")
  })
})

describe("splitInternational", () => {
  it("detecte le pays d'un numero international", () => {
    const r = splitInternational("+221771234567")
    expect(r?.country).toBe("SN")
  })

  it("retourne null sans indicatif +", () => {
    expect(splitInternational("771234567")).toBeNull()
  })
})

describe("countryFromValue / nationalFromValue", () => {
  it("retrouve le pays d'une valeur complete", () => {
    expect(countryFromValue("+221771234567", "FR")).toBe("SN")
    expect(countryFromValue("077123456", "SN")).toBe("SN")
  })

  it("extrait la partie nationale", () => {
    expect(nationalFromValue("+221771234567", "SN")).toBe("77 123 45 67")
    expect(nationalFromValue("", "SN")).toBe("")
  })
})

describe("parseSnPhone / isValidSnPhone", () => {
  it("formate et lie un numero SN valide", () => {
    const info = parseSnPhone("77 123 45 67")
    expect(info.valid).toBe(true)
    expect(info.href).toBe("tel:+221771234567")
  })

  it("marque invalide sans lien tel", () => {
    const info = parseSnPhone("12")
    expect(info.valid).toBe(false)
    expect(info.href).toBeNull()
  })

  it("isValidSnPhone exige le Senegal", () => {
    expect(isValidSnPhone("+221771234567")).toBe(true)
    expect(isValidSnPhone("+33612345678")).toBe(false)
  })
})

describe("sanitizePhoneInput", () => {
  it("ne garde que chiffres, espaces et + initial", () => {
    expect(sanitizePhoneInput("+221 77 abc-123")).toBe("+221 77 123")
    expect(sanitizePhoneInput("tel: 77 123")).toBe(" 77 123")
  })

  it("limite a 20 caracteres", () => {
    expect(sanitizePhoneInput("1".repeat(30))).toHaveLength(20)
  })
})
