import { describe, expect, it } from "vitest"
import { getFieldErrors } from "./fieldErrors"

const axiosErr = (data: unknown) => ({ isAxiosError: true, response: { data } })

describe("getFieldErrors", () => {
  it("extrait le premier message par champ", () => {
    const err = axiosErr({ errors: { email: ["Email requis", "Format invalide"], name: ["Nom requis"] } })
    expect(getFieldErrors(err)).toEqual({ email: "Email requis", name: "Nom requis" })
  })

  it("retourne vide sans erreurs 422", () => {
    expect(getFieldErrors(axiosErr({ message: "Erreur" }))).toEqual({})
    expect(getFieldErrors(axiosErr(null))).toEqual({})
  })

  it("retourne vide pour une erreur non-axios", () => {
    expect(getFieldErrors(new Error("boom"))).toEqual({})
    expect(getFieldErrors(null)).toEqual({})
    expect(getFieldErrors("string")).toEqual({})
  })
})
