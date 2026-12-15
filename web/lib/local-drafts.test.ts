import { expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { localDatabase, user } from "../scripts/local/database.mjs";

it("reopens saved SQLite drafts and pictures without a running service", () => {
  const root = mkdtempSync(join(tmpdir(), "lesson-studio-"));
  const file = join(root, "draft.sqlite");
  let db = localDatabase(file);
  try {
    const [lesson] = db.records("lessons", new URLSearchParams(), "POST", { title: "Draft" });
    const byId = new URLSearchParams({ id: `eq.${lesson.id}` });
    db.records("lessons", byId, "PATCH", { title: "New title", plan: { sections: [] } });
    db.putImage.run("image.webp", "image/webp", Buffer.from("picture"));
    db.close();
    db = localDatabase(file);
    expect(db.records("lessons", byId, "GET", null)).toMatchObject([{ title: "New title", owner_id: user.id, plan_rev: 1 }]);
    expect(db.getImage.get("image.webp")).toMatchObject({ type: "image/webp" });
    db.records("lessons", byId, "DELETE", null);
    expect(db.records("lessons", byId, "GET", null)).toEqual([]);
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
  }
});
