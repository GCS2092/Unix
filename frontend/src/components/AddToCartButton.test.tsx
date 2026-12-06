import { describe, expect, it, vi, beforeEach } from "vitest"
import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { renderWithProviders, i18n } from "../test/render"
import { useCartStore } from "../stores/cartStore"
import { useDrawerStore } from "../stores/drawerStore"
import AddToCartButton from "./AddToCartButton"

vi.mock("../api/cart", () => ({
  cartApi: {
    show: vi.fn(),
    add: vi.fn().mockResolvedValue({ data: { data: { items: [], total: 0 } } }),
    update: vi.fn(),
    remove: vi.fn(),
  },
}))

describe("AddToCartButton", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("fr")
    useCartStore.setState({ cart: { items: [], total: 0 } })
    useDrawerStore.setState({ open: false })
  })

  it("affiche 'Rupture' desactive quand le stock est epuise", () => {
    renderWithProviders(<AddToCartButton type="product" id={1} inStock={false} />)
    expect(screen.getByRole("button")).toBeDisabled()
  })

  it("ajoute au panier et ouvre le tiroir", async () => {
    const show = vi.spyOn(useDrawerStore.getState(), "show")
    renderWithProviders(<AddToCartButton type="product" id={7} quantity={2} />)
    await userEvent.click(screen.getByRole("button"))
    await vi.waitFor(() => expect(show).toHaveBeenCalled())
  })

  it("affiche l'etat 'ajoute' apres le clic", async () => {
    renderWithProviders(<AddToCartButton type="product" id={3} />)
    await userEvent.click(screen.getByRole("button"))
    expect(await screen.findByRole("button", { name: "Ajouté ✓" })).toBeInTheDocument()
  })
})
