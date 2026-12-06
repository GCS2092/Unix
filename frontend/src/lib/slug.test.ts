import { describe, expect, it } from "vitest"
import { slugify } from "./slug"

describe("slugify", () => {
  it("met en minuscules et remplace les espaces par des tirets", () => {
    expect(slugify("Bonjour Le Monde")).toBe("bonjour-le-monde")
  })

  it("retire les accents", () => {
    expect(slugify("Été à Dakar")).toBe("ete-a-dakar")
    expect(slugify("Café crème")).toBe("cafe-creme")
  })

  it("garde les chiffres et collapse les separateurs", () => {
    expect(slugify("Pack  2 --- Zones!")).toBe("pack-2-zones")
  })

  it("ne commence ni ne finit par un tiret", () => {
    expect(slugify("--Hello--")).toBe("hello")
    expect(slugify("  test  ")).toBe("test")
  })

  it("retourne le fallback quand rien d'exploitable", () => {
    expect(slugify("")).toBe("certificat")
    expect(slugify("?!")).toBe("certificat")
    expect(slugify("   ")).toBe("certificat")
  })

  it("gere les caracteres non latins", () => {
    expect(slugify("Formation العربية 2026")).toBe("formation-2026")
  })
})
