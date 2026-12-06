import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import Button from "./Button"

describe("Button", () => {
  it("rend le contenu et repond au clic", async () => {
    const onClick = vi.fn()
    render(<Button onClick={onClick}>Acheter</Button>)
    await userEvent.click(screen.getByRole("button", { name: "Acheter" }))
    expect(onClick).toHaveBeenCalledOnce()
  })

  it("est desactive pendant le chargement et expose aria-busy", () => {
    render(<Button loading>Envoyer</Button>)
    const btn = screen.getByRole("button")
    expect(btn).toBeDisabled()
    expect(btn).toHaveAttribute("aria-busy", "true")
  })

  it("respecte disabled et le type par defaut", () => {
    render(<Button disabled>OK</Button>)
    const btn = screen.getByRole("button")
    expect(btn).toBeDisabled()
    expect(btn).toHaveAttribute("type", "button")
  })

  it("accepte type=submit", () => {
    render(<Button type="submit">Valider</Button>)
    expect(screen.getByRole("button")).toHaveAttribute("type", "submit")
  })
})
