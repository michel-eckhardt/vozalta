const $ = (s) => document.querySelector(s);
const token = location.hash.slice(1);
const crowd = $("#crowd"),
  enableCrowd = $("#enableCrowd");
let audioRun = 0;
function silenceCrowd() {
  audioRun++;
  crowd.pause();
  crowd.currentTime = 0;
  enableCrowd.hidden = true;
}
function cheer(deadline) {
  const run = audioRun;
  crowd.volume = 0.8;
  enableCrowd.onclick = async () => {
    if (run !== audioRun || performance.now() >= deadline) return;
    enableCrowd.hidden = true;
    try {
      crowd.currentTime = Math.max(
        0,
        10 - (deadline - performance.now()) / 1000,
      );
      await crowd.play();
    } catch (error) {
      if (run === audioRun && error.name === "NotAllowedError") {
        enableCrowd.hidden = false;
        enableCrowd.focus();
      }
    }
  };
  enableCrowd.onclick();
}
window.onhashchange = () => location.reload();
let inviteReady = false,
  retryInviteAt = 0;
async function loadInvite() {
  if (inviteReady || Date.now() < retryInviteAt) return;
  retryInviteAt = Date.now() + 15000;
  try {
    const response = await fetch("/api/qr", {
      method: "POST",
      credentials: "omit",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    if (!response.ok || stopped) return;
    const { image, local } = await response.json();
    if (!image || stopped) return;
    $("#inviteCode").src = image;
    if (local)
      $("#inviteHint").textContent =
        "Conecte-se ao Wi-Fi da festa e aponte a câmera do celular";
    inviteReady = true;
    $("#inviteCard").hidden = false;
  } catch {
    /* Uma falha no convite não deve interromper o player. */
  }
}
let active,
  player,
  tick,
  sdk,
  ended,
  stopped = false;
function stop() {
  silenceCrowd();
  clearInterval(tick);
  if (player) player.destroy();
  player = null;
  $("#playback").hidden = true;
  $("#playback").replaceChildren();
  $("#cue").hidden = false;
  $("#counter").hidden = true;
  $("#singer").hidden = true;
  $("#caption").textContent = "VozAlta";
}
function message(text) {
  stop();
  $("#track").textContent = text;
}
function loadPlayer() {
  if (!sdk)
    sdk = new Promise((resolve, reject) => {
      window.onYouTubeIframeAPIReady = resolve;
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.onerror = () => {
        sdk = null;
        reject(Error());
      };
      document.head.append(script);
    });
  return sdk;
}
async function play(song) {
  if (song.video === "sample")
    return message("Simulação • Aguardando o anfitrião");
  try {
    await loadPlayer();
    if (active !== song.id || stopped) return;
    $("#cue").hidden = true;
    $("#playback").hidden = false;
    $("#playback").innerHTML = '<div id="video"></div>';
    player = new YT.Player("video", {
      videoId: song.video,
      width: "100%",
      height: "100%",
      playerVars: {
        autoplay: 1,
        playsinline: 1,
        origin: location.origin,
        controls: 1,
        rel: 0,
      },
      events: {
        onStateChange: (e) => {
          if (e.data === 0 && active === song.id) {
            ended = song.id;
            message("Preparando a próxima música…");
            refresh();
          }
        },
        onError: () => {
          if (active === song.id)
            message("Vídeo indisponível. Peça ao anfitrião para pular.");
        },
      },
    });
  } catch {
    if (active === song.id)
      message("Erro ao carregar o YouTube. Recarregue o telão.");
  }
}
function countdown(song) {
  stop();
  $("#caption").textContent = "A seguir";
  const decoder = document.createElement("textarea");
  decoder.innerHTML = song.title.replaceAll("<", "&lt;");
  $("#track").textContent = decoder.value;
  $("#singer span").textContent = song.name;
  const image = $("#singer img");
  image.hidden = !song.photo;
  if (song.photo) image.src = song.photo;
  image.onerror = () => (image.hidden = true);
  $("#singer").hidden = false;
  const counter = $("#counter");
  counter.hidden = false;
  const deadline = performance.now() + 10000;
  cheer(deadline);
  function update() {
    const seconds = (deadline - performance.now()) / 1000;
    const remaining = Math.ceil(seconds);
    if (remaining > 0) {
      if (seconds < 1) crowd.volume = 0.8 * seconds;
      counter.textContent = remaining;
      return;
    }
    clearInterval(tick);
    silenceCrowd();
    counter.hidden = true;
    $("#caption").textContent = "Preparando o vídeo";
    play(song);
  }
  update();
  tick = setInterval(update, 100);
}
let busy = false,
  failures = 0;
async function refresh() {
  if (stopped || busy) return;
  busy = true;
  const finishing = ended;
  try {
    const res = await fetch("/api/" + (finishing ? "ended" : "display"), {
      method: "POST",
      credentials: "omit",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token, song: finishing }),
      signal: AbortSignal.timeout(7000),
    });
    if (res.status === 404) {
      stopped = true;
      $("#inviteCard").hidden = true;
      message("Link inválido ou grupo encerrado");
      return;
    }
    if (!res.ok) throw Error();
    const { song } = await res.json();
    loadInvite();
    failures = 0;
    if (ended !== finishing) return;
    ended = null;
    if (active === (song?.id ?? null)) return;
    active = song?.id ?? null;
    if (song) countdown(song);
    else message("Aguardando a próxima música");
  } catch {
    if (++failures >= 3 && !player) {
      active = undefined;
      message("Reconectando ao grupo…");
    }
  } finally {
    busy = false;
  }
}
if (token) {
  refresh();
  setInterval(refresh, 1000);
} else {
  const form = $("#pair"),
    pin = $("#pin"),
    error = $("#pairError");
  $("#track").textContent = "Digite o código do telão";
  form.hidden = false;
  pin.focus();
  form.onsubmit = async (event) => {
    event.preventDefault();
    const button = $("#pair button");
    if (button.disabled) return;
    button.disabled = true;
    error.textContent = "Conectando…";
    try {
      const response = await fetch("/api/pair", {
        method: "POST",
        credentials: "omit",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: pin.value }),
        signal: AbortSignal.timeout(12000),
      });
      const result = await response.json();
      if (response.ok && result.token) {
        location.replace("/tv#" + result.token);
        return;
      }
      error.textContent = result.error || "Confira o código e tente novamente.";
      pin.select();
    } catch {
      error.textContent =
        "Falha na conexão. Confira a internet e tente novamente.";
    }
    button.disabled = false;
    pin.focus();
  };
}
document.addEventListener("dblclick", () =>
  document.documentElement.requestFullscreen?.(),
);
