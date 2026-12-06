import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import BackButton from "./BackButton"

describe("BackButton", () => {
  it("declenche onClick et expose son label", async () => {
    const onClick = vi.fn()
    render(<BackButton onClick={onClick} label="Retour" />)
    const btn = screen.getByRole("button", { name: "Retour" })
    await userEvent.click(btn)
    expect(onClick).toHaveBeenCalledOnce()
  })

  it("peut etre desactive", () => {
    render(<BackButton onClick={() => {}} label="Retour" disabled />)
    expect(screen.getByRole("button")).toBeDisabled()
  })
})
