import { describe, expect, it, vi } from "vitest"

vi.mock("../i18n", () => ({ default: { t: (_k: string, o?: { defaultValue?: string }) => o?.defaultValue ?? _k } }))

import { getErrorInfo, getErrorMessage } from "./errors"

const axiosErr = (status: number, data: unknown = {}) => ({
  isAxiosError: true,
  response: { status, data },
})

describe("getErrorInfo", () => {
  it("classe une erreur non-axios en unknown", () => {
    const info = getErrorInfo(new Error("x"))
    expect(info.kind).toBe("unknown")
    expect(info.retryable).toBe(false)
  })

  it.each([
    [401, "unauthorized", false],
    [403, "forbidden", false],
    [404, "not_found", false],
    [419, "expired", false],
    [422, "validation", false],
    [429, "rate_limit", true],
    [500, "server", true],
    [503, "server", true],
  ])("statut %i -> kind %s", (status, kind, retryable) => {
    const info = getErrorInfo(axiosErr(status))
    expect(info.kind).toBe(kind)
    expect(info.status).toBe(status)
    expect(info.retryable).toBe(retryable)
  })

  it("remonte le message serveur d'une 422", () => {
    const info = getErrorInfo(axiosErr(422, { errors: { email: ["Email invalide"] } }))
    expect(info.message).toBe("Email invalide")
  })

  it("remonte le message data.message en fallback", () => {
    const info = getErrorInfo(axiosErr(403, { message: "Accès refusé" }))
    expect(info.message).toBe("Accès refusé")
  })

  it("classe un statut exotique en unknown avec message serveur", () => {
    const info = getErrorInfo(axiosErr(418, { message: "Teapot" }))
    expect(info.kind).toBe("unknown")
    expect(info.message).toBe("Teapot")
  })
})

describe("getErrorMessage", () => {
  it("retourne le message de l'erreur", () => {
    expect(getErrorMessage(axiosErr(404))).toBeTruthy()
    expect(getErrorMessage(new Error("x"))).toBeTruthy()
  })
})
