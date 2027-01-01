import { createChannelSync, singKing } from "./channels.js";
const day = 86400000;
function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

export function videoId(input) {
  const invalid = () => fail("Cole o link de um vídeo do YouTube.");
  let url;
  try {
    url = new URL(/^https?:\/\//i.test(input) ? input : "https://" + input);
  } catch {
    invalid();
  }
  if (url.username || url.password || url.port) invalid();
  const parts = url.pathname.split("/").filter(Boolean);
  let id;
  if (["youtu.be", "www.youtu.be"].includes(url.hostname) && parts.length === 1)
    id = parts[0];
  if (
    [
      "youtube.com",
      "www.youtube.com",
      "m.youtube.com",
      "music.youtube.com",
      "www.youtube-nocookie.com",
    ].includes(url.hostname)
  ) {
    if (url.pathname === "/watch") id = url.searchParams.get("v");
    if (
      parts.length === 2 &&
      ["shorts", "embed", "live", "v"].includes(parts[0])
    )
      id = parts[1];
  }
  if (!id || !/^[\w-]{11}$/.test(id)) invalid();
  return id;
}
function item({ id, snippet }) {
  return {
    video: typeof id === "string" ? id : id.videoId,
    title: snippet.title,
    channelTitle: snippet.channelTitle,
    preferred: snippet.channelId === singKing,
  };
}
export function rankVideos(items) {
  return unique(items.map(item)).slice(0, 10);
}

function normalize(text) {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&(?:amp|quot|#39|#x27);/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
function terms(text) {
  return normalize(text)
    .split(" ")
    .filter((word) => word && word !== "karaoke");
}
function playable(raw) {
  const region = raw.contentDetails?.regionRestriction;
  return (
    raw.status?.embeddable &&
    raw.status.privacyStatus !== "private" &&
    !region?.blocked?.includes("BR") &&
    (!region?.allowed || region.allowed.includes("BR")) &&
    raw.snippet?.liveBroadcastContent !== "upcoming"
  );
}
function unique(rows) {
  return [...new Map(rows.map((r) => [r.video, r])).values()].sort(
    (a, b) => Number(b.preferred) - Number(a.preferred),
  );
}
export function createCatalog(db, key, request = fetch) {
  db.exec(`
    create table if not exists yt_cache(k text primary key, value text not null, expires integer not null);
    create table if not exists yt_catalog(
      video text primary key, value text not null, words text not null,
      checked integer not null, used integer not null
    );
    create index if not exists yt_checked on yt_catalog(checked);
    create table if not exists yt_stats(id integer primary key, saved integer not null);
    insert or ignore into yt_stats values(1,0);
  `);
  const read = db.prepare("select value from yt_cache where k=? and expires>?");
  const write = db.prepare("insert or replace into yt_cache values(?,?,?)");
  const purge = db.prepare("delete from yt_cache where expires<=?");
  const forget = db.prepare("delete from yt_cache where k=?");
  const upsert = db.prepare(
    "insert or replace into yt_catalog values(?,?,?,?,?)",
  );
  const byId = db.prepare(
    "select value from yt_catalog where video=? and checked>?",
  );
  const remove = db.prepare("delete from yt_catalog where video=?");
  const touch = db.prepare("update yt_catalog set used=? where video=?");
  const stale = db.prepare(
    "delete from yt_catalog where checked<=? or used<=?",
  );
  const saved = db.prepare("update yt_stats set saved=saved+1 where id=1");
  const pending = new Map();
  function transaction(work) {
    db.exec("begin");
    try {
      work();
      db.exec("commit");
    } catch (error) {
      db.exec("rollback");
      throw error;
    }
  }
  function get(k) {
    const row = read.get(k, Date.now());
    return row ? JSON.parse(row.value) : null;
  }
  function save(k, v) {
    write.run(k, JSON.stringify(v), Date.now() + day);
  }
  function publicVideo(id) {
    const row = byId.get(id, Date.now() - 28 * day);
    return row && JSON.parse(row.value);
  }
  function video(id) {
    return publicVideo(id) || get("v:" + id);
  }
  function store(row, now, used = now) {
    upsert.run(
      row.video,
      JSON.stringify(row),
      normalize(row.title + " " + (row.channelTitle || "")),
      now,
      used,
    );
    forget.run("v:" + row.video);
  }
  function cleanup() {
    const now = Date.now();
    purge.run(now);
    stale.run(now - 28 * day, now - 28 * day);
  }
  cleanup();
  // Only import public search results. Direct links may be unlisted.
  for (const { k, value, expires } of db
    .prepare("select * from yt_cache where k glob 's:*'")
    .all()) {
    const rows = JSON.parse(value);
    for (const row of rows)
      if (!publicVideo(row.video)) store(row, expires - day);
    const words = terms(k.slice(2));
    if (words.length)
      write.run(
        "q:" + words.join(" "),
        JSON.stringify(rows.map((r) => r.video)),
        expires,
      );
    forget.run(k);
  }
  async function load(resource, params) {
    const url =
      "https://www.googleapis.com/youtube/v3/" +
      resource +
      "?" +
      new URLSearchParams(params);
    if (pending.has(url)) return pending.get(url);
    const work = (async () => {
      let response;
      try {
        response = await request(url, {
          headers: { "X-Goog-Api-Key": key },
          signal: AbortSignal.timeout(10000),
        });
      } catch {
        fail("O YouTube não respondeu. Tente de novo.", 503);
      }
      if (
        !response.ok &&
        resource === "playlistItems" &&
        response.status === 400
      ) {
        const data = await response.json().catch(() => null);
        throw Object.assign(Error("Falha ao consultar playlist."), {
          invalidPageToken:
            data?.error?.errors?.[0]?.reason === "invalidPageToken",
        });
      }
      if (!response.ok)
        fail(
          resource === "search"
            ? "Busca indisponível. Tente colar um link ou abrir o histórico."
            : "Não foi possível consultar o vídeo no YouTube.",
          503,
        );
      const data = await response.json();
      if (!Array.isArray(data.items))
        fail("Resposta inválida do YouTube.", 503);
      return data;
    })();
    pending.set(url, work);
    try {
      return await work;
    } finally {
      pending.delete(url);
    }
  }
  function localMatches(words) {
    const where = words.map(() => "instr(words,?)>0").join(" and ");
    return db
      .prepare(
        `select value from yt_catalog where checked>? and ${where}
      order by json_extract(value,'$.preferred') desc, instr(words,?)>0 desc, used desc, rowid desc limit 50`,
      )
      .all(Date.now() - 28 * day, ...words, words.join(" "))
      .map((r) => JSON.parse(r.value));
  }
  async function find(input, more = false, general = false) {
    const words = terms(input);
    if (!general && !words.length)
      fail("Digite o artista ou o título da música.");
    const cacheKey = general
      ? "all:" + input.trim().replace(/\s+/g, " ").toLowerCase()
      : "q:" + words.join(" ");
    const cached = get(cacheKey);
    const exact = (cached || [])
      .map(general ? video : publicVideo)
      .filter(Boolean);
    const local = general ? exact : unique([...exact, ...localMatches(words)]);
    function result(rows, source) {
      if (!general)
        transaction(() => {
          const now = Date.now();
          for (const r of rows) touch.run(now, r.video);
          if (source === "catalog") saved.run();
        });
      return {
        rows,
        source,
        canSearchMore: source !== "youtube" || !!get("page:" + cacheKey),
      };
    }
    if (
      !more &&
      (local.length >= 3 || (cached && (!cached.length || exact.length)))
    )
      return result(local, "catalog");
    const q = input
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ")
      .replace(/\bkaraok[eê](?=\s|$)/gu, "karaoke");
    const next = more && cached && get("page:" + cacheKey);
    const query =
      next?.q ||
      (general ? input.trim() : /\bkaraoke\b/.test(q) ? q : q + " karaoke");
    let page;
    try {
      page = await load("search", {
        part: "snippet",
        type: "video",
        videoEmbeddable: "true",
        videoSyndicated: "true",
        maxResults: 50,
        q: query,
        ...(next ? { pageToken: next.token } : {}),
      });
    } catch (error) {
      if (local.length) return result(local, "fallback");
      throw error;
    }
    const rows = general ? page.items.map(item) : unique(page.items.map(item));
    transaction(() => {
      const now = Date.now();
      for (const row of rows) {
        if (general) save("v:" + row.video, row);
        else store(row, now);
      }
      const ids = rows.map((r) => r.video);
      save(
        cacheKey,
        next ? [...new Set([...ids, ...cached])].slice(0, 100) : ids,
      );
      if (page.nextPageToken)
        save("page:" + cacheKey, { q: query, token: page.nextPageToken });
      else forget.run("page:" + cacheKey);
    });
    const merged = [
      ...rows,
      ...local.filter((l) => !rows.some((r) => r.video === l.video)),
    ];
    return result(general ? merged : unique(merged), "youtube");
  }
  async function search(input) {
    return (await find(input)).rows.slice(0, 10);
  }
  function stats() {
    return db
      .prepare(
        "select saved,(select count(*) from yt_catalog where checked>?) as videos from yt_stats where id=1",
      )
      .get(Date.now() - 28 * day);
  }
  let refreshing = false;
  async function refresh() {
    if (!key || refreshing) return;
    refreshing = true;
    try {
      cleanup();
      const batch = db
        .prepare(
          "select video,checked from yt_catalog where checked<=? order by checked limit 50",
        )
        .all(Date.now() - 7 * day);
      if (!batch.length) return;
      const { items } = await load("videos", {
        part: "snippet,status,contentDetails",
        id: batch.map((r) => r.video).join(","),
      });
      transaction(() => {
        for (const old of batch) {
          const current = db
            .prepare("select used from yt_catalog where video=? and checked=?")
            .get(old.video, old.checked);
          if (!current) continue;
          const raw = items.find((r) => r.id === old.video);
          if (raw && playable(raw) && raw.status.privacyStatus === "public")
            store(item(raw), Date.now(), current.used);
          else remove.run(old.video);
        }
      });
    } finally {
      refreshing = false;
    }
  }
  async function lookup(ids) {
    const found = new Map();
    for (const id of ids) {
      const row = video(id);
      if (row) found.set(id, row);
    }
    const missing = ids.filter((id) => !found.has(id));
    if (missing.length) {
      const { items } = await load("videos", {
        part: "snippet,status,contentDetails",
        id: missing.join(","),
      });
      for (const raw of items) {
        if (!playable(raw)) continue;
        const row = item(raw);
        save("v:" + row.video, row);
        found.set(row.video, row);
      }
    }
    return ids.map((id) => found.get(id)).filter(Boolean);
  }
  async function link(input) {
    const [row] = await lookup([videoId(input)]);
    if (!row)
      fail("Vídeo indisponível ou sem permissão para reprodução no telão.");
    return [row];
  }
  const channels = createChannelSync(db, {
    load,
    transaction,
    enabled: !!key,
    accept(id, raw, music, now) {
      if (!raw || !playable(raw) || raw.status.privacyStatus !== "public") {
        remove.run(id);
        forget.run("v:" + id);
        return false;
      }
      if (!music) return false;
      store(item(raw), now);
      return true;
    },
  });
  return {
    video,
    isKaraokeResult: (id) => !!publicVideo(id),
    search,
    find,
    stats,
    refresh,
    link,
    lookup,
    cleanup,
    channels,
  };
}
