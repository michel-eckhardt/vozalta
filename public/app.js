const $ = (s) => document.querySelector(s),
  modal = $("dialog"),
  icons = () => lucide.createIcons();
const esc = (v) =>
  String(v)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const icon = (n) => '<i data-lucide="' + n + '"></i>';
let state,
  id,
  room,
  timer,
  previous = "",
  revision = 0;
function alertUser(message) {
  const el = modal.open ? $("#error") : $("#toast");
  el.textContent = message;
  el.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => (el.hidden = true), 4200);
}
async function api(path, data = {}) {
  const res = await fetch("/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const value = await res.json();
  if (!res.ok) throw Object.assign(Error(value.error), { status: res.status });
  return value;
}
window.onunhandledrejection = (e) =>
  alertUser(e.reason.message || "Tente novamente.");
function show(title, html, submit) {
  $("#content").innerHTML =
    `<h2>${esc(title)}</h2>${html}<p id="error" style="color:#ad203f" hidden></p>`;
  if (submit)
    $("dialog form").onsubmit = async (e) => {
      e.preventDefault();
      const fields = Object.fromEntries(new FormData(e.target));
      if (e.submitter?.name) fields[e.submitter.name] = e.submitter.value;
      const buttons = e.target.querySelectorAll(
        "button[type=submit],button:not([type])",
      );
      buttons.forEach((btn) => (btn.disabled = true));
      try {
        await submit(fields);
      } finally {
        buttons.forEach((btn) => (btn.disabled = false));
      }
    };
  icons();
  modal.showModal();
}
function help() {
  show(
    "Como funciona",
    `<p><b>1. Entre na festa</b><br>Faça login, escolha um grupo e digite a senha que o anfitrião compartilhou. Você também pode criar seu grupo.</p>
 <p><b>2. Escolha o repertório</b><br>Use Karaokê para buscar versões para cantar, Qualquer vídeo para pesquisar livremente no YouTube ou Colar link para adicionar um vídeo pelo endereço. Cada convidado pode ter dois pedidos por grupo, incluindo o que está tocando. O anfitrião pode adicionar quantos quiser.</p>
 <p><b>3. Solte a voz</b><br>O anfitrião abre o link do telão na TV. Uma contagem de 10 segundos anuncia cada música. Ao terminar o vídeo, a fila avança. Use a lixeira para remover seus pedidos em espera. O anfitrião pode remover qualquer pedido em espera e é o único que pode pular a música atual.</p>
 <div id="channelStatus" hidden></div><button class="primary" onclick="modal.close()">Entendi</button>`,
  );
  const panel = $("#channelStatus");
  api("channel-status")
    .then((channels) => {
      if (!panel.isConnected || !channels.length) return;
      panel.className = "catalogInfo";
      panel.innerHTML =
        "<strong>Canais do catálogo</strong>" +
        channels
          .map((c) => {
            const counts =
              c.accepted.toLocaleString("pt-BR") +
              " de " +
              c.checked.toLocaleString("pt-BR") +
              " vídeos elegíveis para o telão";
            const update = c.updated
              ? new Date(c.updated).toLocaleString("pt-BR", {
                  dateStyle: "short",
                  timeStyle: "short",
                })
              : "";
            const message = {
              pending: "Aguardando a primeira atualização.",
              syncing: "Sincronizando · " + counts + " até agora.",
              retry: "Atualização adiada. Nova tentativa automática.",
              ready:
                "Última varredura completa · " +
                counts +
                ". Atualizado em " +
                update +
                ".",
            }[c.phase];
            return `<p><b>${esc(c.handle)}</b><br>${esc(message)}</p>`;
          })
          .join("");
      panel.hidden = false;
    })
    .catch(() => {
      /* A ajuda permanece disponível offline. */
    });
}
const colors = ["#ff9fc0", "#94dfc4", "#ffda68"];
function cover(i) {
  const art = [
    `<g transform="rotate(-12)"><rect x="-72" y="-41" width="148" height="90" rx="8"/><rect x="-75" y="-45" width="148" height="90" rx="7" fill="#ffefc7"/>
 <rect x="-65" y="-36" width="128" height="58" rx="5" fill="#ff784c"/>
 <path d="M-63 -18H61" stroke="#ffdc4e" stroke-width="10"/><path d="M-63 -8H61" stroke="#fff4d0" stroke-width="9"/>
 <rect x="-45" y="-14" width="90" height="29" rx="14"/><path d="M-13 0H13" stroke="white" stroke-width="9"/>
 ${[-30, 30].map((x) => `<circle cx="${x}" r="11" fill="white"/><circle cx="${x}" r="6" stroke-dasharray="3 3" stroke="white"/>`).join("")}
 <path d="M-46 44L-39 28H39L46 44Z" fill="#ff9fc0"/><circle cx="-29" cy="37" r="2"/><circle cx="29" cy="37" r="2"/><path d="M-48 -28H42"/></g>`,
    `<g transform="rotate(18)"><circle r="59"/>${[33, 39, 46, 52].map((r) => `<circle r="${r}" fill="none" stroke="#565459" stroke-width="1.3"/>`).join("")}
 <path d="M-55 -8L-45 -33L-23 -10L-26 -4ZM55 8L45 33L23 10L26 4Z" fill="#faf5e7" stroke="none"/>
 <circle r="26" fill="#ff825d"/><circle r="6" fill="white"/><path d="M-11 -13Q0 -21 11 -13" fill="none"/></g>`,
    `<g transform="rotate(9)"><path d="M-48 -25V-49H48V-25" fill="none" stroke-width="8"/><rect x="-72" y="-29" width="150" height="78" rx="8"/><rect x="-76" y="-33" width="150" height="78" rx="6" fill="#b59cff"/>
 <rect x="-66" y="-24" width="90" height="12" fill="white"/><path d="M-34 -24V-13M34 -19H62" stroke-width="5"/>
 ${[-45, 45].map((x) => `<circle cx="${x}" cy="15" r="22"/><circle cx="${x}" cy="15" r="15" stroke="#eee" stroke-width="1"/><circle cx="${x}" cy="15" r="8" fill="#fff"/>`).join("")}
 <rect x="-16" y="3" width="32" height="25" fill="#ff91ba"/><path d="M-11 11H11M-11 18H11"/></g>`,
  ][i];
  return `<svg viewBox="-170 -70 340 140" fill="#18171b" stroke="#18171b" stroke-width="3" stroke-linejoin="round" aria-hidden="true">
 <use href="#star" transform="translate(-114 -20) scale(.78)" fill="white"/><use href="#star" transform="translate(107 23) scale(.7)"/>
 <use href="#star" transform="translate(-94 34) scale(.38)"/><use href="#star" transform="translate(90 -37) scale(.43)" fill="white"/>
 <path d="M-103 5l-19 5M-96 13l-10 9M93 -9l15 -7M96 0l23 -1" stroke-linecap="round"/>${art}</svg>`;
}
function avatar(u) {
  return u.photo
    ? `<img class="avatar" referrerpolicy="no-referrer" alt="" src="${esc(u.photo)}">`
    : `<span class="avatar">${esc(
        u.name
          .split(" ")
          .map((x) => x[0])
          .join("")
          .slice(0, 2)
          .toUpperCase(),
      )}</span>`;
}
function cards(query = $(".filter input").value) {
  const rows = state.rooms.filter((r) =>
    r.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  $("#count").textContent = rows.length;
  $("#list").innerHTML =
    rows
      .map(
        (r) => `<button class="card" onclick="enter('${r.id}')">
 <div class="cover" style="background:${colors[r.cover]}">${cover(r.cover)}<span class="lock">${icon(r.joined ? "lock-open" : "lock-keyhole")}</span></div>
 <div class="info"><h3>${esc(r.name)}</h3>
 <div class="person">${avatar({ name: r.host, photo: r.photo })}Por ${esc(r.host)}</div>
 <div class="stats">${icon("users")}${r.people}<b>·</b>${icon("list-music")}${r.total} música${r.total === 1 ? "" : "s"}<span class="arrow">${icon("arrow-up-right")}</span></div></div></button>`,
      )
      .join("") ||
    (!state.user && !state.demo
      ? '<div class="empty"><button class="outline" style="margin:auto" onclick="login()">Entrar com Google para ver os grupos</button></div>'
      : '<div class="empty">Nenhum grupo encontrado.</div>');
  icons();
}
const googleLogo =
  '<svg width="18" height="18" viewBox="0 0 24 24"><path fill="#4285f4" d="M23 12q0 -1 -.2 -2H12v4.5h6.3q-.5 2 -2.3 3.2l3.7 3Q23 17.6 23 12"/><path fill="#34a853" d="M19.7 20.7A12 12 0 0 1 1.3 17.4L5.2 14A7.2 7.2 0 0 0 16 17.7Z"/><path fill="#fbbc05" d="M1.3 17.4a12 12 0 0 1 0 -10.8L5.2 10a7 7 0 0 0 0 4Z"/><path fill="#ea4335" d="M1.3 6.6A12 12 0 0 1 20 3.2l-3.4 3.4A7.2 7.2 0 0 0 5.2 10Z"/></svg>';
function script(src) {
  const s = document.createElement("script");
  s.src = src;
  document.head.append(s);
  return new Promise((ok, fail) => {
    s.onload = ok;
    s.onerror = () => fail(Error("Não foi possível carregar o serviço."));
  });
}
async function login(next) {
  if (state.user) return next?.();
  async function finish(data) {
    await api("login", data);
    modal.close();
    await route();
    next?.();
  }
  if (state.demo)
    return show(
      "Entrar na demonstração",
      '<form><label>Seu nome<input name="name" required minlength="2" maxlength="40" autocomplete="name" placeholder="Como podemos te chamar?"></label><button class="primary">Entrar</button></form><p class="muted">Perfil local para testes. A senha dos grupos de exemplo é 1234.</p>',
      finish,
    );
  show("Entrar", '<div id="google-login"></div>');
  if (!window.google?.accounts?.id)
    await script("https://accounts.google.com/gsi/client");
  const googleLogin = window.google?.accounts?.id;
  const target = $("#google-login");
  if (!modal.open || !target) return;
  if (!googleLogin)
    return alertUser("Não foi possível carregar o login do Google.");
  googleLogin.initialize({
    client_id: state.clientId,
    callback: ({ credential }) => finish({ credential }),
  });
  googleLogin.renderButton(target, {
    size: "large",
    locale: "pt-BR",
  });
}
function profile() {
  show(
    state.user.name,
    '<button class="outline" onclick="logout()">Sair da conta</button>',
  );
}
async function logout() {
  await api("logout");
  modal.close();
  location.hash = "";
  await route();
}
const password =
  '<label>Senha do grupo<input type="password" name="password" minlength="4" maxlength="100" required placeholder="Mínimo de 4 caracteres"></label>';
function createGroup() {
  if (!state.user) return login(createGroup);
  show(
    "Criar grupo",
    `<form><label>Nome do grupo<input required name="name" minlength="2" maxlength="48" placeholder="Ex. Sexta em casa"></label>${password}
 Capa<div class="actions">${colors.map((c, i) => `<button aria-label="Capa ${i + 1}" type="button" onclick="$('.active').classList.remove('active');this.classList.add('active')" class="swatch ${i ? "" : "active"}" data-cover="${i}" style="background:${c}">${cover(i)}</button>`).join("")}</div>
 <button class="primary">Criar grupo</button></form>`,
    async (data) => {
      const r = await api("create", {
        ...data,
        cover: +$(".active").dataset.cover,
      });
      modal.close();
      location.hash = r.id;
    },
  );
}
function enter(key) {
  if (!state.user) return login(() => enter(key));
  const r = state.rooms.find((r) => r.id === key);
  if (!r) return alertUser("Grupo encerrado.");
  if (r.joined) {
    location.hash = key;
    return;
  }
  show(
    r.name,
    `<form>${password}<button class="primary">Entrar no grupo</button></form>${state.demo ? " <small>Grupos de exemplo usam a senha 1234.</small>" : "<p class='muted'>No fim da festa, o anfitrião pode enviar um resumo com nomes e músicas ao e-mail do Google de cada participante.</p>"}`,
    async (data) => {
      await api("join", { ...data, id: key });
      modal.close();
      location.hash = key;
    },
  );
}
async function route() {
  const rev = ++revision;

  previous = "";
  id = null;
  room = null;
  modal.close();
  const data = await api("home");
  if (rev !== revision) return;
  state = data;
  const u = data.user;
  $("#account").innerHTML = u
    ? `<button onclick="profile()">${avatar(u)}<span class="username">${esc(u.name.split(" ")[0])}</span>${icon("chevron-down")}</button>`
    : `<button class="outline" onclick="login()">${data.demo ? icon("log-in") : googleLogo}${data.demo ? "Entrar" : "Entrar com Google"}</button>`;
  $("#notice").textContent = data.demo
    ? "Modo de demonstração • Perfis locais" +
      (data.search ? "" : " e músicas simuladas")
    : data.search
      ? ""
      : "Configure a chave do YouTube para ativar a busca.";
  const target = location.hash.slice(1);
  const chosen = data.rooms.find((r) => r.id === target);
  id = chosen?.joined ? target : null;
  $("#home").hidden = !!id;
  $("#pairShortcut").hidden = !!id;
  $("#stage").hidden = !id;
  deliveryNotice();
  window.scrollTo(0, 0);
  if (!id) {
    cards();
    if (target && !u && !data.demo) return login();
    if (target) {
      history.replaceState(null, "", location.pathname);
      if (chosen) enter(target);
      else alertUser("Grupo encerrado ou inexistente.");
    }
    return;
  }
  $("#stage").innerHTML =
    `<button onclick="location.hash=''">${icon("arrow-left")} Grupos</button>
 <div class="sectionHead"><h2>${esc(chosen.name)}</h2><div class="actions"><button class="outline" onclick="invite()">${icon("link")} Copiar convite</button><div id="end"></div></div></div>
 ${!data.demo && !data.hasEmail ? '<p class="mailNotice">Para receber o resumo da festa, saia da conta e entre novamente com o Google.</p>' : ""}
 <div class="columns"><div class="panel">
 <div id="now"></div>
 <h3>Escolher música</h3>
 <div class="songOptions" role="group" aria-label="Escolher música">
 <button data-mode="search" aria-pressed="true">${icon("mic")}Karaokê</button>
 <button data-mode="video" aria-pressed="false">${icon("play")}Qualquer vídeo</button>
 <button data-mode="link" aria-pressed="false">${icon("link")}Colar link</button>
 <button data-mode="history" aria-pressed="false">${icon("history")}Histórico</button>
 </div>
 <form class="meta" id="search"><input class="grow" aria-label="Artista ou música" placeholder="Artista ou música" required minlength="2" maxlength="2048"><button class="primary" aria-label="Buscar">${icon("search")}</button></form>
 <div class="muted" id="songHint">${catalogHint}</div>
 <div id="hits" aria-live="polite"></div></div>
 <div class="panel"><h3>Fila de músicas</h3><p class="muted" id="usage"></p><p class="muted">Karaokê tem prioridade entre os pedidos em espera.</p><div id="queue"></div></div></div>`;
  $("#search").onsubmit = search;
  document
    .querySelectorAll(".songOptions button")
    .forEach((btn) => (btn.onclick = () => selectMode(btn.dataset.mode)));
  icons();
  await sync();
}
async function invite() {
  const link = (state.inviteOrigin || location.origin) + "/#" + id;
  try {
    await navigator.clipboard.writeText(link);
    alertUser("Link copiado! Envie também a senha.");
  } catch {
    show(
      "Link do grupo",
      '<input readonly onclick="this.select()" value="' + esc(link) + '">',
    );
  }
}
function deliveryNotice() {
  const d = state.delivery;
  const el = $("#mailStatus");
  el.hidden = !d;
  if (!d) return;
  const pending = d.total - d.accepted - d.failed;
  el.textContent =
    `Último resumo da festa • ${d.accepted} de ${d.total} envios aceitos pelo Brevo` +
    (pending ? ` • ${pending} na fila` : "") +
    (d.failed
      ? ` • ${d.failed} com falha. Confira os registros do Brevo.`
      : "");
}
async function closeGroup() {
  const group = id;
  const data = await api("recap", { id });
  if (id !== group) return;
  const send = data.ready && data.total && data.eligible;
  const missing = data.people - data.eligible;
  show(
    "Resumo da festa",
    `<p>${data.total ? "Prévia do seu e-mail. Cada participante recebe uma cópia personalizada." : "Nenhuma música chegou ao fim desde o início do registro. Ainda não há resumo para enviar."}</p>
    ${data.html ? '<iframe class="recapPreview" title="Prévia do e-mail" sandbox=""></iframe>' : ""}
    ${data.total && !data.ready ? '<p class="mailNotice">Envio desativado. Configure BREVO_API_KEY e EMAIL_FROM no servidor.</p>' : ""}
    ${data.total && missing ? `<p class="muted">${missing} de ${data.people} participantes sem e-mail verificado. Peça que entrem novamente com Google antes de encerrar.</p>` : ""}
    <p class="muted">Encerrar apaga o grupo e a fila para todos. Músicas puladas ou em andamento ficam fora do resumo.</p>
    <form>${send ? `<button class="primary" name="send" value="yes">${icon("mail")} Encerrar e enviar para ${data.eligible} ${data.eligible === 1 ? "pessoa" : "pessoas"}</button>` : ""}
    <button class="${send ? "outline" : "primary"}">Encerrar sem enviar</button></form>`,
    async ({ send }) => {
      const result = await api("close", {
        id: group,
        send: send === "yes",
        total: data.total,
        eligible: data.eligible,
        people: data.people,
      });
      modal.close();
      location.hash = "";
      if (result.queued) alertUser("Resumo na fila de envio.");
    },
  );
  if (data.html) $(".recapPreview").srcdoc = data.html;
}
function title(s) {
  return esc(
    s.title
      .replaceAll("&amp;", "&")
      .replaceAll("&#39;", "'")
      .replaceAll("&quot;", '"'),
  );
}
let lookupVersion = 0;
function selectMode(mode) {
  lookupVersion++;
  document
    .querySelectorAll(".songOptions button")
    .forEach((btn) =>
      btn.setAttribute("aria-pressed", String(btn.dataset.mode === mode)),
    );
  const input = $("#search input"),
    button = $("#search button");
  $("#search").hidden = mode === "history";
  $("#hits").replaceChildren();
  input.value = "";
  input.inputMode = mode === "link" ? "url" : "text";
  input.placeholder =
    mode === "link"
      ? "Cole o link do YouTube"
      : mode === "video"
        ? "Pesquisar no YouTube"
        : "Artista ou música";
  input.setAttribute("aria-label", input.placeholder);
  button.disabled = false;
  button.innerHTML = icon(mode === "link" ? "arrow-right" : "search");
  button.setAttribute(
    "aria-label",
    mode === "link" ? "Verificar link" : "Buscar",
  );
  $("#songHint").textContent = {
    search: catalogHint,
    video:
      "Pesquise no YouTube sem adicionar “karaoke”. Só aparecem vídeos com reprodução permitida no telão.",
    link: "Cole o endereço de um vídeo do YouTube e confira o resultado antes de adicionar.",
    history:
      "Suas últimas 50 músicas concluídas, incluindo as de outras festas.",
  }[mode];
  icons();
  if (mode === "history") return lookup(mode);
  input.focus();
}
function search(e) {
  e.preventDefault();
  const query = $("#search input").value.trim();
  const mode = $('.songOptions [aria-pressed="true"]').dataset.mode;
  const url = /^(?:https?:\/\/|(?:[\w-]+\.)*youtu(?:be\.com|\.be)\/)/i.test(
    query,
  );
  return lookup(url ? "link" : mode, query);
}
const catalogHint =
  "Busque por artista ou música. Consultamos o catálogo antes do YouTube.";
function showHits(container, mode, query, result, limit = 10) {
  const { rows, source, stats } = result;
  const labels = {
    catalog:
      mode === "video"
        ? "YouTube • Busca salva"
        : "Catálogo do VozAlta • Vídeos do YouTube",
    youtube: "Busca no YouTube",
    fallback: "YouTube indisponível. Mostrando resultados salvos.",
  };
  const list =
    rows
      .slice(0, limit)
      .map(
        (
          s,
        ) => `<div class="row">${s.video === "sample" ? "" : `<img loading="lazy" class="thumb" alt="" src="https://i.ytimg.com/vi/${esc(s.video)}/default.jpg">`}
   <div class="grow">${title(s)}<div class="muted ${s.preferred ? "preferred" : ""}">${s.preferred ? "★ " : ""}${esc(s.channelTitle || "Demonstração sem reprodução")}</div>${s.played ? '<div class="muted">' + new Date(s.played).toLocaleDateString("pt-BR") + "</div>" : ""}</div>
   <button class="primary" aria-label="Adicionar à fila">${icon("plus")}</button></div>`,
      )
      .join("") ||
    (mode === "history"
      ? "Nenhuma música disponível. Seu histórico começa quando um vídeo toca até o fim."
      : "Nenhuma música encontrada.");
  container.innerHTML =
    (source
      ? `<div class="catalogInfo"><strong>${labels[source]}</strong>
 ${stats ? `<div class="muted">Todos os grupos · ${stats.videos} ${stats.videos === 1 ? "vídeo" : "vídeos"} · ${stats.saved} ${stats.saved === 1 ? "busca local" : "buscas locais"} sem consultar a API</div>` : ""}
 ${result.canSearchMore ? '<button class="outline" id="moreYouTube">Buscar mais no YouTube</button>' : ""}</div>`
      : "") + list;
  const more = container.querySelector("#moreYouTube");
  if (more) more.onclick = () => lookup(mode, query, true);
  container.querySelectorAll(".row button").forEach((button, i) => {
    button.onclick = () => add(rows[i], button, mode, query);
  });
  if (rows.length > limit) {
    const expand = document.createElement("button");
    expand.className = "outline";
    expand.textContent = "Mostrar mais resultados";
    expand.onclick = () => showHits(container, mode, query, result, limit + 10);
    container.append(expand);
  }
  icons();
}
async function lookup(mode, query, more = false) {
  const version = ++lookupVersion,
    container = $("#hits"),
    btn = $("#search button");
  btn.disabled = true;
  container.textContent =
    mode === "history"
      ? "Carregando histórico…"
      : mode === "link"
        ? "Verificando vídeo…"
        : more
          ? "Buscando no YouTube…"
          : "Buscando…";
  try {
    const data = await api(mode === "video" ? "search" : mode, {
      id,
      query,
      general: mode === "video",
      details: mode === "search" || mode === "video",
      more,
    });
    if (!container.isConnected || version !== lookupVersion) return;
    showHits(
      container,
      mode,
      query,
      Array.isArray(data) ? { rows: data } : data,
      mode === "history" ? 50 : 10,
    );
  } catch (e) {
    if (version === lookupVersion) container.textContent = e.message;
  } finally {
    if (version === lookupVersion) btn.disabled = false;
  }
}
async function add(song, btn, mode, query) {
  btn.disabled = true;
  try {
    await api("add", { id, ...song, mode });
    if (mode === "link" && btn.isConnected) {
      const input = $("#search input");
      if (input.value.trim() === query) input.value = "";
      $("#hits").replaceChildren();
    }
    await sync();
    alertUser("Pedido adicionado à fila!");
  } finally {
    btn.disabled = false;
  }
}
async function skip(song) {
  await api("skip", { id, song });
  await sync();
}
function confirmRemoval(song) {
  const group = id;
  show(
    "Remover da fila?",
    `<p class="removalInfo"><strong>${title(song)}</strong><br>Pedido de ${esc(song.name)}</p>
     <form><button type="button" class="outline" onclick="modal.close()">Cancelar</button>
     <button class="primary removeConfirm">${icon("trash-2")} Remover da fila</button></form>`,
    async () => {
      await api("remove", { id: group, song: song.id });
      if (id !== group) return;
      if (modal.open && $(".removeConfirm")) modal.close();
      await sync();
      alertUser("Pedido removido da fila.");
    },
  );
}
let request = 0;
async function sync() {
  const seq = ++request,
    rev = revision;
  if (!id) {
    if (!state || modal.open) return;
    const data = await api("home");
    if (
      rev === revision &&
      seq === request &&
      JSON.stringify(data) !== JSON.stringify(state)
    ) {
      if (data.user?.id !== state.user?.id) return route();
      state = data;
      deliveryNotice();
      cards();
    }
    return;
  }
  let next;
  try {
    next = await api("room", { id });
  } catch (e) {
    if (rev === revision && [401, 403, 404].includes(e.status))
      location.hash = "";
    else throw e;
    return;
  }
  if (rev !== revision || seq !== request || previous === JSON.stringify(next))
    return;
  room = next;
  previous = JSON.stringify(next);
  const [first, ...queue] = room.queue;
  $("#end").innerHTML = room.host
    ? '<button class="primary" onclick="tvLink()">Telão</button><button class="outline" onclick="closeGroup()">Encerrar grupo</button>'
    : "";
  $("#usage").textContent =
    room.people +
    " participante" +
    (room.people === 1 ? "" : "s") +
    " • Suas músicas " +
    room.queue.filter((s) => s.uid === state.user.id).length +
    (room.host ? " • Sem limite" : "/2");
  const item = (s) =>
    `<div class="grow"><strong>${title(s)}</strong><div class="person">${avatar(s)}${esc(s.name)}${s.karaoke ? '<span class="karaokeTag">Karaokê</span>' : ""}</div></div>`;
  $("#now").innerHTML = first
    ? `<div class="meta"><b>No topo da fila</b>${room.host ? `<button class="outline" onclick="skip(${first.id})">${icon("skip-forward")} Pular</button>` : ""}</div>${item(first)}<hr style="margin:22px 0;border:1px solid #eee">`
    : "";
  $("#queue").innerHTML =
    queue
      .map(
        (s, i) => `<div class="row"><span>${i + 1}</span>${item(s)}
        ${room.host || s.uid === state.user.id ? `<button class="removeSong" title="Remover da fila" aria-label="Remover ${title(s)} da fila" data-index="${i}">${icon("trash-2")}</button>` : ""}</div>`,
      )
      .join("") ||
    '<div class="empty">' +
      (first ? "Ninguém na espera." : "Escolha a primeira música!") +
      "</div>";
  $("#queue")
    .querySelectorAll(".removeSong")
    .forEach((button) => {
      button.onclick = () => confirmRemoval(queue[button.dataset.index]);
    });
  icons();
}
window.onhashchange = route;
route();
setInterval(() => sync().catch(() => {}), 2500);

async function tvLink() {
  const group = id;
  const { token, displayOrigin, code } = await api("tv-link", { id });
  if (id !== group) return;
  const url = (displayOrigin || location.origin) + "/tv#" + token;
  const local =
    !displayOrigin && ["localhost", "127.0.0.1"].includes(location.hostname);
  show(
    "Conectar o telão",
    `<p>Na TV, abra este endereço e salve nos favoritos.</p>
    <b class="tvAddress">${esc(new URL(url).host)}/tv</b>
    <p>Digite este código na TV</p>
    <div class="pinDisplay">${code.slice(0, 3)} ${code.slice(3)}</div>
    <p class="muted">Uso único. Válido por 5 minutos.</p>
    <button class="outline" onclick="tvLink()">Gerar novo código</button>
    <details><summary>Usar o link direto</summary>
 <input class="tvLink" readonly aria-label="Link do telão" onclick="this.select()" value="${esc(url)}">
 <div class="actions"><a class="primary" href="/tv#${esc(token)}" target="_blank" rel="noopener">${icon("tv")} Abrir telão</a><button class="outline" onclick="copyTV(this)">Copiar link</button></div>
 ${local ? '<p class="muted">Este endereço é local. Para usar agora, conecte o computador à TV por HDMI ou espelhe a aba. Outra TV precisa de um endereço acessível pela rede.</p>' : ""}
 <p class="muted">Se o navegador bloquear a reprodução automática, dê play na TV. Use F11 para tela cheia.</p></details>`,
  );
}
async function copyTV(btn) {
  const input = $(".tvLink");
  try {
    await navigator.clipboard.writeText(input.value);
    btn.textContent = "Copiado!";
  } catch {
    input.select();
    alertUser("Copie o link selecionado.");
  }
}
