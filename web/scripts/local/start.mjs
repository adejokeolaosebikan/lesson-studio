// Local development only. The hosted app never imports this server or accepts its sessions.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { localDatabase, user } from "./database.mjs";

const host = "127.0.0.1";
const directory = join(homedir(), ".lesson-studio");
mkdirSync(directory, { recursive: true, mode: 0o700 });
const db = localDatabase(process.env.LOCAL_DB || join(directory, "drafts.sqlite"));
const key = crypto.randomUUID();
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const session = {
  access_token: [encode({ alg: "HS256" }), encode({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 86400 }), encode(key)].join("."),
  refresh_token: crypto.randomUUID(), expires_in: 86400, token_type: "bearer", user,
};

const server = createServer(async (req, res) => {
  const json = (value, status = 200) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(value));
  };
  if (req.headers.apikey !== key || req.headers.origin) return json({}, 403);
  const { pathname, searchParams } = new URL(req.url, "http://localhost");
  try {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const bytes = Buffer.concat(chunks);
    if (pathname === "/auth/v1/token") {
      const { email, password } = JSON.parse(bytes);
      return email === user.email && password === "local-only" ? json(session) : json({ message: "Use the local demo account" }, 400);
    }
    if (req.headers.authorization !== "Bearer " + session.access_token) return json({}, 401);
    if (pathname === "/auth/v1/user") return json(user);
    if (pathname === "/auth/v1/logout") return json({});
    const image = pathname.match(/^\/storage\/v1\/object\/(?:authenticated\/)?slide-images\/(.+)$/);
    if (image) {
      if (req.method === "POST") {
        db.putImage.run(image[1], req.headers["content-type"], bytes);
        return json({ Key: image[1] });
      }
      const saved = db.getImage.get(image[1]);
      if (!saved) return json({}, 404);
      res.writeHead(200, { "Content-Type": saved.type });
      return res.end(saved.bytes);
    }
    if (pathname === "/rest/v1/rpc/request_video") return json({ message: "local_only" }, 400);
    if (pathname.startsWith("/rest/v1/")) {
      const rows = db.records(pathname.slice(9), searchParams, req.method, bytes.length ? JSON.parse(bytes) : null);
      res.setHeader("Content-Range", "*/" + rows.length);
      return json(req.headers.accept?.includes("vnd.pgrst.object") ? rows[0] ?? null : rows);
    }
    json({}, 404);
  } catch (error) {
    console.error(req.method, pathname, error.message);
    json({ message: "Unsupported local request" }, 400);
  }
});

server.listen(0, host, () => {
  const port = process.env.PORT || "3100";
  const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-H", host, "-p", port], {
    stdio: "inherit",
    env: {
      ...process.env, NEXT_PUBLIC_SUPABASE_URL: `http://${host}:${server.address().port}`,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key, AI_PROVIDER: "mock", IMAGE_PROVIDER: "", VIDEO_JOB: "", LOCAL_SQLITE: "1",
      REQUIRE_APPROVAL: "false", RENDER_TOKEN: crypto.randomUUID(),
    },
  });
  console.log(`Local SQLite drafts at http://${host}:${port}/login • ${user.email} / local-only • demo AI, no video queue`);
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => app.kill(signal));
  app.on("exit", code => {
    server.close();
    db.close();
    process.exitCode = code ?? 0;
  });
});
