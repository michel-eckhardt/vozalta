import test from "node:test";
import assert from "node:assert/strict";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import { serverConfig } from "./config.js";
import { join } from "node:path";
process.env.NODE_ENV = "test";
process.env.RAILWAY_ENVIRONMENT_ID = "";
process.env.RAILWAY_PUBLIC_DOMAIN = "festa.up.railway.app";
process.env.PUBLIC_URL = "";
process.env.TEST_DB = ":memory:";
process.env.PORT = "0";
process.env.HOST = "127.0.0.1";
process.env.GOOGLE_CLIENT_ID = "";
process.env.YOUTUBE_API_KEY = "";
const {
  default: server,
  rankVideos,
  startDisplay,
} = await import("./server.js");
test("Railway exige login, domínio e volume persistente", () => {
  const env = {
    RAILWAY_ENVIRONMENT_ID: "teste",
    RAILWAY_PUBLIC_DOMAIN: "festa.up.railway.app",
    RAILWAY_VOLUME_MOUNT_PATH: "/data",
    PORT: "8080",
    HOST: "127.0.0.1",
    GOOGLE_CLIENT_ID: "teste",
    YOUTUBE_API_KEY: "teste",
  };
  const cfg = serverConfig(env);
  assert.equal(cfg.database, join("/data", "karaoke.db"));
  assert.equal(cfg.HOST, "0.0.0.0");
  assert.equal(cfg.PORT, "8080");
  assert.equal(cfg.publicOrigin, "https://festa.up.railway.app");
  assert.equal(
    serverConfig({ ...env, PUBLIC_URL: "https://festa.example/" }).publicOrigin,
    "https://festa.example",
  );
  for (const key of [
    "GOOGLE_CLIENT_ID",
    "YOUTUBE_API_KEY",
    "RAILWAY_VOLUME_MOUNT_PATH",
    "RAILWAY_PUBLIC_DOMAIN",
  ]) {
    assert.throws(() => serverConfig({ ...env, [key]: "" }));
  }
});
test("Sing King tem prioridade pelo ID mesmo fora dos dez primeiros", () => {
  const items = Array.from({ length: 15 }, (_, i) => ({
    id: { videoId: String(i) },
    snippet: {
      channelTitle: "Sing King",
      channelId: i >= 13 ? "UCwTRjvjVge51X-ILJ4i22ew" : "outro",
    },
  }));
  assert.deepEqual(
    rankVideos(items).map((v) => v.video),
    ["13", "14", "0", "1", "2", "3", "4", "5", "6", "7"],
  );
});
test("permissões, fila concorrente e encerramento", async (t) => {
  if (!server.listening)
    await new Promise((ok) => server.once("listening", ok));
  t.after(() => server.close());
  const health = await fetch(
    "http://127.0.0.1:" + server.address().port + "/health",
  );
  assert.equal(health.status, 200);
  assert.equal(await health.text(), "ok");
  const lan = startDisplay("127.0.0.1", 0);
  await new Promise((ok) => lan.once("listening", ok));
  function session(target = server) {
    let cookie = "";
    return async (path, data = {}, status = 200) => {
      const r = await fetch(
        "http://127.0.0.1:" + target.address().port + "/api/" + path,
        {
          method: "POST",
          headers: { cookie, "Content-Type": "application/json" },
          body: JSON.stringify(data),
        },
      );
      cookie = r.headers.get("set-cookie")?.split(";")[0] || cookie;
      const value = await r.json();
      assert.equal(r.status, status, JSON.stringify(value));
      return value;
    };
  }
  const host = session(),
    guest = session();
  await host("login", { name: "Maria" });
  const { id } = await host("create", { name: "Teste", password: "1234" });
  await guest("room", { id }, 401);
  await guest("login", { name: "José" });
  await guest("room", { id }, 403);
  await guest("join", { id, password: "4321" }, 403);
  await guest("join", { id, password: "1234" });
  const [song] = await guest("search", { id, query: "Teste" });
  await Promise.all([
    guest("add", { id, ...song }),
    guest("add", { id, ...song }),
  ]);
  await guest("add", { id, ...song }, 409);
  await host("add", { id, ...song });
  const { queue } = await host("room", { id });
  assert.equal(queue.length, 3);
  assert.equal(queue[0].name, "José");
  const first = { id, song: queue[0].id };
  await guest("skip", first, 403);
  await host("skip", first);
  await host("skip", first);
  assert.equal((await guest("room", { id })).queue.length, 2);
  await guest("add", { id, ...song });
  for (let i = 0; i < 5; i++) await host("add", { id, ...song });
  await guest("tv-link", { id }, 403);
  const old = await host("tv-link", { id });
  const { token, code } = await host("tv-link", { id });
  assert.equal(old.token, token);
  assert.match(code, /^[0-9]{6}$/);
  const remote = session(lan);
  await remote("pair", { code: old.code }, 400);
  assert.deepEqual(await remote("pair", { code }), { token });
  await remote("pair", { code }, 400);
  const expired = await host("tv-link", { id });
  const clock = Date.now;
  try {
    Date.now = () => clock() + 301000;
    await remote("pair", { code: expired.code }, 400);
  } finally {
    Date.now = clock;
  }
  const tv = session();
  await tv("display", { token: "invalid" }, 404);
  await tv("qr", { token: "invalid" }, 404);
  const qr = await tv("qr", { token });
  const png = PNG.sync.read(Buffer.from(qr.image.split(",")[1], "base64"));
  const link = jsQR(
    new Uint8ClampedArray(png.data),
    png.width,
    png.height,
  ).data;
  assert.equal(link, "https://festa.up.railway.app/#" + id);
  const phone = session();
  await phone("guest", { id, name: "Lia", password: "1234" }, 401);
  assert.equal(
    (
      await fetch("http://127.0.0.1:" + lan.address().port + "/api/guest", {
        method: "POST",
      })
    ).status,
    404,
  );
  const view = await tv("display", { token });
  assert.equal(view.song.name, "José");
  assert.equal(view.song.title, song.title);
  await tv("skip", { id, token, song: view.song.id }, 401);
  const next = await tv("ended", { token, song: view.song.id });
  assert.equal(next.song.name, "Maria");
  assert.deepEqual(await tv("ended", { token, song: view.song.id }), next);
  await guest("close", { id }, 403);
  const pending = await host("tv-link", { id });
  await host("close", { id });
  await remote("pair", { code: pending.code }, 400);
  await tv("display", { token }, 404);
  await tv("qr", { token }, 404);
  await guest("room", { id }, 404);
});

import vm from "node:vm";
import { readFileSync } from "node:fs";
test("telão anuncia cantor por 10 segundos e passa ao próximo vídeo", async () => {
  const nodes = {
      "#crowd": {
        pause() {
          this.paused = true;
        },
        async play() {
          this.paused = false;
        },
      },
    },
    intervals = {};
  let now = 0,
    playing,
    events;
  const songs = [
    { id: 1, name: "Lia", title: "Teste A", video: "a" },
    { id: 2, name: "Davi", title: "Teste B", video: "b" },
  ];
  const context = {
    location: { hash: "#teste" },
    window: {},
    AbortSignal,
    document: {
      querySelector: (key) => (nodes[key] ??= { replaceChildren() {} }),
      createElement: () => ({
        set innerHTML(v) {
          this.value = v;
        },
      }),
      head: {
        append() {
          context.window.onYouTubeIframeAPIReady();
        },
      },
      addEventListener() {},
    },
    YT: {
      Player: class {
        constructor(_, opts) {
          playing = opts.videoId;
          events = opts.events;
        }
        destroy() {
          playing = null;
        }
      },
    },
    performance: { now: () => now },
    setInterval(fn, delay) {
      intervals[delay] = fn;
      return delay;
    },
    clearInterval(delay) {
      delete intervals[delay];
    },
    fetch: async (path) => {
      if (path === "/api/qr")
        return { ok: true, json: async () => ({ image: "qr", local: true }) };
      if (path === "/api/ended") songs.shift();
      return { ok: true, json: async () => ({ song: songs[0] }) };
    },
  };
  vm.runInNewContext(readFileSync("public/tv.js", "utf8"), context);
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  await settle();
  assert.equal(nodes["#track"].textContent, "Teste A");
  assert.equal(nodes["#inviteCode"].src, "qr");
  assert.equal(nodes["#inviteCard"].hidden, false);
  assert.equal(nodes["#singer span"].textContent, "Lia");
  assert.equal(nodes["#counter"].textContent, 10);
  assert.equal(nodes["#crowd"].paused, false);
  now = 9999;
  intervals[100]();
  assert.equal(nodes["#counter"].textContent, 1);
  assert.equal(playing, undefined);
  assert.ok(nodes["#crowd"].volume < 0.01);
  now = 10000;
  intervals[100]();
  await settle();
  assert.equal(playing, "a");
  assert.equal(nodes["#cue"].hidden, true);
  assert.equal(nodes["#crowd"].paused, true);
  events.onStateChange({ data: 0 });
  await settle();
  assert.equal(nodes["#counter"].textContent, 10);
  assert.equal(nodes["#singer span"].textContent, "Davi");
  assert.equal(nodes["#crowd"].paused, false);
  now = 20000;
  intervals[100]();
  await settle();
  assert.equal(playing, "b");
  events.onStateChange({ data: 0 });
  await settle();
  assert.equal(nodes["#cue"].hidden, false);
  assert.equal(nodes["#inviteCard"].hidden, false);
  assert.equal(nodes["#crowd"].paused, true);
});
