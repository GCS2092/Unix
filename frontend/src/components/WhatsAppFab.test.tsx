import { describe, expect, it, vi, beforeEach } from "vitest"
import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { renderWithProviders, i18n } from "../test/render"
import WhatsAppFab from "./WhatsAppFab"

vi.mock("../hooks/useSiteInfo", () => ({
  useWhatsappNumber: () => "221770000000",
}))

vi.mock("../api/catalog", () => ({
  catalogApi: {
    products: vi.fn().mockResolvedValue({
      data: {
        data: [
          { id: 1, name: "Chemise Unix", slug: "chemise-unix", price: 15000, share_url: "/boutique/chemise-unix" },
        ],
      },
    }),
  },
}))

describe("WhatsAppFab", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("fr")
  })

  it("ouvre le menu et propose les options", async () => {
    renderWithProviders(<WhatsAppFab />, { route: "/" })
    await userEvent.click(screen.getByRole("button", { name: "Écrire sur WhatsApp" }))
    expect(await screen.findByRole("dialog")).toBeInTheDocument()
    expect(screen.getByText("Comment pouvons-nous vous aider ?")).toBeInTheDocument()
    expect(screen.getByText(/Proposez-vous des formations/)).toBeInTheDocument()
  })

  it("mene a l'ecran formations avec un lien WhatsApp", async () => {
    renderWithProviders(<WhatsAppFab />, { route: "/" })
    await userEvent.click(screen.getByRole("button", { name: "Écrire sur WhatsApp" }))
    await userEvent.click(await screen.findByText(/Proposez-vous des formations/))

    const send = await screen.findByRole("link", { name: /Envoyer sur WhatsApp/ })
    expect(send).toHaveAttribute("href", expect.stringContaining("wa.me"))
  })

  it("permet de choisir un produit puis de continuer", async () => {
    renderWithProviders(<WhatsAppFab />, { route: "/" })
    await userEvent.click(screen.getByRole("button", { name: "Écrire sur WhatsApp" }))
    await userEvent.click(await screen.findByText(/renseignements sur un produit/))

    const checkbox = await screen.findByRole("checkbox")
    await userEvent.click(checkbox)

    await userEvent.click(screen.getByRole("button", { name: /Continuer \(1\)/ }))
    expect(await screen.findByText("Chemise Unix")).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByRole("link", { name: /Envoyer sur WhatsApp/ })).toHaveAttribute(
        "href",
        expect.stringContaining("wa.me"),
      ),
    )
  })
})
