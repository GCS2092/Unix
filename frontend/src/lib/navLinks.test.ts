import { describe, expect, it } from "vitest"
import { canSee, shopLinks, learnLinks } from "./navLinks"
import type { NavItem } from "./navLinks"

describe("canSee", () => {
  const publicLink: NavItem = { to: "/x", labelKey: "x", access: "public" }
  const authLink: NavItem = { to: "/y", labelKey: "y", access: "auth" }
  const studentLink: NavItem = { to: "/z", labelKey: "z", access: "student" }

  it("les liens publics sont visibles par tous", () => {
    expect(canSee(publicLink, null)).toBe(true)
    expect(canSee(publicLink, { is_student: true })).toBe(true)
  })

  it("les liens auth exigent un utilisateur", () => {
    expect(canSee(authLink, null)).toBe(false)
    expect(canSee(authLink, { is_student: false })).toBe(true)
  })

  it("les liens student exigent etudiant ou admin non-shop", () => {
    expect(canSee(studentLink, null)).toBe(false)
    expect(canSee(studentLink, { is_student: false })).toBe(false)
    expect(canSee(studentLink, { is_student: true })).toBe(true)
    expect(canSee(studentLink, { is_admin: true, admin_scope: "formation" })).toBe(true)
    expect(canSee(studentLink, { is_admin: true, admin_scope: "shop" })).toBe(false)
    expect(canSee(studentLink, { is_admin: true, admin_scope: null })).toBe(true)
  })
})

describe("listes de navigation", () => {
  it("la boutique expose le catalogue publiquement", () => {
    expect(shopLinks.some((l) => l.to === "/boutique" && l.access === "public")).toBe(true)
  })

  it("les commandes exigent une session", () => {
    const orders = shopLinks.find((l) => l.to === "/commandes")
    expect(orders?.access).toBe("auth")
  })

  it("l'espace formation est reserve aux etudiants", () => {
    expect(learnLinks.every((l) => l.access === "student")).toBe(true)
  })
})
