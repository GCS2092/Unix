import { describe, expect, it, beforeEach } from "vitest"
import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { renderWithProviders, i18n } from "../test/render"
import ProgramAccordion from "./ProgramAccordion"

const TEXT = "Intro du programme.\n\n## Module 1\nContenu un.\n\n## Module 2\nContenu deux."

describe("ProgramAccordion", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("fr")
  })

  it("rend le texte brut quand il n'y a pas de sections", () => {
    renderWithProviders(<ProgramAccordion text="Simple paragraphe." />)
    expect(screen.getByText("Simple paragraphe.")).toBeInTheDocument()
    expect(screen.queryByRole("list")).not.toBeInTheDocument()
  })

  it("ouvre le premier module par defaut et replie au clic", async () => {
    renderWithProviders(<ProgramAccordion text={TEXT} />)
    const first = screen.getByRole("button", { name: /Module 1/ })
    expect(first).toHaveAttribute("aria-expanded", "true")

    await userEvent.click(first)
    expect(first).toHaveAttribute("aria-expanded", "false")
  })

  it("tout deplie puis tout replie", async () => {
    renderWithProviders(<ProgramAccordion text={TEXT} />)
    await userEvent.click(screen.getByRole("button", { name: "Tout déplier" }))
    expect(screen.getByRole("button", { name: /Module 2/ })).toHaveAttribute("aria-expanded", "true")

    await userEvent.click(screen.getByRole("button", { name: "Tout replier" }))
    expect(screen.getByRole("button", { name: /Module 1/ })).toHaveAttribute("aria-expanded", "false")
  })
})
