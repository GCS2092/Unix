import { describe, expect, it, beforeEach } from "vitest"
import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { renderWithProviders, i18n } from "../test/render"
import Gallery from "./Gallery"

const IMAGES = ["/a.jpg", "/b.jpg", "/c.jpg"]

describe("Gallery", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("fr")
  })

  it("affiche l'image principale et le compteur", () => {
    renderWithProviders(<Gallery images={IMAGES} alt="Produit" />)
    expect(screen.getByText("1 / 3")).toBeInTheDocument()
  })

  it("n'affiche ni flèches ni compteur avec une seule image", () => {
    renderWithProviders(<Gallery images={["/a.jpg"]} alt="Produit" />)
    expect(screen.queryByText("/ 2")).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Image suivante" })).not.toBeInTheDocument()
  })

  it("retombe sur ProductImage vide sans image", () => {
    renderWithProviders(<Gallery images={[]} alt="Produit" />)
    expect(screen.getByText("Pas d'image")).toBeInTheDocument()
  })

  it("ouvre la visionneuse et navigue au clavier", async () => {
    renderWithProviders(<Gallery images={IMAGES} alt="Produit" />)
    await userEvent.click(screen.getByRole("button", { name: "Agrandir l'image" }))
    const dialog = screen.getByRole("dialog")
    expect(dialog).toBeInTheDocument()

    await userEvent.keyboard("{ArrowRight}")
    expect(screen.getAllByText("2 / 3").length).toBeGreaterThan(0)

    await userEvent.keyboard("{Escape}")
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  })

  it("change d'image via les vignettes", async () => {
    renderWithProviders(<Gallery images={IMAGES} alt="Produit" />)
    await userEvent.click(screen.getByRole("button", { name: "Produit 3" }))
    expect(screen.getByText("3 / 3")).toBeInTheDocument()
  })
})
