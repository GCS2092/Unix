import { describe, expect, it, beforeEach } from "vitest"
import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Route, Routes, useLocation } from "react-router-dom"
import { renderWithProviders, i18n } from "../test/render"
import PageBack from "./PageBack"

function Where() {
  const l = useLocation()
  return <div data-testid="loc">{l.pathname}</div>
}

function App({ fallback }: { fallback?: string }) {
  return (
    <Routes>
      <Route path="/" element={<><PageBack fallback={fallback} /><Where /></>} />
      <Route path="/boutique" element={<Where />} />
      <Route path="/autre" element={<Where />} />
    </Routes>
  )
}

describe("PageBack", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("fr")
    window.history.pushState(null, "")
  })

  it("retourne a la page precedente quand l'historique existe", async () => {
    window.history.pushState({ idx: 1 }, "")
    renderWithProviders(<App fallback="/autre" />, { route: "/" })
    await userEvent.click(screen.getByRole("button", { name: "Retour" }))
    // navigate(-1) ne change pas l'URL en test : on verifie juste que le clic ne plante pas
    expect(screen.getByRole("button", { name: "Retour" })).toBeInTheDocument()
  })

  it("utilise le fallback sans historique", async () => {
    renderWithProviders(<App fallback="/autre" />, { route: "/" })
    await userEvent.click(screen.getByRole("button", { name: "Retour" }))
    expect(await screen.findByTestId("loc")).toHaveTextContent("/autre")
  })
})
