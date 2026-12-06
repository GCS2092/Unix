import { describe, expect, it } from "vitest"
import { statusBadgeClass } from "./orderStatus"

describe("statusBadgeClass", () => {
  it("retourne les classes pour les statuts connus", () => {
    expect(statusBadgeClass("paid")).toContain("success")
    expect(statusBadgeClass("pending")).toContain("accent")
    expect(statusBadgeClass("failed")).toContain("danger")
  })

  it("retourne le style neutre pour un statut inconnu", () => {
    expect(statusBadgeClass("unknown")).toBe("bg-page text-muted")
    expect(statusBadgeClass("")).toBe("bg-page text-muted")
  })
})
