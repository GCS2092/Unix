import { describe, expect, it, vi } from "vitest"
import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { renderWithProviders } from "../test/render"
import ShopFilterSheet, { type ShopFilters } from "./ShopFilterSheet"
import type { CategoryInfo } from "../api/catalog"

const INITIAL: ShopFilters = { category: "", stock: false, fresh: false, min: "", max: "" }
const CATEGORIES = [
  { id: 1, slug: "vetements", name: "Vêtements", products_count: 4 },
  { id: 2, slug: "video", name: "Vidéo", products_count: 0 },
] as CategoryInfo[]

function setup(over: Partial<Parameters<typeof ShopFilterSheet>[0]> = {}) {
  const onApply = vi.fn()
  const onClose = vi.fn()
  renderWithProviders(
    <ShopFilterSheet initial={INITIAL} categories={CATEGORIES} fr onApply={onApply} onClose={onClose} {...over} />,
    { withRouter: false, withQuery: false },
  )
  return { onApply, onClose }
}

describe("ShopFilterSheet", () => {
  it("bascule les interrupteurs", async () => {
    setup()
    const stock = screen.getByRole("switch", { name: /En stock uniquement/ })
    expect(stock).toHaveAttribute("aria-checked", "false")
    await userEvent.click(stock)
    expect(stock).toHaveAttribute("aria-checked", "true")
  })

  it("signale un prix min superieur au max et bloque l'application", async () => {
    const { onApply } = setup()
    await userEvent.type(screen.getByLabelText("Prix minimum"), "5000")
    await userEvent.type(screen.getByLabelText("Prix maximum"), "1000")
    expect(screen.getByRole("alert")).toHaveTextContent("dépasse")
    expect(screen.getByRole("button", { name: "Appliquer les filtres" })).toBeDisabled()
    expect(onApply).not.toHaveBeenCalled()
  })

  it("applique les filtres saisis", async () => {
    const { onApply } = setup()
    await userEvent.click(screen.getByRole("switch", { name: /Nouveautés/ }))
    await userEvent.type(screen.getByLabelText("Prix minimum"), "1500")
    await userEvent.click(screen.getByRole("radio", { name: /Vêtements/ }))
    await userEvent.click(screen.getByRole("button", { name: "Appliquer les filtres" }))
    expect(onApply).toHaveBeenCalledWith({ category: "vetements", stock: false, fresh: true, min: "1500", max: "" })
  })

  it("reinitialise le brouillon", async () => {
    const { onApply } = setup({ initial: { ...INITIAL, stock: true, min: "100" } })
    await userEvent.click(screen.getByRole("button", { name: "Réinitialiser" }))
    await userEvent.click(screen.getByRole("button", { name: "Appliquer les filtres" }))
    expect(onApply).toHaveBeenCalledWith(INITIAL)
  })

  it("ferme avec Echap", async () => {
    const { onClose } = setup()
    await userEvent.keyboard("{Escape}")
    expect(onClose).toHaveBeenCalled()
  })
})
