import { describe, expect, it, vi } from "vitest"
import { useState } from "react"
import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { renderWithProviders } from "../test/render"
import PhoneField from "./PhoneIntl"
import type { CountryCode } from "libphonenumber-js/min"

const OPTIONS = [
  { code: "SN", name: "Sénégal", dial: "221" },
  { code: "FR", name: "France", dial: "33" },
  { code: "CI", name: "Côte d'Ivoire", dial: "225" },
]

function Harness(props: Partial<Parameters<typeof PhoneField>[0]> = {}) {
  const [v, setV] = useState("")
  const [c, setC] = useState<CountryCode>("SN")
  return (
    <PhoneField
      label="Téléphone" value={v} onChange={setV}
      country={c} onCountry={setC} options={OPTIONS}
      {...props}
    />
  )
}

describe("PhoneField", () => {
  it("affiche le label et l'indicatif du pays", () => {
    renderWithProviders(<Harness />)
    expect(screen.getByLabelText("Téléphone")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Indicatif du pays/ })).toHaveTextContent("+221")
  })

  it("formate la saisie via AsYouType", async () => {
    renderWithProviders(<Harness />)
    const input = screen.getByLabelText("Téléphone")
    await userEvent.type(input, "771234567")
    expect(input).not.toHaveValue("")
  })

  it("ouvre la liste des pays et filtre par recherche", async () => {
    renderWithProviders(<Harness />)
    await userEvent.click(screen.getByRole("button", { name: /Indicatif du pays/ }))
    expect(screen.getAllByRole("option").length).toBe(3)

    await userEvent.type(screen.getByRole("searchbox"), "france")
    const options = screen.getAllByRole("option")
    expect(options).toHaveLength(1)
    expect(options[0]).toHaveTextContent("France")
  })

  it("change de pays en cliquant une option", async () => {
    const onCountry = vi.fn()
    renderWithProviders(<Harness country="SN" onCountry={onCountry} />)
    await userEvent.click(screen.getByRole("button", { name: /Indicatif du pays/ }))
    await userEvent.click(screen.getByRole("option", { name: /France/ }))
    expect(onCountry).toHaveBeenCalledWith("FR")
  })

  it("affiche l'erreur et masque l'aide", () => {
    renderWithProviders(<Harness error="Numéro invalide" />)
    expect(screen.getByText("Numéro invalide")).toBeInTheDocument()
    expect(screen.queryByText(/Sans le 0 initial/)).not.toBeInTheDocument()
  })
})
