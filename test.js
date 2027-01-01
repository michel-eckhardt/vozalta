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
process.env.YOUTUBE_API_KEY = "test";
const localFetch = globalThis.fetch;
const calls = [];
globalThis.fetch = async (url) => {
  const route = new URL(url);
  calls.push(route.pathname);
  const id = route.searchParams.get("id") || { videoId: "TESTvideo01" };
  return Response.json({
    items: [
      {
        id,
        status: { embeddable: true },
        snippet: {
          title:
            id === "Karaoke0001"
              ? "Teste KARAOKÊ"
              : id === "Karaoke0002"
                ? "Karaoke Version"
                : "Teste",
          channelTitle: "Canal de teste",
        },
      },
    ],
  });
};
const {
  default: server,
  rankVideos,
  startDisplay,
} = await import("./server.js");
globalThis.fetch = localFetch;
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
  assert.deepEqual(await host("search", { id, query: " TESTE   karaokê " }), [
    song,
  ]);
  assert.equal(calls.length, 1);
  const shared = await guest("search", { id, query: "Teste", details: true });
  assert.equal(shared.source, "catalog");
  assert.equal(shared.stats, undefined);
  assert.equal(
    (await host("search", { id, query: "teste", details: true })).stats.saved,
    3,
  );
  const [direct] = await host("link", {
    id,
    query: "https://youtu.be/TestVideo02?si=abc",
  });
  assert.equal(direct.video, "TestVideo02");
  assert.equal(calls[1], "/youtube/v3/videos");
  await guest(
    "link",
    { id, query: "https://example.org/watch?v=TestVideo02" },
    400,
  );
  await Promise.all([
    guest("add", { id, ...song }),
    guest("add", { id, ...song }),
  ]);
  await guest("add", { id, ...song }, 409);
  await host("add", { id, ...direct });
  const { queue } = await host("room", { id });
  assert.equal(queue.length, 3);
  assert.equal(queue[0].name, "José");
  const first = { id, song: queue[0].id };
  await guest("skip", first, 403);
  await host("skip", first);
  await host("skip", first);
  assert.equal((await host("recap", { id })).total, 0);
  await guest("recap", { id }, 403);
  assert.deepEqual(await guest("history", { id }), []);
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
  const recap = await host("recap", { id });
  assert.equal(recap.total, 1);
  assert.match(recap.html, /José/);
  await host("close", { id, send: true }, 409);
  assert.deepEqual(await host("history", { id }), []);
  assert.equal((await guest("history", { id }))[0].video, song.video);
  await guest("close", { id }, 403);
  const pending = await host("tv-link", { id });
  await host("close", { id });
  await remote("pair", { code: pending.code }, 400);
  await tv("display", { token }, 404);
  await tv("qr", { token }, 404);
  await guest("room", { id }, 404);
  const other = await guest("create", {
    name: "Outra festa",
    password: "1234",
  });
  assert.equal(
    (await guest("search", { ...other, query: "Teste", details: true })).source,
    "catalog",
  );
  const [again] = await guest("history", other);
  await guest("add", { ...other, ...again });
  assert.equal((await guest("room", other)).queue[0].video, song.video);
  assert.equal(calls.length, 2);
  await t.test(
    "prioridade estável antes do telão, na contagem e ao avançar",
    async () => {
      const host = session();
      await host("login", { name: "Caio" });
      const group = await host("create", {
        name: "Prioridade",
        password: "1234",
      });
      const { token } = await host("tv-link", group);
      const queue = async () => (await host("room", group)).queue;
      const add = (row, mode) => host("add", { ...group, ...row, mode });
      const [accent] = await host("link", {
        ...group,
        query: "youtu.be/Karaoke0001",
      });
      const [plain] = await host("link", {
        ...group,
        query: "youtu.be/Karaoke0002",
      });
      await add({ ...direct, title: "karaoke", karaoke: 1 }, "video");
      await add(song, "search");
      const [karaoke, normal] = await queue();
      assert.equal(karaoke.karaoke, 1);
      assert.equal(normal.karaoke, 0);
      assert.ok(karaoke.id > normal.id);
      await host("remove", { ...group, song: karaoke.id }, 409);
      await host("skip", { ...group, song: karaoke.id });
      assert.equal((await tv("display", { token })).song.id, normal.id);
      await add(direct, "link");
      await add(accent, "link");
      await add(plain, "history");
      await add(accent, "video");
      const rows = await queue();
      assert.deepEqual(
        rows.map((r) => r.video),
        [normal.video, accent.video, plain.video, accent.video, direct.video],
      );
      assert.deepEqual(
        rows.map((r) => r.karaoke),
        [0, 1, 1, 1, 0],
      );
      assert.equal((await tv("display", { token })).song.id, normal.id);
      const ended = { token, song: normal.id };
      assert.equal((await tv("ended", ended)).song.id, rows[1].id);
      assert.equal((await tv("ended", ended)).song.id, rows[1].id);
      await host("remove", { ...group, song: rows[4].id });
      await host("skip", { ...group, song: rows[1].id });
      assert.equal((await tv("display", { token })).song.id, rows[2].id);
      await host("close", group);
    },
  );
  await t.test(
    "remoção respeita autoria, grupo, ordem e música no palco",
    async () => {
      const owner = guest,
        requester = host,
        viewer = session();
      await viewer("login", { name: "Bia" });
      for (const member of [requester, viewer])
        await member("join", { ...other, password: "1234" });
      const enqueue = () => requester("add", { ...other, ...song });
      const queueOf = async () => (await owner("room", other)).queue;
      await enqueue();
      await enqueue();
      const [playing, a, b] = await queueOf();
      const target = { ...other, song: a.id };
      await session()("remove", target, 401);
      await viewer("remove", { ...target, uid: a.uid, host: true }, 403);
      const separate = await requester("create", {
        name: "Grupo separado",
        password: "9876",
      });
      await requester("remove", { ...separate, song: a.id }, 409);
      await owner("remove", { ...other, song: playing.id }, 409);
      await owner("remove", { ...other, song: null }, 400);
      assert.deepEqual(await queueOf(), [playing, a, b]);
      await requester("remove", target);
      await owner("remove", target, 409);
      assert.deepEqual(await queueOf(), [playing, b]);
      await enqueue();
      const last = (await queueOf())[2];
      await owner("remove", { ...other, song: last.id });
      assert.deepEqual(await queueOf(), [playing, b]);
      assert.equal((await owner("recap", other)).total, 0);
      assert.deepEqual(await requester("history", other), []);
      await owner("skip", { ...other, song: playing.id });
      await requester("remove", { ...other, song: b.id }, 409);
      assert.deepEqual(await queueOf(), [b]);
    },
  );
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

import { DatabaseSync } from "node:sqlite";
import { createCatalog, videoId } from "./youtube.js";
test("cache compartilhado persiste por 24h e consolida buscas simultâneas", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  let n = 0;
  const request = async () => {
    n++;
    return Response.json({
      items: [
        {
          id: { videoId: "sample12345" },
          snippet: { title: "Título", channelTitle: "Ateliê" },
        },
      ],
    });
  };
  const first = createCatalog(db, "test", request);
  const [a, b] = await Promise.all([
    first.search("  Minha Música "),
    first.search("minha  música karaoke"),
  ]);
  assert.deepEqual(a, b);
  assert.equal(n, 1);
  const second = createCatalog(db, "test", request);
  assert.deepEqual(await second.search("Minha Música KARAOKÊ"), a);
  assert.equal(n, 1);
  const now = Date.now;
  try {
    Date.now = () => now() + 86400001;
    await second.search("Minha Música");
    assert.equal(n, 2);
  } finally {
    Date.now = now;
  }
});
test("links do YouTube e recusa de vídeos privados ou bloqueados", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const id = "a_B-1234567";
  for (const path of [
    "youtu.be/" + id,
    "https://music.youtube.com/watch?v=" + id + "&list=abc",
    "https://www.youtube.com/shorts/" + id,
    "https://m.youtube.com/watch?v=" + id,
    "https://youtube.com/live/" + id,
  ]) {
    assert.equal(videoId(path), id);
  }
  for (const path of [
    "https://youtube.com.evil.test/watch?v=" + id,
    "https://youtube.com/playlist?list=" + id,
    "https://youtu.be/xx",
  ]) {
    assert.throws(() => videoId(path));
  }
  for (const status of [
    { embeddable: false },
    { embeddable: true, privacyStatus: "private" },
  ]) {
    const catalog = createCatalog(db, "test", async () =>
      Response.json({
        items: [{ id, status, snippet: { title: "Indisponível" } }],
      }),
    );
    await assert.rejects(catalog.link("youtu.be/" + id), /indisponível/);
    assert.equal(catalog.video(id), null);
  }
});
test("falha de busca não é armazenada nem impede adicionar por link", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  let searches = 0;
  const catalog = createCatalog(db, "test", async (url) => {
    if (url.includes("/search?")) {
      searches++;
      return new Response(null, { status: 403 });
    }
    return Response.json({
      items: [
        {
          id: "sample12345",
          status: { embeddable: true },
          snippet: { title: "Título" },
        },
      ],
    });
  });
  await assert.rejects(catalog.search("teste"), /link/);
  await assert.rejects(catalog.search("teste"), /link/);
  assert.equal(searches, 2);
  assert.equal(
    (await catalog.link("https://youtu.be/sample12345"))[0].title,
    "Título",
  );
});

import { createRecaps, renderRecap, summarize } from "./recap.js";
test("pódio com empates, bis e HTML seguro", () => {
  const plays = ["a", "b", "a", "b", "c"].map((uid, i) => ({
    uid,
    name: uid + " <Teste>",
    title: "Faixa &amp; " + i,
    video: i < 2 ? "video1" : "video" + i,
  }));
  const stats = summarize(plays);
  assert.deepEqual(
    stats.rank.map((v) => v.position),
    [1, 1, 3],
  );
  assert.equal(stats.repeat.count, 2);
  const mail = renderRecap(
    { room: "<script>festa</script>", people: 4, plays, closed: Date.now() },
    { uid: "b", name: "Beatriz" },
  );
  assert.match(mail.htmlContent, /Beatriz, você cantou 2 músicas/);
  assert.doesNotMatch(mail.htmlContent, /<script>|<Teste>/);
  assert.match(mail.textContent, /Teve bis/);
});
test("resumos individuais, fila persistente, retentativa e privacidade", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(`pragma foreign_keys=on;
 create table rooms(id text primary key);
 create table users(id text primary key,name text);
 create table members(uid text,room text);
 insert into rooms values('sala');
 insert into users values('a','Ana'),('b','Beto'),('c','Cris');
 insert into members values('a','sala'),('b','sala'),('c','sala');`);
  const sent = [];
  const cfg = { EMAIL_FROM: "festa@example.org", BREVO_API_KEY: "fake" };
  const mock = async (url, opts) => {
    assert.equal(url, "https://api.brevo.com/v3/smtp/email");
    sent.push(JSON.parse(opts.body));
    return Response.json({}, { status: sent.length === 1 ? 429 : 201 });
  };
  const service = createRecaps(db, cfg, mock);
  const room = { id: "sala", owner: "a", name: "Festa" };
  service.contact("a", "ana@example.org");
  service.contact("b", "beto@example.org");
  assert.throws(() => service.close(room, true), /indisponível/);
  db.exec(
    "insert into performances(room,uid,video,title) values('sala','a','video1','Teste')",
  );
  const preview = service.preview(room);
  assert.equal(preview.eligible, 2);
  assert.equal(preview.people, 3);
  assert.doesNotMatch(JSON.stringify(preview), /@example/);
  assert.equal(service.close(room, true).queued, 2);
  assert.equal(db.prepare("select count(*) n from performances").get().n, 0);
  await service.processNext();
  const restarted = createRecaps(db, cfg, mock);
  await restarted.processNext();
  db.exec("update deliveries set due=0");
  await restarted.processNext();
  await restarted.processNext();
  assert.equal(sent.length, 3);
  assert.equal(sent[0].headers.IdempotencyKey, sent[2].headers.IdempotencyKey);
  assert.notEqual(sent[0].to[0].email, sent[1].to[0].email);
  assert.ok(sent.every((x) => x.to.length === 1 && !x.cc && !x.bcc));
  assert.equal(service.status("a").accepted, 2);
  assert.equal(service.status("b"), undefined);
  assert.equal(
    db
      .prepare("select count(*) n from deliveries where email is not null")
      .get().n,
    0,
  );
  assert.equal(db.prepare("select summary from recaps").get().summary, null);
});
function fixtureVideo(
  i,
  title = "São João • Noite de Verão",
  preferred = false,
) {
  return {
    id: { videoId: "clip" + String(i).padStart(7, "0") },
    snippet: {
      title,
      channelTitle: preferred ? "Sing King" : "Canal",
      channelId: preferred ? "UCwTRjvjVge51X-ILJ4i22ew" : "other",
    },
  };
}
test("catálogo encontra trechos, prioriza Sing King, pagina e persiste sem duplicar", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const urls = [];
  const request = async (url) => {
    const u = new URL(url);
    urls.push(u);
    return Response.json(
      u.searchParams.has("pageToken")
        ? { items: [fixtureVideo(0), fixtureVideo(50)] }
        : {
            items: Array.from({ length: 50 }, (_, i) =>
              fixtureVideo(i, undefined, i === 49),
            ),
            nextPageToken: "segunda",
          },
    );
  };
  const first = createCatalog(db, "test", request);
  assert.equal((await first.find("São João")).rows.length, 50);
  const second = createCatalog(db, "test", request);
  const local = await second.find("VERA joã");
  assert.equal(local.source, "catalog");
  assert.equal(local.rows[0].preferred, true);
  assert.equal((await second.find("SAO JOAO karaokê")).rows.length, 50);
  assert.deepEqual({ ...second.stats() }, { videos: 50, saved: 2 });
  assert.equal(urls.length, 1);
  const more = await second.find("sao joao", true);
  assert.equal(more.rows.length, 51);
  assert.equal(urls[1].searchParams.get("pageToken"), "segunda");
  assert.equal(urls[1].searchParams.get("q"), urls[0].searchParams.get("q"));
  assert.equal(second.stats().videos, 51);
  assert.equal(
    second.video(fixtureVideo(50).id.videoId).title,
    "São João • Noite de Verão",
  );
});
test("poucos resultados consultam a API e continuam disponíveis em caso de falha", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  let n = 0;
  const catalog = createCatalog(db, "test", async () =>
    ++n === 1
      ? Response.json({ items: [fixtureVideo(1)] })
      : new Response(null, { status: 403 }),
  );
  await catalog.find("sao joao");
  const data = await catalog.find("noite");
  assert.equal(n, 2);
  assert.equal(data.source, "fallback");
  assert.equal(data.rows.length, 1);
  assert.equal(catalog.stats().saved, 0);
  assert.equal((await catalog.find("sao joao")).source, "catalog");
  assert.equal((await catalog.find("sao joao", true)).source, "fallback");
  await assert.rejects(catalog.find("xyz"), /indisponível/);
});
test("migra busca antiga, sem publicar vídeos colados por link", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const old = rankVideos([fixtureVideo(1)]);
  db.exec(
    "create table yt_cache(k text primary key, value text not null, expires integer not null)",
  );
  db.prepare("insert into yt_cache values(?,?,?)").run(
    "s:são joão karaoke",
    JSON.stringify(old),
    Date.now() + 60000,
  );
  const catalog = createCatalog(db, "test", async (url) =>
    url.includes("/videos?")
      ? Response.json({
          items: [
            {
              id: "privado0001",
              status: { privacyStatus: "unlisted", embeddable: true },
              snippet: { title: "Ensaio pessoal" },
            },
          ],
        })
      : new Response(null, { status: 403 }),
  );
  assert.deepEqual(await catalog.search("sao joao"), old);
  assert.equal((await catalog.link("youtu.be/privado0001")).length, 1);
  await assert.rejects(catalog.find("ensaio"), /indisponível/);
  assert.equal(catalog.stats().videos, 1);
});
test("renova em lote, remove indisponíveis e expira dados sem renovação", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  let now = Date.now(),
    calls = 0;
  t.mock.method(Date, "now", () => now);
  const catalog = createCatalog(db, "test", async (url) => {
    if (url.includes("/search?"))
      return Response.json({ items: [1, 2, 3, 4].map((i) => fixtureVideo(i)) });
    calls++;
    if (calls > 1) return new Response(null, { status: 503 });
    assert.equal(new URL(url).searchParams.get("id").split(",").length, 4);
    return Response.json({
      items: [1, 2, 3].map((i) => ({
        id: fixtureVideo(i).id.videoId,
        status: {
          privacyStatus: i === 2 ? "unlisted" : "public",
          embeddable: i !== 3,
        },
        snippet: { title: "Título atualizado" },
      })),
    });
  });
  await catalog.find("sao joao");
  await catalog.refresh();
  assert.equal(calls, 0);
  now += 8 * 86400000;
  await Promise.all([catalog.refresh(), catalog.refresh()]);
  assert.equal(calls, 1);
  assert.equal(catalog.stats().videos, 1);
  const id = fixtureVideo(1).id.videoId;
  assert.equal(catalog.video(id).title, "Título atualizado");
  now += 8 * 86400000;
  await assert.rejects(catalog.refresh(), /consultar/);
  assert.ok(catalog.video(id));
  now += 21 * 86400000;
  catalog.cleanup();
  assert.equal(catalog.video(id), null);
  assert.equal(catalog.stats().videos, 0);
});

import { singKing } from "./channels.js";
function syncFixture(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  let time = Date.now();
  t.mock.method(Date, "now", () => time);
  const calls = [];
  const options = {};
  const request = async (url) => {
    const u = new URL(url),
      page = u.searchParams.get("pageToken");
    const resource = u.pathname.split("/").pop();
    calls.push([resource, page]);
    if (resource === "channels") {
      assert.equal(u.searchParams.get("forHandle"), "@singkingkaraoke");
      return Response.json({
        items: [
          {
            id: options.wrong ? "wrong" : singKing,
            contentDetails: { relatedPlaylists: { uploads: "uploads" } },
          },
        ],
      });
    }
    if (resource === "playlistItems") {
      assert.equal(u.searchParams.get("playlistId"), "uploads");
      assert.equal(u.searchParams.get("maxResults"), "50");
      if (options.invalid && page)
        return Response.json(
          { error: { errors: [{ reason: "invalidPageToken" }] } },
          { status: 400 },
        );
      const ids = page ? [11, 12] : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
      return Response.json({
        items: ids.map((i) => ({
          contentDetails: { videoId: fixtureVideo(i).id.videoId },
        })),
        nextPageToken: page ? undefined : "page2",
      });
    }
    assert.equal(resource, "videos");
    if (options.fail) return new Response(null, { status: 503 });
    const items = u.searchParams
      .get("id")
      .split(",")
      .map((id) => {
        const i = Number(id.slice(4));
        return {
          id,
          snippet: {
            title:
              i === 4
                ? "Entrevista"
                : i === 5
                  ? "Mini Karaoke"
                  : "Canção " + i + " (Karaoke Version)",
            channelTitle: "Sing King",
            channelId: i === 6 ? "other" : singKing,
            liveBroadcastContent: i === 7 ? "upcoming" : "none",
          },
          status: {
            embeddable: i !== 2 && !(options.block && i === 1),
            privacyStatus: i === 3 ? "unlisted" : "public",
          },
          contentDetails: {
            regionRestriction:
              i === 8
                ? { blocked: ["BR"] }
                : i === 9
                  ? { allowed: ["US"] }
                  : undefined,
          },
        };
      });
    return Response.json({ items });
  };
  const restart = () => createCatalog(db, "test", request);
  return {
    calls,
    options,
    restart,
    advance: (ms) => (time += ms),
    catalog: restart(),
    db,
  };
}
test("canal público sincroniza em páginas, filtra, retoma e revisa os vídeos", async (t) => {
  const { catalog, advance, options, calls, restart } = syncFixture(t);
  await Promise.all([catalog.channels.tick(), catalog.channels.tick()]);
  assert.equal(calls.length, 3);
  assert.equal(catalog.stats().videos, 2);
  assert.equal(catalog.channels.status()[0].phase, "syncing");
  const resumed = restart();
  advance(1100);
  await resumed.channels.tick();
  const [s] = resumed.channels.status();
  assert.equal(s.checked, 12);
  assert.equal(s.accepted, 4);
  assert.equal(s.phase, "ready");
  assert.equal(calls.length, 5);
  assert.deepEqual(calls[3], ["playlistItems", "page2"]);
  assert.equal((await resumed.find("cancao")).source, "catalog");
  assert.ok(resumed.video(fixtureVideo(1).id.videoId).preferred);
  await resumed.channels.tick();
  assert.equal(calls.length, 5);
  options.block = true;
  advance(86400001);
  await resumed.channels.tick();
  assert.equal(resumed.stats().videos, 3);
  assert.equal(resumed.channels.status()[0].lastFull, s.lastFull);
  assert.equal(resumed.channels.status()[0].phase, "ready");
  advance(7 * 86400000);
  await resumed.channels.tick();
  assert.equal(resumed.channels.status()[0].phase, "syncing");
  advance(1100);
  await resumed.channels.tick();
  assert.equal(resumed.channels.status()[0].accepted, 3);
  assert.equal(resumed.stats().videos, 3);
  assert.ok(calls.every(([name]) => name !== "search"));
});
test("falha na API preserva as músicas e o cursor, com espera e recuperação de token inválido", async (t) => {
  const { catalog, options, advance, calls, restart } = syncFixture(t);
  await catalog.channels.tick();
  advance(1100);
  options.fail = true;
  await assert.rejects(catalog.channels.tick());
  assert.equal(catalog.stats().videos, 2);
  assert.equal(catalog.channels.status()[0].phase, "retry");
  const c = restart();
  await c.channels.tick();
  assert.equal(calls.length, 5);
  advance(60001);
  options.fail = false;
  options.invalid = true;
  await assert.rejects(c.channels.tick());
  assert.deepEqual(calls.at(-1), ["playlistItems", "page2"]);
  advance(120001);
  options.invalid = false;
  await c.channels.tick();
  assert.equal(c.stats().videos, 2);
  advance(1100);
  await c.channels.tick();
  assert.equal(c.channels.status()[0].accepted, 4);
});
test("não sincroniza sem chave ou se o identificador mudar de dono", async (t) => {
  const { catalog, db, options, calls } = syncFixture(t);
  await createCatalog(db, "", () => assert.fail()).channels.tick();
  options.wrong = true;
  await assert.rejects(catalog.channels.tick(), /Playlist/);
  assert.equal(calls.length, 1);
  assert.equal(catalog.stats().videos, 0);
});

test("busca livre preserva a consulta e a ordem, sem misturar cache, paginação ou catálogo de karaokê", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const urls = [];
  const c = createCatalog(db, "test", async (url) => {
    const params = new URL(url).searchParams;
    urls.push(params);
    assert.equal(params.get("videoEmbeddable"), "true");
    assert.equal(params.get("videoSyndicated"), "true");
    if (params.get("q") === "receita karaoke")
      return Response.json({ items: [fixtureVideo(10, "Receita karaoke")] });
    return Response.json(
      params.has("pageToken")
        ? { items: [fixtureVideo(4, "Outra receita")] }
        : {
            items: [
              fixtureVideo(1, "Receita"),
              fixtureVideo(2, "Receita 2", true),
              fixtureVideo(3, "Receita 3"),
            ],
            nextPageToken: "geral",
          },
    );
  });
  const first = await c.find("Receita", false, true);
  assert.equal(urls[0].get("q"), "Receita");
  assert.equal(first.rows[0].title, "Receita");
  assert.equal(c.video(first.rows[0].video).title, "Receita");
  assert.equal(c.stats().videos, 0);
  assert.equal((await c.find("receita", false, true)).source, "catalog");
  assert.equal(urls.length, 1);
  assert.equal((await c.find("receita")).rows[0].title, "Receita karaoke");
  assert.equal(urls[1].get("q"), "receita karaoke");
  assert.equal(c.stats().videos, 1);
  const next = await c.find("Receita", true, true);
  assert.equal(urls[2].get("pageToken"), "geral");
  assert.equal(urls[2].get("q"), "Receita");
  assert.equal(next.rows[0].title, "Outra receita");
  assert.equal(c.stats().videos, 1);
});
