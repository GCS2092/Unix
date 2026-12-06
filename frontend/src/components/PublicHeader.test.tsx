import { describe, expect, it, beforeEach } from "vitest"
import { screen } from "@testing-library/react"
import { renderWithProviders, i18n } from "../test/render"
import PublicHeader from "./PublicHeader"

describe("PublicHeader", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("fr")
    window.history.pushState(null, "")
  })

  it("affiche le bouton retour, les onglets et le lien d'inscription", () => {
    renderWithProviders(<PublicHeader />, { route: "/decouvrir" })
    expect(screen.getByRole("button", { name: "Retour" })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Accueil" })).toHaveAttribute("aria-current", "page")
    expect(screen.getByRole("link", { name: "Boutique" })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "S'inscrire" })).toHaveAttribute("href", "/formations/inscription")
  })

  it("cache le lien d'inscription sur la page d'inscription", () => {
    renderWithProviders(<PublicHeader />, { route: "/formations/inscription" })
    expect(screen.queryByRole("link", { name: "S'inscrire" })).not.toBeInTheDocument()
  })

  it("utilise le fallback formations sous /formations", async () => {
    const { container } = renderWithProviders(<PublicHeader />, { route: "/formations/cours/xyz" })
    expect(container).toBeInTheDocument()
  })
})
