import { beforeEach, describe, expect, it } from "vitest"
import {
  TOURS, autoDisabled, disableAuto, hasSeen, markSeen, resolveTour,
} from "./tours"
import type { User } from "../types"

const user = (over: Partial<User> = {}): User =>
  ({ id: 1, name: "Test", email: "t@t.co", is_admin: false, is_student: false, ...over }) as User

describe("TOURS", () => {
  it("chaque visite a un id unique et des etapes", () => {
    const ids = Object.values(TOURS).map((t) => t.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const t of Object.values(TOURS)) {
      expect(t.steps.length).toBeGreaterThan(0)
      expect(t.version).toBeGreaterThanOrEqual(1)
    }
  })
})

describe("resolveTour", () => {
  it("associe les pages publiques", () => {
    expect(resolveTour("/", null)?.id).toBe("home")
    expect(resolveTour("/boutique", null)?.id).toBe("shop")
    expect(resolveTour("/boutique/mon-produit", null)?.id).toBe("product")
    expect(resolveTour("/panier", null)?.id).toBe("cart")
    expect(resolveTour("/suivi/ABC123", null)?.id).toBe("track_order")
  })

  it("retourne null pour les pages sans visite", () => {
    expect(resolveTour("/connexion", null)).toBeNull()
    expect(resolveTour("/inconnu", null)).toBeNull()
  })

  it("exige un utilisateur pour les pages privees", () => {
    expect(resolveTour("/commandes", null)).toBeNull()
    expect(resolveTour("/commandes", user())?.id).toBe("orders")
    expect(resolveTour("/compte", user())?.id).toBe("account")
  })

  it("redirige les admins hors des visites publiques", () => {
    expect(resolveTour("/", user({ is_admin: true }))).toBeNull()
  })

  it("accepte les slash finaux", () => {
    expect(resolveTour("/boutique/", null)?.id).toBe("shop")
    expect(resolveTour("/", null)?.id).toBe("home")
  })

  it("cartographie les pages admin boutique", () => {
    expect(resolveTour("/admin/boutique/commandes", user({ is_admin: true }))?.id).toBe("admin_shop_orders")
    expect(resolveTour("/admin/boutique/stock", user({ is_admin: true }))?.id).toBe("admin_shop_stock")
  })

  it("refuse l'admin aux espaces non autorises", () => {
    expect(resolveTour("/admin/boutique/commandes", user())).toBeNull()
  })
})

describe("hasSeen / markSeen / autoDisabled", () => {
  beforeEach(() => localStorage.clear())

  it("marque et detecte une visite faite", () => {
    const t = TOURS.home
    expect(hasSeen(t)).toBe(false)
    markSeen(t)
    expect(hasSeen(t)).toBe(true)
  })

  it("le mode auto-desactive est persistant", () => {
    expect(autoDisabled()).toBe(false)
    disableAuto()
    expect(autoDisabled()).toBe(true)
  })
})
