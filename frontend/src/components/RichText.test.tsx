import { describe, expect, it } from "vitest"
import { render, screen } from "@testing-library/react"
import RichText from "./RichText"

describe("RichText", () => {
  it("renvoie null pour un texte vide", () => {
    const { container } = render(<RichText text={""} />)
    expect(container).toBeEmptyDOMElement()
  })

  it("rend les paragraphes et le gras", () => {
    render(<RichText text={"Bonjour **monde**"} />)
    expect(screen.getByText("monde").tagName).toBe("STRONG")
    expect(screen.getByText(/Bonjour/)).toBeInTheDocument()
  })

  it("rend les titres et les listes", () => {
    const { container } = render(<RichText text={"## Titre\n\n- un\n- deux\n\n1. premier\n2. second"} />)
    expect(screen.getByRole("heading", { name: "Titre" })).toBeInTheDocument()
    expect(container.querySelector("ul")).toBeInTheDocument()
    expect(container.querySelector("ol")).toBeInTheDocument()
    expect(screen.getByText("deux")).toBeInTheDocument()
  })

  it("accepte un texte null", () => {
    const { container } = render(<RichText text={null} />)
    expect(container).toBeEmptyDOMElement()
  })
})
