import { describe, expect, it, vi } from "vitest"
import { useState } from "react"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Field } from "./Field"

function Harness(props: Partial<Parameters<typeof Field>[0]> = {}) {
  const [v, setV] = useState("")
  return <Field label="Email" value={v} onChange={setV} {...props} />
}

describe("Field", () => {
  it("affiche le label et propage la saisie", async () => {
    const onChange = vi.fn()
    render(<Field label="Nom" value="" onChange={onChange} />)
    const input = screen.getByLabelText("Nom")
    await userEvent.type(input, "a")
    expect(onChange).toHaveBeenCalled()
  })

  it("n'affiche pas l'erreur tant que le champ n'est pas touche", async () => {
    render(<Harness error="Requis" />)
    expect(screen.queryByText("Requis")).not.toBeInTheDocument()
    await userEvent.click(screen.getByLabelText("Email"))
    await userEvent.tab()
    expect(screen.getByRole("alert")).toHaveTextContent("Requis")
  })

  it("affiche l'erreur immediatement avec forceShow", () => {
    render(<Field label="Email" value="x" onChange={() => {}} error="Invalide" forceShow />)
    expect(screen.getByRole("alert")).toHaveTextContent("Invalide")
    expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true")
  })

  it("propose une correction cliquable", async () => {
    const onChange = vi.fn()
    render(
      <Field
        label="Email" value="user@gmial.com" onChange={onChange}
        suggestion="user@gmail.com" suggestionLabel="Vouliez-vous dire"
        forceShow
      />,
    )
    await userEvent.click(screen.getByRole("button", { name: "user@gmail.com" }))
    expect(onChange).toHaveBeenCalledWith("user@gmail.com")
  })

  it("affiche le hint quand il n'y a pas d'erreur", () => {
    render(<Field label="Tel" value="" onChange={() => {}} hint="Format international" forceShow />)
    expect(screen.getByText("Format international")).toBeInTheDocument()
  })
})
