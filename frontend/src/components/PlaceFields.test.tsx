import { describe, expect, it, vi, beforeAll } from "vitest"
import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { renderWithProviders } from "../test/render"
import { CityInput, CountrySelect } from "./PlaceFields"
import { countryOptions } from "../lib/geo"

const COUNTRIES = countryOptions("fr")

beforeAll(() => {
  // Pas d'appel reseau vers Open-Meteo dans les tests
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")))
})

describe("CountrySelect", () => {
  it("affiche le placeholder et propage le choix", async () => {
    const onChange = vi.fn()
    renderWithProviders(
      <CountrySelect label="Pays" placeholder="Choisir" value="" onChange={onChange} countries={COUNTRIES} />,
    )
    const select = screen.getByLabelText("Pays")
    expect(select).toHaveValue("")
    await userEvent.selectOptions(select, "SN")
    expect(onChange).toHaveBeenCalledWith("SN")
  })

  it("affiche l'erreur", () => {
    renderWithProviders(
      <CountrySelect label="Pays" placeholder="Choisir" value="" onChange={() => {}} error="Requis" countries={COUNTRIES} />,
    )
    expect(screen.getByText("Requis")).toBeInTheDocument()
  })
})

describe("CityInput", () => {
  it("suggere les villes locales filtrees", async () => {
    const onChange = vi.fn()
    renderWithProviders(
      <CityInput label="Ville" value="pa" onChange={onChange} cities={["Paris", "Lyon", "Pau"]} />,
    )
    const input = screen.getByRole("combobox")
    await userEvent.click(input)
    expect(screen.getByRole("option", { name: "Paris" })).toBeInTheDocument()
    expect(screen.getByRole("option", { name: "Pau" })).toBeInTheDocument()
    expect(screen.queryByRole("option", { name: "Lyon" })).not.toBeInTheDocument()
  })

  it("selectionne une suggestion", async () => {
    const onChange = vi.fn()
    renderWithProviders(
      <CityInput label="Ville" value="Ly" onChange={onChange} cities={["Lyon", "Nice"]} />,
    )
    await userEvent.click(screen.getByRole("combobox"))
    await userEvent.click(screen.getByRole("option", { name: "Lyon" }))
    expect(onChange).toHaveBeenCalledWith("Lyon")
  })

  it("nettoie les espaces a la validation", async () => {
    const onChange = vi.fn()
    renderWithProviders(
      <CityInput label="Ville" value="  Paris  " onChange={onChange} cities={["Paris"]} />,
    )
    const input = screen.getByRole("combobox")
    await userEvent.click(input)
    await userEvent.tab()
    expect(onChange).toHaveBeenCalledWith("Paris")
  })
})
