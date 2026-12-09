/* ================= ROTEAMENTO, TEMA, MENU LATERAL E CONFIGURAÇÕES ================= */
const SOL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const LUA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';

const temaAtual = () => document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme:dark)").matches ? "dark" : "light");
function iconeTema() {
  const d = temaAtual() === "dark";
  $("bTema").innerHTML = d ? SOL : LUA;
  $("bTema").title = d ? "Mudar para modo claro" : "Mudar para modo escuro";
  $("bTema").setAttribute("aria-label", $("bTema").title);
}
$("bTema").onclick = () => {
  const t = temaAtual() === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem("vc-tema", t); } catch (e) {}
  iconeTema();
};
iconeTema();

$("cTema").onchange = () => {
  const v = $("cTema").value;
  if (v === "auto") {
    delete document.documentElement.dataset.theme;
    try { localStorage.removeItem("vc-tema"); } catch (e) {}
  } else {
    document.documentElement.dataset.theme = v;
    try { localStorage.setItem("vc-tema", v); } catch (e) {}
  }
  iconeTema();
};

// KPIs em tempo real no Dashboard
window.atualizaKpisHub = function () {
  const el = $("hubKpis");
  if (!el || !sess) return;
  const hj = hoje.toISOString().slice(0, 10);
  const agsHoje = Object.values(marcados).filter(a => a.data === hj);
  const pendPres = agsHoje.filter(a => !a.presenca).length;
  const aReceber = Object.values(cobs).filter(c => c.status !== "pago").reduce((s, c) => s + (+c.valor || 0), 0);
  const ref = typeof window.reforcosVac === "function" ? window.reforcosVac(hj).length : 0;

  el.innerHTML =
    '<div class="hub-kpi"><small>Consultas hoje</small><b>' + agsHoje.length + '</b></div>' +
    '<div class="hub-kpi"><small>Aguardando presença</small><b>' + pendPres + '</b></div>' +
    '<div class="hub-kpi"><small>A receber</small><b>' + brl(aReceber) + '</b></div>' +
    '<div class="hub-kpi"><small>Reforços vacinas (30d)</small><b>' + ref + '</b></div>';
};

// Menu lateral retrátil com pin em telas largas
const NAVIT = [
  ["vHub", "Dashboard", null],
  ["vAgenda", "Agendamento de consultas", "fnAgenda"],
  ["vProc", "Procedimentos e preços", "fnProc"],
  ["vPac", "Pacientes", "fnPac"],
  ["vExam", "Exames", "fnEx"],
  ["vVac", "Cartão de vacinas", "fnVacNav"],
  ["vPrL", "Prontuários", "fnPr"],
  ["vFin", "Financeiro", "fnFin"],
  ["vFiscal", "Notas Fiscais (NFS-e)", "fnFiscal"],
  ["vRel", "Relatórios", "fnRel"],
  ["vCfg", "Configurações e preferências", "fnCfg", 1]
];

let pin = false;
try { pin = localStorage.getItem("vc-pin") === "1"; } catch (e) {}
const larga = () => matchMedia("(min-width:960px)").matches;

function setSide(a) {
  document.body.classList.toggle("side-open", a);
  $("side").setAttribute("aria-hidden", a ? "false" : "true");
  $("sideTg").textContent = a ? "›" : "‹";
  $("sideTg").title = a ? "Recolher menu" : "Abrir menu";
}
function montaNav(atual) {
  const bt = (v, t, f) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "navi" + ((v === atual || (v === "vPrL" && atual === "vPront")) ? " on" : "");
    b.textContent = t;
    b.onclick = () => {
      if (v !== atual) {
        if (f === null) ir("vHub");
        else if (f === "fnVacNav") abrirVac();
        else $(f).click();
      }
      if (!(larga() && pin)) setSide(false);
    };
    return b;
  };
  $("navTop").replaceChildren(...NAVIT.filter(x => !x[3]).map(x => bt(x[0], x[1], x[2])));
  $("navBot").replaceChildren(...NAVIT.filter(x => x[3]).map(x => bt(x[0], x[1], x[2])));
}
function atualizaSide(v) {
  const on = !["vLogin", "vReg", "vReg2", "vHub"].includes(v);
  document.body.classList.toggle("side-on", on);
  if (!on) { setSide(false); return; }
  document.documentElement.style.setProperty("--barh", $("bar").offsetHeight + "px");
  montaNav(v);
  aplicaPin();
  setSide(larga() && pin);
}
function aplicaPin() {
  document.body.classList.toggle("side-pin", pin);
  $("pinBtn").classList.toggle("on", pin);
  $("pinBtn").title = pin ? "Desafixar menu" : "Fixar menu";
}
$("sideTg").onclick = () => setSide(!document.body.classList.contains("side-open"));
$("pinBtn").onclick = () => {
  pin = !pin;
  try { localStorage.setItem("vc-pin", pin ? "1" : "0"); } catch (e) {}
  aplicaPin();
  setSide(true);
};
document.addEventListener("click", e => {
  if (document.body.classList.contains("side-open") && !(larga() && pin) && !e.target.closest("#side,#sideTg")) {
    setSide(false);
  }
});

// Tabs superiores de Pacientes / Exames / Vacinas
const TABS = [
  ["vPac", "Pacientes", () => $("fnPac").click()],
  ["vExam", "Exames", () => $("fnEx").click()],
  ["vVac", "Vacinas", () => abrirVac()]
];
function montaTabs(v) {
  document.querySelectorAll(".tabs").forEach(t =>
    t.replaceChildren(...TABS.map(([id, n, f]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = n;
      if (id === v) b.className = "on";
      b.onclick = () => { if (id !== v) f(); };
      return b;
    }))
  );
}

// Roteamento principal entre telas
function ir(v) {
  ["vLogin", "vReg", "vReg2", "vHub", "vProc", "vAgenda", "vPac", "vExam", "vVac", "vFin", "vFiscal", "vRel", "vPrL", "vPront", "vCfg"].forEach(x => $(x).hidden = x !== v);
  window.scrollTo(0, 0);
  atualizaSide(v);
  montaTabs(v);
  if (v === "vHub" && typeof window.atualizaKpisHub === "function") window.atualizaKpisHub();
  if (v === "vCfg") {
    if (typeof window.initMetaConfigUI === "function") window.initMetaConfigUI();
    if (typeof window.initWhatsappTemplates === "function") window.initWhatsappTemplates();
  }
}

// Navegação dos cards do Dashboard e botões de retorno
$("fnAgenda").onclick = () => { ir("vAgenda"); render(); };
$("fnProc").onclick = () => { ir("vProc"); renderProcs(); };
$("fnPac").onclick = () => { $("pFil").value = "vivos"; ir("vPac"); renderPac(); };
$("fnEx").onclick = () => { exPac = ""; $("exBusca").value = ""; ir("vExam"); renderEx(); };
$("fnPr").onclick = () => { ir("vPrL"); renderPrL(); };
$("fnFin").onclick = () => { ir("vFin"); renderFin(); };
if ($("fnFiscal")) $("fnFiscal").onclick = () => {
  ir("vFiscal");
  if (typeof window.renderFiscalBanner === "function") window.renderFiscalBanner();
  if (typeof window.renderNfses === "function") window.renderNfses();
};
$("fnRel").onclick = () => { ir("vRel"); if (typeof window.relRender === "function") window.relRender(); };
$("fnCfg").onclick = abrirCfg;
document.querySelectorAll("[data-back]").forEach(b => { b.textContent = "← Dashboard"; b.onclick = () => ir("vHub"); });

// Configurações: busca rápida, expandir/recolher tudo e pílulas de atalho
(function initCfgNav() {
  const secs = [...document.querySelectorAll("#vCfg details.cfg-sec")];
  const pills = [...document.querySelectorAll("#cfgPills .cfg-pill")];

  $("cfgExpAll").onclick = () => secs.forEach(s => { s.hidden = false; s.open = true; });
  $("cfgColAll").onclick = () => secs.forEach(s => { s.open = false; });

  $("cfgBusca").oninput = e => {
    const q = norm(e.target.value.trim());
    secs.forEach(s => {
      const hay = norm((s.dataset.tags || "") + " " + s.textContent);
      const ok = !q || hay.includes(q);
      s.hidden = !ok;
      if (q && ok) s.open = true;
    });
  };

  pills.forEach(p => {
    p.onclick = () => {
      pills.forEach(x => x.classList.remove("on"));
      p.classList.add("on");
      const target = $(p.dataset.target);
      if (target) {
        target.hidden = false;
        target.open = true;
        target.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    };
  });
})();

// Inicialização padrão
aplicaCfg();
renderProcs();
