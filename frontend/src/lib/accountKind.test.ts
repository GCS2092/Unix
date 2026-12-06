import { describe, expect, it } from "vitest"
import { accountKind } from "./accountKind"
import type { User } from "../types"

const u = (over: Record<string, unknown>) => over as unknown as User

describe("accountKind", () => {
  it("retourne null sans utilisateur", () => {
    expect(accountKind(null)).toBeNull()
    expect(accountKind(undefined)).toBeNull()
  })

  it("classe les admins par scope", () => {
    expect(accountKind(u({ is_admin: true, admin_scope: "shop" }))).toBe("shop")
    expect(accountKind(u({ is_admin: true, admin_scope: "formation" }))).toBe("formation")
    expect(accountKind(u({ is_admin: true, admin_scope: "instructor" }))).toBe("formation")
    expect(accountKind(u({ is_admin: true, admin_scope: "super" }))).toBe("both")
  })

  it("classe un non-etudiant sans boutique comme formation", () => {
    expect(accountKind(u({ is_student: false, formation_signup: true }))).toBe("formation")
    expect(accountKind(u({ is_student: false, formation_signup: false }))).toBe("shop")
  })

  it("classe un etudiant sans achat boutique comme formation", () => {
    expect(accountKind(u({ is_student: true, has_shop: false }))).toBe("formation")
    expect(accountKind(u({ is_student: true, has_shop: true }))).toBe("both")
  })
})
