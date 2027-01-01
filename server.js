import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import {
  randomUUID,
  randomBytes,
  randomInt,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { readFileSync } from "node:fs";
import { OAuth2Client } from "google-auth-library";
import QRCode from "qrcode";
import { createCatalog } from "./youtube.js";
export { rankVideos } from "./youtube.js";
import { serverConfig } from "./config.js";
import { createRecaps, renderRecap } from "./recap.js";

const { GOOGLE_CLIENT_ID: clientId, YOUTUBE_API_KEY: key } = process.env;
const { HOST, PORT, database, demo, publicOrigin, railway } = serverConfig(
  process.env,
);
let displayOrigin;
const db = new DatabaseSync(database);
db.exec(`
pragma foreign_keys=on;
create table if not exists users(id text primary key,name text,photo text);
create table if not exists sessions(token text primary key,uid text references users,expiry integer);
create table if not exists rooms(id text primary key,name text,owner text references users,salt text,hash blob,cover integer);
create table if not exists members(room text references rooms on delete cascade,uid text references users,primary key(room,uid));
create table if not exists songs(id integer primary key autoincrement,room text references rooms on delete cascade,uid text references users,video text,title text);
create table if not exists displays(room text primary key references rooms on delete cascade, token text unique not null);
create table if not exists tv_codes(room text primary key references displays(room) on delete cascade, code text unique not null, expires integer not null);
`);
const run = (q, ...a) => db.prepare(q).run(...a),
  one = (q, ...a) => db.prepare(q).get(...a),
  all = (q, ...a) => db.prepare(q).all(...a);
const hash = (pass, salt) => promisify(scrypt)(pass, salt, 32);
const queueOrder = "s.on_stage desc, s.karaoke desc, s.id asc";
const queueHead = `select s.id from songs s where s.room=? order by ${queueOrder} limit 1`;
function karaokeTitle(title) {
  return /karaok[eêé]/iu.test(title.normalize("NFC"));
}
// Preserve the song already announced by a connected TV when upgrading.
if (!all("pragma table_info(songs)").some((c) => c.name === "karaoke")) {
  db.exec(`begin;
    alter table songs add column karaoke integer not null default 0;
    alter table songs add column on_stage integer not null default 0;
    update songs set on_stage=1 where id in
      (select min(id) from songs where room in (select room from displays) group by room);`);
  for (const song of all("select id,title from songs"))
    if (karaokeTitle(song.title))
      run("update songs set karaoke=1 where id=?", song.id);
  db.exec("commit");
}
db.exec(
  "create index if not exists songs_queue on songs(room,on_stage desc,karaoke desc,id)",
);
function issueCode(room) {
  run("delete from tv_codes where expires<=?", Date.now());
  const expires = Date.now() + 5 * 60_000;
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = String(randomInt(100000, 1000000));
    if (one("select 1 from tv_codes where code=?", code)) continue;
    run(
      "insert into tv_codes values(?,?,?) on conflict(room) do update set code=excluded.code,expires=excluded.expires",
      room,
      code,
      expires,
    );
    return code;
  }
  check(false, "Tente gerar um código novamente.", 503);
}
async function create(name, owner, password, cover) {
  const id = randomUUID(),
    salt = randomBytes(16).toString("hex");
  run(
    "insert into rooms values(?,?,?,?,?,?)",
    id,
    name,
    owner,
    salt,
    await hash(password, salt),
    cover,
  );
  run("insert into members values(?,?)", id, owner);
  return id;
}
if (demo && !one("select id from users limit 1")) {
  for (const [i, name, host] of [
    [0, "Karaokê da galera", "Ana Lima"],
    [1, "Só as clássicas", "Pedro Alves"],
    [2, "Resenha de sábado", "Júlia Costa"],
  ]) {
    run("insert into users values(?,?,?)", "demo" + i, host, "");
    await create(name, "demo" + i, "1234", i);
  }
}
const files = new Map();
function asset(url, path, type) {
  files.set(url, [readFileSync(path), type]);
}
asset("/", "public/index.html", "text/html; charset=utf-8");
const examplePeople = ["Ana Costa", "Pedro Alves", "Bia Lima"];
const exampleTracks = [
  "Noite de sábado",
  "Até o sol nascer",
  "Luzes na varanda",
  "Só mais uma",
  "Café da manhã",
];
const sample = renderRecap(
  {
    room: "Karaokê da galera",
    people: 8,
    closed: Date.UTC(2026, 11, 19, 22),
    plays: [0, 1, 2, 0, 1, 0].map((uid, i) => ({
      uid,
      name: examplePeople[uid],
      video: String(i % 5),
      title: exampleTracks[i % 5],
    })),
  },
  { uid: 0, name: examplePeople[0] },
);
files.set("/resumo-exemplo", [
  Buffer.from(
    sample.htmlContent
      .replaceAll(/href="https:\/\/www.youtube.com\/watch\?v=\d+"/g, "")
      .replace(
        "Toque no título para rever no YouTube.",
        "Prévia ilustrativa com músicas e participantes fictícios.",
      ),
  ),
  "text/html; charset=utf-8",
]);
asset("/tv", "public/tv.html", "text/html; charset=utf-8");
asset("/tv.js", "public/tv.js", "text/javascript");
asset("/plateia.wav", "public/plateia.wav", "audio/wav");
asset("/app.js", "public/app.js", "text/javascript");
asset("/style.css", "public/style.css", "text/css");
asset(
  "/icons.js",
  "node_modules/lucide/dist/umd/lucide.min.js",
  "text/javascript",
);
for (const f of ["dm-sans", "bricolage-grotesque"])
  asset(
    "/" + f,
    "node_modules/@fontsource-variable/" +
      f +
      "/files/" +
      f +
      "-latin-wght-normal.woff2",
    "font/woff2",
  );
const google = new OAuth2Client(clientId);
const catalog = createCatalog(db, key);
if (key && !process.env.TEST_DB) {
  const syncChannels = () =>
    catalog.channels
      .tick()
      .catch(() =>
        console.warn(
          "Sincronização de canais adiada. Nova tentativa automática.",
        ),
      );
  syncChannels();
  setInterval(syncChannels, 1000).unref();
}
if (key) {
  const refreshCatalog = () =>
    catalog
      .refresh()
      .catch(() =>
        console.warn("Não foi possível atualizar o catálogo do YouTube."),
      );
  refreshCatalog();
  setInterval(refreshCatalog, 5 * 60000).unref();
}
const recaps = createRecaps(db, demo ? {} : process.env);
recaps.cleanup();
if (recaps.ready)
  setInterval(
    () =>
      recaps
        .processNext()
        .catch(() => console.error("Falha na fila de resumos.")),
    500,
  ).unref();
db.exec(
  "create table if not exists history(uid text references users,video text,played integer not null,primary key(uid,video))",
);
function advance(id, song, completed = false) {
  db.exec("begin");
  try {
    const current = one(
      `delete from songs where id=? and id=(${queueHead}) returning uid,video,title`,
      song,
      id,
    );
    if (completed && current && current.video !== "sample") {
      run(
        "insert into performances(room,uid,video,title) values(?,?,?,?)",
        id,
        current.uid,
        current.video,
        current.title,
      );
      run(
        "insert or replace into history values(?,?,?)",
        current.uid,
        current.video,
        Date.now(),
      );
      run(
        "delete from history where uid=? and rowid not in (select rowid from history where uid=? order by played desc,rowid desc limit 50)",
        current.uid,
        current.uid,
      );
    }
    db.exec("commit");
  } catch (e) {
    db.exec("rollback");
    throw e;
  }
}
const limits = new Map();
function check(ok, message = "Acesso negado.", status = 403) {
  if (!ok) throw Object.assign(Error(message), { status });
}
function clean(s, min, max) {
  check(
    typeof s === "string" && s.trim().length >= min && s.trim().length <= max,
    "Use de " + min + " a " + max + " caracteres.",
    400,
  );
  return s.trim();
}
function limit(id, max) {
  const bucket = limits.get(id) || { count: 0, end: Date.now() + 60000 };
  limits.set(id, bucket);
  check(++bucket.count <= max, "Muitas tentativas. Aguarde um minuto.", 429);
}
setInterval(() => {
  catalog.cleanup();
  recaps.cleanup();
  for (const [id, v] of limits) if (v.end < Date.now()) limits.delete(id);
  run("delete from sessions where expiry<?", Date.now());
}, 60000).unref();
async function api(req, res, path) {
  check(
    req.method === "POST" && req.headers["content-type"] === "application/json",
  );
  check(
    !req.headers.origin ||
      new URL(req.headers.origin).host === req.headers.host,
  );
  req.setEncoding("utf8");
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    check(raw.length <= 16000);
  }
  const b = JSON.parse(raw);
  if (path === "channel-status") return key ? catalog.channels.status() : [];
  if (path === "pair") {
    limit("tv-pair:" + req.socket.remoteAddress, 8);
    limit("tv-pair-total", 40);
    const code = clean(b.code, 6, 6);
    const pair = one(
      "delete from tv_codes where code=? and expires>? returning room",
      code,
      Date.now(),
    );
    check(pair, "Código inválido, expirado ou já usado.", 400);
    return one("select token from displays where room=?", pair.room);
  }
  const token = req.headers.cookie?.match(/(?:^|; *)voz=([\w-]+)/)?.[1] || "";
  const user = one(
    "select users.* from users join sessions on users.id=uid where token=? and expiry>?",
    token,
    Date.now(),
  );
  if (user) check(!user.id.startsWith("guest:"));
  function cookie(value, age) {
    res.setHeader(
      "Set-Cookie",
      "voz=" +
        value +
        "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" +
        age +
        (railway || req.headers.origin?.startsWith("https:") ? "; Secure" : ""),
    );
  }
  if (path === "login") {
    limit(req.socket.remoteAddress + "login", 40);
    let id = randomUUID(),
      photo = "",
      email,
      name;
    if (demo) name = clean(b.name, 2, 40);
    else {
      const ticket = await google
        .verifyIdToken({ idToken: b.credential, audience: clientId })
        .catch(() => null);
      check(ticket, "Não foi possível confirmar sua conta Google.");
      const p = ticket.getPayload();
      id = p.sub;
      name = p.name || p.given_name || "Cantor";
      photo = p.picture || "";
      if (p.email_verified === true) email = p.email;
    }
    run(
      "insert into users values(?,?,?) on conflict(id) do update set name=excluded.name,photo=excluded.photo",
      id,
      name,
      photo,
    );
    recaps.contact(id, email);
    const sid = randomUUID();
    run("insert into sessions values(?,?,?)", sid, id, Date.now() + 604800000);
    cookie(sid, 604800);
    return {};
  }
  if (path === "logout") {
    run("delete from sessions where token=?", token);
    cookie("", 0);
    return {};
  }
  if (path === "home")
    return {
      user,
      hasEmail: user
        ? !!one("select 1 from contacts where uid=?", user.id)
        : false,
      delivery: user ? recaps.status(user.id) : undefined,

      inviteOrigin: publicOrigin,
      clientId,
      demo,
      search: !!key,
      rooms:
        !user && !demo
          ? []
          : all(
              `select r.id,r.name,r.cover,u.name host,u.photo,
 (select count(*) from members where room=r.id) people,
 (select count(*) from songs where room=r.id) total,
 exists(select 1 from members where room=r.id and uid=?) joined
 from rooms r join users u on u.id=r.owner order by joined desc,r.rowid desc`,
              user?.id || "",
            ),
    };
  if (path === "display" || path === "ended" || path === "qr") {
    const display = one(
      "select room from displays where token=?",
      b.token || "",
    );
    check(display, "Link inválido ou grupo encerrado.", 404);
    if (path === "qr") {
      const origin = publicOrigin;
      if (!origin) return { image: null };
      const image = await QRCode.toDataURL(origin + "/#" + display.room, {
        errorCorrectionLevel: "M",
        margin: 4,
        scale: 16,
      });
      return { image, local: false };
    }
    if (path === "ended") advance(display.room, b.song, true);
    const current = one(
      `select s.id,s.video,s.title,s.on_stage,u.name,u.photo from songs s join users u on u.id=s.uid where s.id=(${queueHead})`,
      display.room,
    );
    if (!current) return { song: null };
    const { on_stage, ...song } = current;
    if (!on_stage) run("update songs set on_stage=1 where id=?", song.id);
    return { song };
  }
  check(user, "Entre novamente.", 401);
  const uid = user.id;
  if (path === "create") {
    limit("create" + uid, 8);
    return {
      id: await create(
        clean(b.name, 2, 48),
        uid,
        clean(b.password, 4, 100),
        [0, 1, 2].includes(b.cover) ? b.cover : 0,
      ),
    };
  }
  const room = one("select * from rooms where id=?", b.id || "");
  check(room, "Grupo encerrado ou inexistente.", 404);
  const id = room.id,
    host = room.owner === uid;
  if (path === "join") {
    limit("join" + uid, 10);
    check(
      timingSafeEqual(
        await hash(clean(b.password, 4, 100), room.salt),
        room.hash,
      ),
      "Senha incorreta.",
    );
    run("insert or ignore into members values(?,?)", id, uid);
    return {};
  }
  check(one("select 1 from members where room=? and uid=?", id, uid));
  if (path === "tv-link") {
    check(host);
    limit("tv-link:" + uid, 12);
    run(
      "insert or ignore into displays values(?,?)",
      id,
      randomBytes(24).toString("base64url"),
    );
    return {
      ...one("select token from displays where room=?", id),
      code: issueCode(id),
      displayOrigin,
    };
  }
  if (path === "room")
    return {
      name: room.name,
      host,
      people: one("select count(*) n from members where room=?", id).n,
      queue: all(
        `select s.*,u.name,u.photo from songs s join users u on u.id=s.uid where room=? order by ${queueOrder}`,
        id,
      ),
    };
  if (path === "recap") {
    check(host);
    return recaps.preview(room);
  }
  if (path === "close") {
    check(host);
    return recaps.close(room, b.send === true, {
      total: b.total,
      eligible: b.eligible,
      people: b.people,
    });
  }
  if (path === "skip") {
    check(host);
    advance(id, b.song);
    return {};
  }
  if (path === "remove") {
    check(Number.isSafeInteger(b.song) && b.song > 0, "Pedido inválido.", 400);
    const order = one(
      "select uid from songs where room=? and id=?",
      id,
      b.song,
    );
    check(order, "Esse pedido não está mais na fila.", 409);
    check(
      host || order.uid === uid,
      "Você só pode remover seus próprios pedidos.",
    );
    const removed = run(
      `delete from songs where room=? and id=? and id<>(${queueHead})`,
      id,
      b.song,
      id,
    );
    check(removed.changes, "Esse pedido não está mais na espera.", 409);
    return {};
  }
  if (path === "history") {
    limit("history" + uid, 30);
    const rows = all(
      "select video,played from history where uid=? order by played desc limit 50",
      uid,
    );
    if (!key || !rows.length) return [];
    const songs = await catalog.lookup(rows.map((r) => r.video));
    return songs.map((song) => ({
      ...song,
      played: rows.find((r) => r.video === song.video).played,
    }));
  }
  if (path === "link") {
    limit("link" + uid, 20);
    check(key, "Configure a chave do YouTube para verificar links.", 503);
    return catalog.link(clean(b.query, 3, 2048));
  }
  if (path === "search") {
    const q = clean(b.query, 2, 100);
    const general = b.general === true;
    if (!key) {
      check(demo, "A busca do YouTube precisa de uma chave de API.", 503);
      return [
        {
          video: "sample",
          title:
            q + (general ? " • Vídeo (simulação)" : " • Karaokê (simulação)"),
        },
      ];
    }
    limit("search" + uid, 12);
    if (!b.details && !general) return catalog.search(q);
    const result = await catalog.find(q, b.more === true, general);
    return { ...result, stats: host && !general ? catalog.stats() : undefined };
  }
  check(path === "add");
  const title =
    demo && !key && b.video === "sample"
      ? clean(b.title, 2, 150)
      : catalog.video(b.video)?.title;
  check(title, "Pesquise a música novamente.", 400);
  check(
    host ||
      one("select count(*) n from songs where room=? and uid=?", id, uid).n < 2,
    "Você já tem duas músicas na fila.",
    409,
  );
  const karaoke =
    karaokeTitle(title) ||
    (b.mode === "search" && catalog.isKaraokeResult(b.video));
  run(
    "insert into songs(room,uid,video,title,karaoke) values(?,?,?,?,?)",
    id,
    uid,
    b.video,
    title,
    Number(karaoke),
  );
  return {};
}
async function handle(req, res) {
  const path = req.url.split("?")[0];
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  if (path === "/health" && req.method === "GET") {
    res.writeHead(200, {
      "Content-Type": "text/plain",
      "Cache-Control": "no-store",
    });
    return res.end("ok");
  }
  if (files.has(path)) {
    const [data, type] = files.get(path);
    res.writeHead(200, { "Content-Type": type });
    return res.end(data);
  }
  if (!path.startsWith("/api/")) {
    res.writeHead(404);
    return res.end();
  }
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json");
  try {
    res.end(JSON.stringify(await api(req, res, path.slice(5))));
  } catch (e) {
    res.statusCode = e.status || 500;
    res.end(
      JSON.stringify({
        error: e.status ? e.message : "Falha ao processar o pedido.",
      }),
    );
  }
}
const server = createServer(handle);
// A rede da festa não recebe as rotas administrativas.
const tvHost = process.env.TV_HOST;
export function startDisplay(host, port) {
  const allowed = new Set([
    "/tv",
    "/tv.js",
    "/plateia.wav",
    "/style.css",
    "/dm-sans",
    "/bricolage-grotesque",
    "/api/display",
    "/api/pair",
    "/api/qr",
    "/api/ended",
  ]);
  const tv = createServer((req, res) => {
    if (!allowed.has(req.url.split("?")[0])) {
      res.writeHead(404);
      return res.end();
    }
    return handle(req, res);
  });
  tv.on("error", (e) => {
    displayOrigin = undefined;
    console.warn("Telão disponível apenas pelo servidor principal.", e.code);
  });
  tv.listen(port, host, () => {
    displayOrigin = "http://" + host + ":" + tv.address().port;
    console.log("Telão na rede local", displayOrigin);
  });
  server.on("close", () => tv.close());
  return tv;
}
if (tvHost && !railway && !demo && !process.env.TEST_DB)
  startDisplay(tvHost, Number(process.env.TV_PORT || 3002));
server.listen(+PORT, HOST, () =>
  console.log("VozAlta http://" + HOST + ":" + server.address().port),
);
export default server;
