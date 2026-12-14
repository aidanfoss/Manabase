import { describe, it, expect } from "vitest";
import * as backend from "../utils/cardHelpers.js";
import * as frontend from "../../frontend/src/utils/cardHelpers.js";

const name = "Joined Researchers // Secret Rendezvous";
const prepared = {
  name,
  layout: "prepare",
  image_uris: { normal: "front.jpg" },
  card_faces: [{ name: "Joined Researchers" }, { name: "Secret Rendezvous" }],
};
const mdfc = {
  name: "Boggart Trawler // Boggart Bog",
  layout: "modal_dfc",
  card_faces: [
    { name: "Boggart Trawler", image_uris: { normal: "a.jpg" } },
    { name: "Boggart Bog", image_uris: { normal: "b.jpg" } },
  ],
};

describe("prepare layout cards", () => {
  it("are single-faced on the backend", () => {
    expect(backend.isDoubleFacedCard(prepared)).toBe(false);
    expect(backend.getCardFaces(name, prepared)).toEqual({ frontName: name, backName: null });
  });

  it("are single-faced on the frontend", () => {
    expect(frontend.isDoubleFacedCard(prepared)).toBe(false);
    expect(frontend.isDoubleFacedCard({ card_name: name }, prepared)).toBe(false);
    expect(frontend.getCardFrontName(prepared)).toBe(name);
    expect(frontend.getCardBackName(prepared)).toBe("");
    expect(frontend.getCardImages(prepared)).toMatchObject({ frontNormal: "front.jpg", isDfc: false });
  });

  it("does not change true double-faced cards", () => {
    expect(backend.isDoubleFacedCard(mdfc)).toBe(true);
    expect(frontend.getCardBackName(mdfc)).toBe("Boggart Bog");
  });
});
