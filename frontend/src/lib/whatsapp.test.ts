import { describe, expect, it } from "vitest"
import { getWhatsappNumber, setWhatsappNumber, whatsappUrl, WHATSAPP_NUMBER } from "./whatsapp"

describe("whatsapp", () => {
  it("expose le numero par defaut depuis l'env", () => {
    expect(WHATSAPP_NUMBER).toMatch(/^\d*$/)
    expect(getWhatsappNumber()).toBe(WHATSAPP_NUMBER)
  })

  it("permet de changer le numero courant", () => {
    setWhatsappNumber("221770001122")
    expect(getWhatsappNumber()).toBe("221770001122")
    setWhatsappNumber(WHATSAPP_NUMBER)
  })

  it("construit une URL wa.me avec message encode", () => {
    const url = whatsappUrl("Bonjour, je veux commander", "221770001122")
    expect(url).toBe("https://wa.me/221770001122?text=Bonjour%2C%20je%20veux%20commander")
  })

  it("utilise le numero courant par defaut", () => {
    setWhatsappNumber("221770001122")
    expect(whatsappUrl("salut")).toContain("wa.me/221770001122")
    setWhatsappNumber(WHATSAPP_NUMBER)
  })
})
