const day = 86400000;
export const singKing = "UCwTRjvjVge51X-ILJ4i22ew";
const channels = [{ id: singKing, handle: "@singkingkaraoke" }];

function karaoke(raw) {
  const title = raw.snippet.title;
  return (
    /karaok[eê]/iu.test(title) &&
    !/\bmini karaoke\b|#shorts\b/i.test(title) &&
    raw.snippet.liveBroadcastContent !== "live"
  );
}

// A single page per tick. Commit the cursor together with the songs.
export function createChannelSync(db, { load, transaction, accept, enabled }) {
  db.exec(
    "create table if not exists yt_sync(channel text primary key, state text not null)",
  );
  const read = db.prepare("select state from yt_sync where channel=?");
  const write = db.prepare("insert or replace into yt_sync values(?,?)");
  function state(id) {
    const row = read.get(id);
    return row ? JSON.parse(row.state) : {};
  }
  function status() {
    return channels.map(({ id, handle }) => {
      const {
        lastFull,
        updated,
        checked = 0,
        accepted = 0,
        token,
        errors,
      } = state(id);
      return {
        handle,
        lastFull,
        updated,
        checked,
        accepted,
        phase: errors
          ? "retry"
          : token
            ? "syncing"
            : updated
              ? "ready"
              : "pending",
      };
    });
  }
  async function sync({ id, handle }, s) {
    const now = Date.now();
    if (!s.token || now - s.started > day) {
      const { items } = await load("channels", {
        part: "contentDetails",
        forHandle: handle,
      });
      const playlist = items.find((c) => c.id === id)?.contentDetails
        ?.relatedPlaylists?.uploads;
      if (!playlist) throw Error("Playlist não encontrada");
      s = {
        ...s,
        playlist,
        started: now,
        token: null,
        full: !s.lastFull || now - s.lastFull >= 7 * day,
      };
      if (s.full) {
        s.checked = 0;
        s.accepted = 0;
      }
    }
    const page = await load("playlistItems", {
      part: "contentDetails",
      playlistId: s.playlist,
      maxResults: 50,
      ...(s.token ? { pageToken: s.token } : {}),
    });
    const ids = [
      ...new Set(
        page.items.map((i) => i.contentDetails?.videoId).filter(Boolean),
      ),
    ];
    const { items } = ids.length
      ? await load("videos", {
          part: "snippet,status,contentDetails",
          id: ids.join(","),
        })
      : { items: [] };
    const videos = new Map(items.map((v) => [v.id, v]));
    transaction(() => {
      for (const video of ids) {
        const raw = videos.get(video);
        if (raw && raw.snippet?.channelId !== id) continue;
        const included = accept(video, raw, raw && karaoke(raw), now);
        if (s.full && included) s.accepted++;
      }
      if (s.full) s.checked += ids.length;
      s.token = s.full ? page.nextPageToken : null;
      s.errors = 0;
      if (!s.token) {
        s.updated = now;
        if (s.full) s.lastFull = now;
        s.next = now + day;
      } else s.next = now + 1000;
      write.run(id, JSON.stringify(s));
    });
  }
  let busy = false;
  let wakeAt = 0;
  async function tick() {
    if (!enabled || busy || Date.now() < wakeAt) return;
    busy = true;
    try {
      let failure;
      for (const channel of channels) {
        const s = state(channel.id);
        if (s.next > Date.now()) continue;
        try {
          await sync(channel, s);
        } catch (error) {
          const retry = state(channel.id);
          retry.errors = (retry.errors || 0) + 1;
          if (error.invalidPageToken) retry.token = null;
          retry.next =
            Date.now() +
            Math.min(6 * 3600000, 60000 * 2 ** Math.min(retry.errors - 1, 9));
          write.run(channel.id, JSON.stringify(retry));
          failure = error;
        }
      }
      wakeAt = Math.min(...channels.map((c) => state(c.id).next || 0));
      if (failure) throw failure;
    } finally {
      busy = false;
    }
  }
  return { tick, status };
}
