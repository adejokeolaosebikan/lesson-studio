import { expect, it } from "vitest";
import { guide } from "./guide";

it("includes instructions and narration in slide order without review notes or source material", () => {
  const out = guide({ title: "Recap", objective: "Share action items", assumptions: ["private"], sections: [
    { heading: "Collect notes", design: "cover", points: [], narration: "Open the meeting." },
    { heading: "Check names", design: "bullets", points: ["Check owners"], narration: "Confirm each deadline.", source: "private" },
  ] });
  expect(out).toContain("1. Collect notes\nOpen the meeting.\n\n2. Check names\n• Check owners\nConfirm each deadline.");
  expect(out).not.toContain("private");
});
