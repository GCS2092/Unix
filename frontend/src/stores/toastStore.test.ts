import { afterEach, describe, expect, it, vi } from "vitest"
import { useToastStore } from "./toastStore"

afterEach(() => {
  vi.useRealTimers()
  useToastStore.setState({ toasts: [] })
})

describe("useToastStore", () => {
  it("push ajoute un toast", () => {
    useToastStore.getState().push("success", "Enregistre")
    const t = useToastStore.getState().toasts
    expect(t).toHaveLength(1)
    expect(t[0]).toMatchObject({ kind: "success", message: "Enregistre" })
  })

  it("ignore les messages en double", () => {
    useToastStore.getState().push("info", "Identique")
    useToastStore.getState().push("info", "Identique")
    expect(useToastStore.getState().toasts).toHaveLength(1)
  })

  it("garde au plus 3 toasts", () => {
    for (const m of ["a", "b", "c", "d"]) useToastStore.getState().push("info", m)
    expect(useToastStore.getState().toasts.map((t) => t.message)).toEqual(["b", "c", "d"])
  })

  it("dismiss retire le toast", () => {
    useToastStore.getState().push("info", "x")
    const id = useToastStore.getState().toasts[0].id
    useToastStore.getState().dismiss(id)
    expect(useToastStore.getState().toasts).toHaveLength(0)
  })

  it("auto-dismiss apres le delai selon le type", () => {
    vi.useFakeTimers()
    useToastStore.getState().push("success", "ok")
    vi.advanceTimersByTime(3600)
    expect(useToastStore.getState().toasts).toHaveLength(0)

    useToastStore.getState().push("error", "ko")
    vi.advanceTimersByTime(3600)
    expect(useToastStore.getState().toasts).toHaveLength(1)
    vi.advanceTimersByTime(3000)
    expect(useToastStore.getState().toasts).toHaveLength(0)
  })
})
