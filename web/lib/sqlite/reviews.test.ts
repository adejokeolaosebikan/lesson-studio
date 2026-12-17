import { expect, it, vi, afterEach } from "vitest";
import { register } from "./auth";
import { openDatabase, Studio } from "./database";
import { Reviews } from "./reviews";

afterEach(() => { vi.unstubAllEnvs(); });

function setup() {
  vi.stubEnv("REQUIRE_APPROVAL", "false");
  const db = openDatabase(":memory:");
  const user = (name: string) => register(db, name + "@example.test", name, { google: name })!;
  const owner = user("owner"), reviewer = user("reviewer"), other = user("other");
  const store = new Studio(db, owner);
  const { id } = store.addLesson({ title: "One draft", idea: null, stage: "review" });
  for (const video of ["first", "second"]) {
    db.prepare("INSERT INTO entries VALUES(?,?,?,'video',?,'now','now')")
      .run(video, owner, id, JSON.stringify({ seconds: 15, storage_path: video + ".mp4" }));
  }
  return { db, store, id, reviewer, author: new Reviews(db, owner), guest: new Reviews(db, reviewer), stranger: new Reviews(db, other) };
}

it("shares only one video, allows conversation and removes it on revocation", () => {
  const { db, author, guest, stranger, reviewer, id, store } = setup();
  expect(guest.invite("first", "other@example.test")).toBe(false);
  expect(author.invite("first", "owner@example.test")).toBe(false);
  expect(author.invite("first", "REVIEWER@example.test")).toBe(true);
  expect(author.invite("first", "other@example.test")).toBe(false);
  const review = guest.access("first")!.review;
  store.updateLesson(id, { title: "Unshared change" });
  expect(guest.access("first")?.title).toBe("One draft");
  expect(guest.inbox()).toEqual([{ id: "first", title: "One draft" }]);
  expect(new Studio(db, reviewer).lesson(id)).toBeNull();
  expect(guest.access("first")?.path).toBe("first.mp4");
  expect(guest.access("second")).toBeNull();
  expect(stranger.access("first")).toBeNull();
  expect(stranger.comment("first", review, 0, "No")).toBe(false);
  expect(guest.comment("first", review, 20, "Too late")).toBe(false);
  expect(guest.comment("first", review, 1, "   ")).toBe(false);
  expect(guest.comment("first", review, 3, "Try again")).toBe(true);
  expect(author.comment("first", review, 4, "Done")).toBe(true);
  expect(stranger.notes("first")).toEqual([]);
  expect(author.notes("first").map(n => n.mine)).toEqual([false, true]);
  expect(guest.close("first", review)).toBe(false);
  expect(author.close("first", review)).toBe(true);
  expect(guest.access("first")).toBeNull();
  expect(author.invite("first", "other@example.test")).toBe(true);
  expect(author.close("first", review)).toBe(false);
  expect(author.reviewer("first")?.email).toBe("other@example.test");
  expect(author.comment("first", review, 0, "Old conversation")).toBe(false);
  expect(stranger.notes("first")).toEqual([]);
});

it("blocks suspended users and closes reviews on approval and deletion", () => {
  const { db, author, guest, reviewer, store, id } = setup();
  expect(author.invite("first", "reviewer@example.test")).toBe(true);
  db.prepare("UPDATE accounts SET suspended=1 WHERE id=?").run(reviewer);
  expect(guest.access("first")).toBeNull();
  expect(author.invite("second", "reviewer@example.test")).toBe(false);
  db.prepare("UPDATE accounts SET suspended=0 WHERE id=?").run(reviewer);
  expect(store.updateLesson(id, { final_video_id: "first" })).toBe(true);
  expect(guest.inbox()).toHaveLength(0);
  expect(author.invite("first", "reviewer@example.test")).toBe(false);
  expect(author.invite("second", "reviewer@example.test")).toBe(true);
  db.exec("DELETE FROM entries WHERE id='second'");
  expect(guest.inbox()).toHaveLength(0);
});
