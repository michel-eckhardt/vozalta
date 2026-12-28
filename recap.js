import { randomUUID } from "node:crypto";

const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const decode = (s) =>
  s.replaceAll("&amp;", "&").replaceAll("&#39;", "'").replaceAll("&quot;", '"');
const count = (n) => n + " " + (n === 1 ? "música" : "músicas");
const table =
  '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">';
const pad = (n) => String(n).padStart(2, "0");
const url = (id) => "https://www.youtube.com/watch?v=" + encodeURIComponent(id);
export function summarize(plays) {
  const voices = new Map(),
    tracks = new Map();
  for (const p of plays) {
    if (!voices.has(p.uid))
      voices.set(p.uid, { name: p.name, uid: p.uid, count: 0 });
    voices.get(p.uid).count++;
    if (!tracks.has(p.video))
      tracks.set(p.video, { title: decode(p.title), count: 0 });
    tracks.get(p.video).count++;
  }
  const rank = [...voices.values()].sort((a, b) => b.count - a.count);
  let position = 0;
  rank.forEach((v, i) => {
    if (i === 0 || v.count !== rank[i - 1].count) position = i + 1;
    v.position = position;
  });
  const repeat = [...tracks.values()].sort((a, b) => b.count - a.count)[0];
  return {
    rank,
    unique: tracks.size,
    repeat: repeat?.count > 1 ? repeat : null,
  };
}

export function renderRecap({ room, people, plays, closed }, person) {
  const { rank, unique, repeat } = summarize(plays);
  const date = new Date(closed).toLocaleDateString("pt-BR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "America/Sao_Paulo",
  });
  const mine = rank.find((v) => v.uid === person.uid);
  const hello =
    person.name.split(" ")[0] +
    ", " +
    (mine
      ? "você cantou " + count(mine.count) + "!"
      : "que bom ter você na plateia!");
  const subject =
    "VozAlta • " + room.replace(/[\r\n]/g, " ") + " • " + count(plays.length);
  const stats = [
    [plays.length, "Músicas"],
    [people, "Participantes"],
    [rank.length, "Vozes"],
  ];
  const highlights = repeat
    ? "Teve bis! " + repeat.title + " tocou " + repeat.count + " vezes."
    : unique +
      " " +
      (unique === 1 ? "faixa diferente" : "faixas diferentes") +
      " no repertório.";
  const leaders = rank.filter((v) => v.position <= 3);
  const textContent = [
    room,
    date,
    hello,
    count(plays.length) + " • " + people + " participantes",
    highlights,
    "Quem mais cantou",
    ...leaders.map((v) => v.position + "º " + v.name + " — " + count(v.count)),
    "Repertório",
    ...plays.map(
      (p, i) =>
        pad(i + 1) +
        ". " +
        decode(p.title) +
        " — " +
        p.name +
        " " +
        url(p.video),
    ),
    "Contamos os vídeos concluídos em nome de quem fez cada pedido. Até a próxima!",
  ].join("\n");
  const htmlContent = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title>
 <style>@media(max-width:520px){.box{padding:22px 17px!important}.headline{font-size:34px!important}.metric{font-size:11px!important}.outer{padding:8px!important}}</style></head>
 <body style="margin:0;background:#f5f2eb;color:#191720;font-family:Arial,Helvetica,sans-serif">
 ${table}<tr><td class="outer" align="center" style="padding:28px 10px">
 <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:610px;background:#fff;border:2px solid #191720;border-radius:22px;overflow:hidden;text-align:left;color:#191720">
 <tr><td class="box" style="padding:22px 32px;background:#191720;color:white">${table}<tr><td style="font-size:24px;font-weight:900;letter-spacing:-1px;color:#fff"><span style="color:#ffda68">♫</span> VozAlta</td><td align="right" style="color:#e5d9ff;font-size:13px">${esc(date)}</td></tr></table></td></tr>
 <tr><td class="box" style="background:#bca4ff;padding:32px;border-bottom:2px solid #191720">
 <div style="font-size:12px;letter-spacing:2px;font-weight:bold">★ &nbsp; RESUMO DA FESTA</div>
 <h1 class="headline" style="font-size:44px;line-height:1.05;margin:14px 0;letter-spacing:-1.8px;overflow-wrap:anywhere">${esc(room)}</h1>
 <div style="font-size:19px;line-height:1.4">${esc(hello)}</div></td></tr>
 <tr><td>${table}<tr>${stats.map(([n, label], i) => `<td width="33%" align="center" style="background:${["#ffda68", "#94dfc4", "#ff9fc0"][i]};padding:17px 0;border-bottom:2px solid #191720;${i ? "border-left:2px solid #191720" : ""}"><strong style="font-size:31px">${pad(n)}</strong><br><span class="metric" style="font-size:14px;font-weight:bold">${label}</span></td>`).join("")}</tr></table></td></tr>
 <tr><td class="box" style="padding:28px 32px"><h2 style="margin:0 0 14px;font-size:23px;letter-spacing:-.7px">Quem mais cantou</h2>
 ${table}${leaders.map((v) => `<tr><td width="42" style="padding:8px 0"><span style="display:inline-block;width:32px;line-height:32px;text-align:center;border-radius:16px;background:${v.position === 1 ? "#ffda68" : "#eee8ff"};font-weight:bold">${v.position}º</span></td><td style="font-weight:bold">${esc(v.name)}${v.uid === person.uid ? " · você" : ""}</td><td align="right" style="white-space:nowrap;font-size:14px">${count(v.count)}</td></tr>`).join("")}</table>
 <div style="background:#f4efff;border-radius:12px;font-size:15px;line-height:1.5;margin:20px 0 26px;padding:14px 18px">${esc(highlights)}</div>
 <h2 style="margin:0 0 4px;font-size:23px;letter-spacing:-.7px">Na ordem do show</h2>
 <div style="color:#625f67;font-size:14px;margin-bottom:14px">Toque no título para rever no YouTube.</div>
 ${table}${plays.map((p, i) => `<tr><td width="36" style="color:#736985;font-size:14px;border-top:1px solid #e6e2db">${pad(i + 1)}</td><td style="padding:13px 0;line-height:1.45;border-top:1px solid #e6e2db"><a href="${url(p.video)}" style="font-size:16px;font-weight:bold;color:#352263;text-decoration:underline">${esc(decode(p.title))}</a><br><span style="font-size:14px;color:#625f67">${esc(p.name)}</span></td></tr>`).join("")}</table>
 </td></tr><tr><td align="center" style="background:#191720;color:white;padding:24px"><b style="color:#ffda68;font-size:18px">Até a próxima! ♪</b><p style="font-size:12px;line-height:1.55;margin:10px 0 0;color:#ded9e9">Você recebeu este resumo porque participou da festa.<br>O ranking conta os vídeos concluídos de quem fez cada pedido.</p></td></tr>
 </table></td></tr></table></body></html>`;
  return { subject, textContent, htmlContent };
}

export function createRecaps(
  db,
  { BREVO_API_KEY: key, EMAIL_FROM: from } = process.env,
  request = fetch,
) {
  db.exec(`
 create table if not exists contacts(uid text primary key references users on delete cascade,email text not null);
 create table if not exists performances(id integer primary key, room text references rooms on delete cascade,uid text references users, video text,title text);
 create index if not exists party_plays on performances(room,id);
 create table if not exists recaps(room text primary key,owner text,closed integer,summary text);
 create table if not exists deliveries(id text primary key,room text references recaps on delete cascade,uid text,email text,attempt integer default 0,due integer,status text,unique(room,uid));
 `);
  const ready = !!key && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(from || "");
  function contact(uid, email) {
    if (email)
      db.prepare("insert or replace into contacts values(?,?)").run(uid, email);
    else db.prepare("delete from contacts where uid=?").run(uid);
  }
  function snapshot(room) {
    const people = db
      .prepare(
        "select u.id uid,u.name,c.email from members m join users u on m.uid=u.id left join contacts c on c.uid=u.id where m.room=?",
      )
      .all(room.id);
    const plays = db
      .prepare(
        "select p.uid,u.name,p.title,p.video from performances p join users u on u.id=p.uid where p.room=? order by p.id",
      )
      .all(room.id);
    const recipients = people.filter((p) => p.email);
    const summary = {
      room: room.name,
      people: people.length,
      plays,
      closed: Date.now(),
    };
    const host = people.find((p) => p.uid === room.owner);
    return { summary, recipients, host };
  }
  function preview(room) {
    const { summary, recipients, host } = snapshot(room);
    return {
      ready,
      people: summary.people,
      eligible: recipients.length,
      total: summary.plays.length,
      html: summary.plays.length
        ? renderRecap(summary, host).htmlContent
        : null,
    };
  }
  function close(room, send, expected) {
    db.exec("begin immediate");
    try {
      let queued = 0;
      if (send) {
        const { summary, recipients } = snapshot(room);
        if (
          expected &&
          (expected.total !== summary.plays.length ||
            expected.eligible !== recipients.length ||
            expected.people !== summary.people)
        )
          throw Object.assign(
            Error(
              "A festa mudou. Feche e abra a prévia novamente antes de enviar.",
            ),
            { status: 409 },
          );
        if (!ready || !recipients.length || !summary.plays.length)
          throw Object.assign(
            Error(
              "Envio indisponível. Confira o remetente, os participantes e as músicas concluídas.",
            ),
            { status: 409 },
          );
        db.prepare("insert into recaps values(?,?,?,?)").run(
          room.id,
          room.owner,
          summary.closed,
          JSON.stringify(summary),
        );
        const add = db.prepare(
          "insert into deliveries(id,room,uid,email,due,status) values(?,?,?,?,?,'pending')",
        );
        for (const recipient of recipients) {
          add.run(
            randomUUID(),
            room.id,
            recipient.uid,
            recipient.email,
            summary.closed,
          );
          queued++;
        }
      }
      db.prepare("delete from rooms where id=?").run(room.id);
      db.exec("commit");
      return { queued };
    } catch (e) {
      db.exec("rollback");
      throw e;
    }
  }
  function status(uid) {
    return db
      .prepare(
        `select count(*) total,sum(status='accepted') accepted,sum(status='failed') failed from deliveries where room=(select room from recaps where owner=? order by closed desc limit 1) having count(*)>0`,
      )
      .get(uid);
  }
  async function deliver(email, mail, id) {
    return request("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "Content-Type": "application/json", "api-key": key },
      body: JSON.stringify({
        sender: { name: "VozAlta", email: from },
        to: [{ email }],
        headers: { IdempotencyKey: id },
        subject: mail.subject,
        textContent: mail.textContent,
        htmlContent: mail.htmlContent,
      }),
      signal: AbortSignal.timeout(12000),
    });
  }
  async function sendTest(uid, mail) {
    const recipient = db
      .prepare("select email from contacts where uid=?")
      .get(uid);
    if (!ready || !recipient)
      throw Object.assign(
        Error("Confira o Brevo e entre novamente com o Google."),
        { status: 409 },
      );
    const response = await deliver(recipient.email, mail, randomUUID()).catch(
      () => null,
    );
    if (!response)
      throw Object.assign(
        Error(
          "O Brevo não confirmou o envio. Consulte os registros antes de repetir.",
        ),
        { status: 502 },
      );
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.messageId) {
      const code = /^[a-z_]{1,45}$/.test(result.code)
        ? result.code
        : "sem confirmação";
      throw Object.assign(
        Error(
          "Brevo (" +
            response.status +
            "): " +
            code +
            ". Consulte os registros de envio.",
        ),
        { status: 502 },
      );
    }
    return { accepted: true };
  }
  let busy = false;
  async function processNext() {
    if (busy || !ready) return;
    busy = true;
    try {
      const now = Date.now();
      const row = db
        .prepare(
          `select d.*,r.summary,u.name from deliveries d join recaps r on d.room=r.room join users u on u.id=d.uid where status='pending' and due<=? order by due limit 1`,
        )
        .get(now);
      if (!row) return;
      const mail = renderRecap(JSON.parse(row.summary), row);
      let status = "pending";
      try {
        const response = await deliver(row.email, mail, row.id);
        const result = await response.json().catch(() => ({}));
        if (
          response.ok ||
          (result.code === "duplicate_parameter" &&
            result.metadata?.duplicate === true)
        )
          status = "accepted";
        else if (response.status < 500 && response.status !== 429)
          status = "failed";
      } catch {
        /* A mesma chave evita duplicação em uma nova tentativa. */
      }
      if (status === "pending" && row.attempt >= 3) status = "failed";
      db.prepare(
        "update deliveries set status=?,attempt=attempt+1,due=?,email=? where id=?",
      ).run(
        status,
        Date.now() + [15000, 60000, 180000, 0][row.attempt],
        status === "pending" ? row.email : null,
        row.id,
      );
      db.prepare(
        "update recaps set summary=null where room=? and not exists(select 1 from deliveries where room=? and status='pending')",
      ).run(row.room, row.room);
    } finally {
      busy = false;
    }
  }
  function cleanup() {
    db.prepare("delete from recaps where closed<?").run(Date.now() - 86400000);
  }
  return {
    contact,
    preview,
    close,
    processNext,
    cleanup,
    status,
    ready,
    sendTest,
  };
}
