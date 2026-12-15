import { DatabaseSync } from "node:sqlite";

export const user = { id: "11111111-1111-4111-8111-111111111111", email: "author@example.test", role: "authenticated" };
const tables = new Set(["lessons", "lesson_events", "lesson_versions", "slide_comments", "templates", "profiles", "jobs", "videos", "usage_events"]);

// Single-author development data. Only the queries used by the authoring screens are supported.
export function localDatabase(path) {
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE IF NOT EXISTS records (kind TEXT, id TEXT PRIMARY KEY, body TEXT);
           CREATE TABLE IF NOT EXISTS images (path TEXT PRIMARY KEY, type TEXT, bytes BLOB)`);
  const write = db.prepare("INSERT OR REPLACE INTO records VALUES (?, ?, ?)");
  const read = db.prepare("SELECT body FROM records WHERE kind = ?");
  db.prepare("INSERT OR IGNORE INTO records VALUES ('profiles', ?, ?)").run(user.id,
    JSON.stringify({ ...user, display_name: "Local author", approved: true, suspended: false, daily_render_limit: 0 }));

  function records(table, params, method, body) {
    if (!tables.has(table)) throw Error("Unsupported local table");
    const now = new Date().toISOString();
    if (method === "POST") {
      const row = { ...(table === "slide_comments" ? { status: "open" } : {}), id: crypto.randomUUID(), owner_id: user.id, created_at: now, updated_at: now, ...body };
      write.run(table, row.id, JSON.stringify(row));
      return [row];
    }
    let rows = read.all(table).map(r => JSON.parse(r.body));
    for (const [key, filter] of params) {
      if (["select", "limit", "order", "offset"].includes(key)) continue;
      if (filter.startsWith("eq.")) rows = rows.filter(r => String(r[key]) === filter.slice(3));
      else if (filter.startsWith("in.(")) rows = rows.filter(r => filter.slice(4, -1).split(",").includes(r[key]));
      else if (key === "or") {
        const cursor = /^\(created_at\.lt\.([^,]+),and\(created_at\.eq\.\1,id\.lt\.([\da-f-]+)\)\)$/.exec(filter);
        if (!cursor) throw Error("Unsupported activity cursor");
        rows = rows.filter(r => r.created_at < cursor[1] || (r.created_at === cursor[1] && r.id < cursor[2]));
      } else throw Error("Unsupported local filter");
    }
    for (const term of (params.get("order") || "").split(",").reverse()) {
      if (!term) continue;
      const [key, direction] = term.split(".");
      rows.sort((a, b) => String(a[key]).localeCompare(String(b[key])) * (direction === "desc" ? -1 : 1));
    }
    if (params.has("offset")) rows = rows.slice(Number(params.get("offset")));
    if (params.has("limit")) rows = rows.slice(0, Number(params.get("limit")));
    if (method === "PATCH") {
      for (const row of rows) {
        if (body.plan && JSON.stringify(body.plan) !== JSON.stringify(row.plan)) row.plan_rev = (row.plan_rev ?? 0) + 1;
        Object.assign(row, body, { updated_at: now });
        write.run(table, row.id, JSON.stringify(row));
      }
    } else if (method === "DELETE") {
      for (const row of rows) db.prepare("DELETE FROM records WHERE id = ?").run(row.id);
    } else if (method !== "GET" && method !== "HEAD") throw Error("Unsupported local operation");
    return rows;
  }

  return {
    records,
    putImage: db.prepare("INSERT INTO images VALUES (?, ?, ?)"),
    getImage: db.prepare("SELECT type, bytes FROM images WHERE path = ?"),
    close: () => db.close(),
  };
}
