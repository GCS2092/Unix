import { describe, expect, it, vi, beforeEach } from "vitest"
import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { renderWithProviders, i18n } from "../test/render"
import type { Faq } from "../api/faq"
import FaqAccordion from "./FaqAccordion"

vi.mock("../api/faq", () => ({
  faqApi: {
    publicList: vi.fn(),
  },
}))

import { faqApi } from "../api/faq"

const FAQS: Faq[] = [
  {
    id: 1, space: "shop", position: 1, is_published: true,
    category_fr: "Livraison", category_en: "Delivery",
    question_fr: "Quels sont les délais ?", answer_fr: "Sous 3 jours.",
    question_en: "What are the delays?", answer_en: "Within 3 days.",
  },
  {
    id: 2, space: "shop", position: 2, is_published: true,
    category_fr: "Paiement", category_en: "Payment",
    question_fr: "Quels moyens de paiement ?", answer_fr: "Mobile Money et carte.",
    question_en: "Which payment methods?", answer_en: "Mobile Money and card.",
    product_id: 9,
  },
]

describe("FaqAccordion", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("fr")
    vi.mocked(faqApi.publicList).mockResolvedValue({ data: { data: FAQS } } as never)
  })

  it("affiche les questions ciblees en premier", async () => {
    renderWithProviders(<FaqAccordion space="shop" productId={9} />)
    await waitFor(() => expect(screen.getByText("Quels moyens de paiement ?")).toBeInTheDocument())
    const items = screen.getAllByRole("button").filter((b) => b.hasAttribute("aria-expanded"))
    expect(items[0]).toHaveTextContent("Quels moyens de paiement ?")
  })

  it("filtre via la recherche", async () => {
    renderWithProviders(<FaqAccordion space="shop" />)
    await waitFor(() => expect(screen.getByText("Quels sont les délais ?")).toBeInTheDocument())
    await userEvent.type(screen.getByRole("searchbox"), "paiement")
    expect(screen.queryByText("Quels sont les délais ?")).not.toBeInTheDocument()
    expect(screen.getByText("Quels moyens de paiement ?")).toBeInTheDocument()
  })

  it("ouvre et replie une question", async () => {
    renderWithProviders(<FaqAccordion space="shop" />)
    await waitFor(() => expect(screen.getByText("Quels sont les délais ?")).toBeInTheDocument())
    const btn = screen.getByRole("button", { name: /Quels sont les délais/ })
    await userEvent.click(btn)
    expect(btn).toHaveAttribute("aria-expanded", "true")
    expect(screen.getByText("Sous 3 jours.")).toBeInTheDocument()
  })
})
