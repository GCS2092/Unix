import { afterEach, describe, expect, it, vi } from "vitest"
import { confirmAction, useConfirmStore } from "./confirmStore"

afterEach(() => {
  // referme toute boite restee ouverte
  useConfirmStore.getState().close(false, "")
})

describe("useConfirmStore", () => {
  it("ne montre rien au depart", () => {
    expect(useConfirmStore.getState().current).toBeNull()
  })

  it("ask ouvre la boite et close resout la promesse", async () => {
    const p = useConfirmStore.getState().ask({ title: "Supprimer ?", danger: true })
    const current = useConfirmStore.getState().current
    expect(current?.title).toBe("Supprimer ?")
    expect(current?.danger).toBe(true)

    useConfirmStore.getState().close(true, "parce que")
    await expect(p).resolves.toEqual({ ok: true, reason: "parce que", extra: undefined })
    expect(useConfirmStore.getState().current).toBeNull()
  })

  it("close(false) annule", async () => {
    const p = confirmAction({ title: "Continuer ?" })
    useConfirmStore.getState().close(false, "")
    await expect(p).resolves.toMatchObject({ ok: false })
  })

  it("un second ask resolv le premier en annulation", async () => {
    const first = confirmAction({ title: "Un" })
    const second = confirmAction({ title: "Deux" })
    await expect(first).resolves.toMatchObject({ ok: false })
    expect(useConfirmStore.getState().current?.title).toBe("Deux")
    useConfirmStore.getState().close(true, "")
    await expect(second).resolves.toMatchObject({ ok: true })
  })

  it("close propage le flag extra", async () => {
    const p = confirmAction({ title: "Envoyer ?" })
    useConfirmStore.getState().close(false, "", true)
    await expect(p).resolves.toMatchObject({ extra: true })
  })
})
