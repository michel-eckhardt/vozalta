const day = 86400000;
const singKing = "UCwTRjvjVge51X-ILJ4i22ew";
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
  return items
    .map(item)
    .sort((a, b) => Number(b.preferred) - Number(a.preferred))
    .slice(0, 10);
}

export function createCatalog(db, key, request = fetch) {
  db.exec(
    "create table if not exists yt_cache(k text primary key, value text not null, expires integer not null)",
  );
  const read = db.prepare("select value from yt_cache where k=? and expires>?");
  const write = db.prepare("insert or replace into yt_cache values(?,?,?)");
  const purge = db.prepare("delete from yt_cache where expires<=?");
  const pending = new Map();
  function get(k) {
    const row = read.get(k, Date.now());
    return row ? JSON.parse(row.value) : null;
  }
  function save(k, v) {
    write.run(k, JSON.stringify(v), Date.now() + day);
  }
  function video(id) {
    return get("v:" + id);
  }
  function cleanup() {
    purge.run(Date.now());
  }
  cleanup();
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
      if (!response.ok)
        fail(
          resource === "search"
            ? "Busca indisponível. Tente colar um link ou abrir o histórico."
            : "Não foi possível consultar o vídeo no YouTube.",
          503,
        );
      return (await response.json()).items;
    })();
    pending.set(url, work);
    try {
      return await work;
    } finally {
      pending.delete(url);
    }
  }
  async function search(input) {
    let q = input
      .normalize("NFC")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ")
      .replace(/\bkaraok[eê](?=\s|$)/gu, "karaoke");
    if (!/\bkaraoke\b/.test(q)) q += " karaoke";
    const cacheKey = "s:" + q;
    const cached = get(cacheKey);
    if (cached) return cached;
    const items = await load("search", {
      part: "snippet",
      type: "video",
      videoEmbeddable: "true",
      videoSyndicated: "true",
      maxResults: 50,
      q,
    });
    const rows = rankVideos(items);
    save(cacheKey, rows);
    for (const row of rows) save("v:" + row.video, row);
    return rows;
  }
  async function lookup(ids) {
    const found = new Map();
    for (const id of ids) {
      const row = video(id);
      if (row) found.set(id, row);
    }
    const missing = ids.filter((id) => !found.has(id));
    if (missing.length) {
      const items = await load("videos", {
        part: "snippet,status",
        id: missing.join(","),
      });
      for (const raw of items) {
        if (
          !raw.status?.embeddable ||
          raw.status.privacyStatus === "private" ||
          raw.snippet.liveBroadcastContent === "upcoming"
        )
          continue;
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
  return { video, search, link, lookup, cleanup };
}
