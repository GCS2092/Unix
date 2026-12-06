import { describe, expect, it } from "vitest"
import { adminHome, adminPaths, adminScopeOf, canAccessSpace, isInstructor, legacyAdminPath, type AdminScope } from "./adminPaths"

const admin = (scope?: AdminScope | null) => ({ is_admin: true, admin_scope: scope ?? null })

describe("adminScopeOf", () => {
  it("retourne null hors admin", () => {
    expect(adminScopeOf(null)).toBeNull()
    expect(adminScopeOf({ is_admin: false, admin_scope: "super" })).toBeNull()
  })

  it("defaut super quand scope absent", () => {
    expect(adminScopeOf(admin())).toBe("super")
    expect(adminScopeOf(admin("shop"))).toBe("shop")
  })
})

describe("canAccessSpace", () => {
  it("refuse les non-admins", () => {
    expect(canAccessSpace(null, "shop")).toBe(false)
  })

  it("super accede a tout sauf systeme sans scope? non : super passe partout", () => {
    expect(canAccessSpace(admin("super"), "shop")).toBe(true)
    expect(canAccessSpace(admin("super"), "system")).toBe(true)
  })

  it("un scope restreint n'accede qu'a son espace", () => {
    expect(canAccessSpace(admin("shop"), "shop")).toBe(true)
    expect(canAccessSpace(admin("shop"), "formation")).toBe(false)
    expect(canAccessSpace(admin("shop"), "system")).toBe(false)
  })

  it("instructor n'accede qu'a formation", () => {
    expect(canAccessSpace(admin("instructor"), "formation")).toBe(true)
    expect(canAccessSpace(admin("instructor"), "shop")).toBe(false)
  })
})

describe("adminHome / isInstructor", () => {
  it("envoie formation et instructor vers formation, les autres vers boutique", () => {
    expect(adminHome(admin("formation"))).toBe(adminPaths.formation.dashboard)
    expect(adminHome(admin("instructor"))).toBe(adminPaths.formation.dashboard)
    expect(adminHome(admin("shop"))).toBe(adminPaths.shop.dashboard)
    expect(isInstructor(admin("instructor"))).toBe(true)
    expect(isInstructor(admin("super"))).toBe(false)
  })
})

describe("legacyAdminPath", () => {
  it("redirige les anciennes URL admin", () => {
    expect(legacyAdminPath("/admin/produits")).toBe(`${adminPaths.shop.products}`)
    expect(legacyAdminPath("/admin/cours", "?x=1")).toBe(`${adminPaths.formation.courses}?x=1`)
  })

  it("retourne null hors /admin ou chemin inconnu", () => {
    expect(legacyAdminPath("/boutique")).toBeNull()
    expect(legacyAdminPath("/admin/inconnu")).toBeNull()
    expect(legacyAdminPath("/admin")).toBeNull()
  })

  it("conserve le sous-chemin", () => {
    expect(legacyAdminPath("/admin/commandes/42")).toBe(`${adminPaths.shop.orders}/42`)
  })
})
