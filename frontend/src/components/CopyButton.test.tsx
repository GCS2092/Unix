import { describe, expect, it, vi, beforeEach } from "vitest"
import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { renderWithProviders, i18n } from "../test/render"
import CopyButton from "./CopyButton"

describe("CopyButton", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("fr")
  })

  it("copie la valeur et confirme", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })
    renderWithProviders(<CopyButton value="ABC-123" />)

    await userEvent.click(screen.getByRole("button", { name: "Copier" }))
    expect(writeText).toHaveBeenCalledWith("ABC-123")
    await waitFor(() => expect(screen.getByRole("button")).toHaveTextContent("Copié"))
  })

  it("reste silencieux si le presse-papiers echoue", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("denied"))
    Object.assign(navigator, { clipboard: { writeText } })
    renderWithProviders(<CopyButton value="X" />)
    await userEvent.click(screen.getByRole("button", { name: "Copier" }))
    await waitFor(() => expect(writeText).toHaveBeenCalled())
    expect(screen.getByRole("button")).toHaveTextContent("Copier")
  })
})
