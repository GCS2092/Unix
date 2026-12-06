import { describe, expect, it } from "vitest"
import { useTourStore } from "./tourStore"
import { useDrawerStore } from "./drawerStore"

describe("useTourStore", () => {
  it("demarre inactif", () => {
    expect(useTourStore.getState().active).toBe(false)
  })

  it("setActive bascule l'etat", () => {
    useTourStore.getState().setActive(true)
    expect(useTourStore.getState().active).toBe(true)
    useTourStore.getState().setActive(false)
  })

  it("restart incremente le compteur manuel", () => {
    const before = useTourStore.getState().manual
    useTourStore.getState().restart()
    useTourStore.getState().restart()
    expect(useTourStore.getState().manual).toBe(before + 2)
  })
})

describe("useDrawerStore", () => {
  it("show/hide basculent open", () => {
    useDrawerStore.getState().hide()
    expect(useDrawerStore.getState().open).toBe(false)
    useDrawerStore.getState().show()
    expect(useDrawerStore.getState().open).toBe(true)
    useDrawerStore.getState().hide()
  })
})
