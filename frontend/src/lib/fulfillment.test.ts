import { describe, expect, it } from "vitest"
import { fulfillmentSteps, fulfillmentLabelKey } from "./fulfillment"

describe("fulfillmentSteps", () => {
  it("retourne le parcours livraison", () => {
    expect(fulfillmentSteps("delivery")).toEqual(["received", "preparing", "shipped", "delivered"])
  })

  it("retourne le parcours retrait", () => {
    expect(fulfillmentSteps("pickup")).toEqual(["received", "preparing", "ready", "delivered"])
  })

  it("retourne vide pour une methode inconnue", () => {
    expect(fulfillmentSteps("download")).toEqual([])
    expect(fulfillmentSteps(null)).toEqual([])
    expect(fulfillmentSteps(undefined)).toEqual([])
  })
})

describe("fulfillmentLabelKey", () => {
  it("utilise picked_up pour delivered + pickup", () => {
    expect(fulfillmentLabelKey("delivered", "pickup")).toBe("fulfillment.picked_up")
  })

  it("utilise le cle standard sinon", () => {
    expect(fulfillmentLabelKey("shipped", "delivery")).toBe("fulfillment.shipped")
    expect(fulfillmentLabelKey("delivered", "delivery")).toBe("fulfillment.delivered")
  })
})
