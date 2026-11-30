/* ================= PACIENTES, EXAMES, PROFISSIONAIS, ESPÉCIES E PROCEDIMENTOS ================= */
let editPac = null, exPac = "", editId = null;

const procList = () => Object.entries(procs).map(([id, p]) => ({ id, ...p })).sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR"));
const profList = () => Object.entries(profs).map(([id, p]) => ({ id, ...p })).sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR"));
const formatCrmv = p => {
  if (!p || !p.crmvNum) return "";
  const uf = (p.crmvUf || "").toUpperCase();
  const tipo = p.crmvTipo && p.crmvTipo !== "NA" ? "/" + p.crmvTipo : "";
  return "CRMV" + (uf ? "-" + uf : "") + " " + p.crmvNum + tipo;
};
const nomeProf = id => {
  const p = profs[id];
  if (!p) return id;
  const cr = formatCrmv(p);
  return p.nome + (p.cargo ? " – " + p.cargo : "") + (cr ? " (" + cr + ")" : "");
};
const profNome = id => (profs[id] || {}).nome || id;
const profCrmv = id => formatCrmv(profs[id]);
const espList = () => Object.values(esps).map(e => e.nome).sort((a, b) => a.localeCompare(b, "pt-BR"));
const pacList = () => Object.entries(pacs).map(([id, p]) => ({ id, ...p })).sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR"));
const exList = () => Object.entries(exs).map(([id, x]) => ({ id, ...x })).sort((a, b) => (b.data || "").localeCompare(a.data || ""));

const cpfDig = s => (s || "").replace(/\D/g, "");
const cpfFmt = s => cpfDig(s).slice(0, 11).replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
function cpfOk(s) {
  const d = cpfDig(s);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  for (const n of [9, 10]) {
    let t = 0;
    for (let i = 0; i < n; i++) t += +d[i] * (n + 1 - i);
    if ((t * 10 % 11) % 10 !== +d[n]) return false;
  }
  return true;
}

const pacLabel = p => p.nome + " · Reg. " + (p.reg || "—") + " · Tutor: " + (p.tutor || "—") + (p.cpf ? " · CPF " + p.cpf : "");
function pacMatch(p, q) {
  q = norm(q.trim());
  if (!q) return true;
  const qd = q.replace(/\D/g, "");
  return norm(p.nome).includes(q) || norm(p.reg).includes(q) || norm(p.tutor).includes(q) || (qd.length >= 3 && cpfDig(p.cpf).includes(qd));
}
const waUrl = (tel, msg) => {
  const d = String(tel || "").replace(/\D/g, "");
  if (d.length < 8) return "";
  const full = d.length <= 11 ? "55" + d : d;
  return "https://wa.me/" + full + (msg ? "?text=" + encodeURIComponent(msg) : "");
};
const mapsUrl = end => end ? "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(end) : "";

// ---- Procedimentos ----
function renderProcs() {
  const l = $("plist"), arr = procList();
  l.innerHTML = arr.length ? "" : '<div class="card">Nenhum procedimento cadastrado. Toque em “+ Novo procedimento”.</div>';
  arr.forEach(p => {
    const c = document.createElement("div");
    c.className = "card pi";
    c.innerHTML = "<div><b>" + (corOk(p.cor) ? '<i class="dot" style="--c:' + p.cor + '"></i>' : "") + escapar(p.nome) + "</b><small>" + escapar(p.tipo || "Sem tipo") + " · " + fmtDur(p.dur) + " · " + brl(p.preco) + "</small></div><div class='row' style='gap:6px'><button class='s'>Editar</button><button class='s'>Excluir</button></div>";
    const [be, bd] = c.querySelectorAll("button");
    be.onclick = () => abrirProc(p.id);
    bd.onclick = () => confirma(bd, "Excluir", () => delProc(p.id));
    l.appendChild(c);
  });
}
function abrirProc(id) {
  editId = id || null;
  const p = id ? procs[id] : {};
  $("d3title").textContent = id ? "Editar procedimento" : "Novo procedimento";
  $("fNome").value = p.nome || "";
  $("fTipo").value = p.tipo || "";
  $("fDur").value = p.dur ? p.dur / 60 : 1;
  $("fPreco").value = p.preco != null ? p.preco : "";
  $("fCor").value = corOk(p.cor) || PALETA[procList().length % PALETA.length];
  $("d3err").textContent = "";
  $("dlg3").showModal();
}
$("bNewProc").onclick = () => abrirProc();
$("d3close").onclick = () => $("dlg3").close();
$("d3ok").onclick = async () => {
  const nome = $("fNome").value.trim(), horas = parseFloat($("fDur").value), preco = parseFloat($("fPreco").value), dur = Math.round(horas * 2) * 30;
  if (!nome) { $("d3err").textContent = "Informe o nome."; return; }
  if (!(horas >= 0.5)) { $("d3err").textContent = "Informe a duração em horas (mínimo 0,5; use meias horas: 1, 1,5, 2…)."; return; }
  if (!(preco >= 0)) { $("d3err").textContent = "Informe o preço."; return; }
  const dado = { nome, tipo: $("fTipo").value.trim(), dur, preco: Math.round(preco * 100) / 100, cor: $("fCor").value };
  const id = editId || "p" + Date.now();
  try {
    if (colProc) await colProc.doc(id).set(dado);
    else { procs[id] = dado; lsSave(); renderProcs(); }
    $("dlg3").close();
  } catch (e) { $("d3err").textContent = "Não foi possível salvar. Tente novamente."; }
};
async function delProc(id) {
  try {
    if (colProc) await colProc.doc(id).delete();
    else { delete procs[id]; lsSave(); renderProcs(); }
  } catch (e) {}
}

// ---- Pacientes ----
function renderPac() {
  const q = $("pbusca").value.trim().toLowerCase(), l = $("pacl");
  const arr = pacList().filter(p => (!!p.obito === ($("pFil").value === "obito")) && (!q || (p.nome || "").toLowerCase().includes(q) || (p.tel || "").includes(q) || (p.reg || "").toLowerCase().includes(q) || (p.esp || "").toLowerCase().includes(q) || (p.tutor || "").toLowerCase().includes(q) || (p.cpf || "").includes(q)));
  l.innerHTML = arr.length ? "" : '<div class="card">' + ($("pFil").value === "obito" ? "Nenhum óbito registrado." : "Nenhum paciente encontrado. Toque em “+ Novo paciente”.") + "</div>";
  arr.forEach(p => {
    const n = exList().filter(x => x.pacId === p.id).length;
    const wa = waUrl(p.tel, "Olá " + (p.tutor || "") + ", aqui é da clínica veterinária sobre o paciente " + p.nome + ".");
    const mp = mapsUrl(p.end);
    const c = document.createElement("div");
    c.className = "card pi";
    const meta = [p.sexo === "M" ? "Macho" : p.sexo === "F" ? "Fêmea" : "", p.cast ? (p.sexo === "F" ? "Castrada" : p.sexo === "M" ? "Castrado" : "Castrado(a)") : "", p.raca, p.pel].filter(Boolean);
    c.innerHTML =
      "<div><b>" + escapar(p.nome) + "</b>" + (p.obito ? " <span class='tag'>Óbito</span>" : "") +
      "<small>" + (p.esp ? escapar(p.esp) + " · " : "") + "Registro: " + escapar(p.reg || "—") + (p.nasc ? " · Nasc.: " + fmtData(p.nasc) : "") + "</small>" +
      "<small>Tutor: " + escapar(p.tutor || "—") + (p.cpf ? " · CPF " + escapar(p.cpf) : "") + (p.tel ? " · " + escapar(p.tel) : "") + "</small>" +
      (meta.length ? "<small>" + escapar(meta.join(" · ")) + "</small>" : "") +
      "</div>" +
      "<div class='row' style='gap:6px'>" +
      (wa ? "<a class='btn-link' href='" + wa + "' target='_blank' rel='noopener'>WhatsApp</a>" : "") +
      (mp ? "<a class='btn-link' href='" + mp + "' target='_blank' rel='noopener'>Mapa</a>" : "") +
      "<button class='s' data-act='ex'>Exames (" + n + ")</button>" +
      "<button class='s' data-act='vac'>Vacinas</button>" +
      "<button class='s' data-act='ed'>Editar</button>" +
      "<button class='s' data-act='del'>Excluir</button>" +
      "</div>";
    c.querySelector("[data-act='vac']").onclick = () => abrirVac(p.id);
    c.querySelector("[data-act='ex']").onclick = () => { exPac = p.id; $("exBusca").value = ""; ir("vExam"); renderEx(); };
    c.querySelector("[data-act='ed']").onclick = () => abrirPac(p.id);
    const bd = c.querySelector("[data-act='del']");
    bd.onclick = () => confirma(bd, "Excluir", () => delPac(p.id));
    l.appendChild(c);
  });
}

function aba(t) {
  $("tpA").hidden = t !== "A";
  $("tpT").hidden = t !== "T";
  $("tbA").className = t === "A" ? "p" : "s";
  $("tbT").className = t === "T" ? "p" : "s";
}
$("tbA").onclick = () => aba("A");
$("tbT").onclick = () => aba("T");
$("paC").oninput = e => { e.target.value = cpfFmt(e.target.value); };

function abrirPac(id) {
  editPac = id || null;
  const p = id ? pacs[id] : {};
  $("paTitle").textContent = id ? "Editar paciente" : "Novo paciente";
  $("paN").value = p.nome || "";
  espSel(p.esp);
  $("paR").value = p.reg || "";
  $("paTN").value = p.tutor || "";
  $("paC").value = p.cpf || "";
  $("paT").value = p.tel || "";
  $("paD").value = p.nasc || "";
  $("paE").value = p.email || "";
  $("paRc").value = p.raca || "";
  $("paPl").value = p.pel || "";
  $("paSx").value = p.sexo || "";
  $("paCs").checked = !!p.cast;
  $("paEnd").value = p.end || "";
  $("paOb").checked = !!p.obito;
  $("paErr").textContent = "";
  aba("A");
  $("dlgPac").showModal();
}
$("bNewPac").onclick = () => abrirPac();
$("paClose").onclick = () => $("dlgPac").close();
$("pbusca").oninput = renderPac;
$("pFil").onchange = renderPac;

$("paOk").onclick = async () => {
  const nome = $("paN").value.trim(), reg = $("paR").value.trim(), esp = $("paEsp").value, tutor = $("paTN").value.trim(), cpf = cpfFmt($("paC").value), tel = $("paT").value.trim(), E = m => { $("paErr").textContent = m; };
  if (!nome) { aba("A"); return E("Informe o nome do animal."); }
  if (!esp) { aba("A"); return E(espList().length ? "Selecione a espécie do animal." : "Cadastre as espécies em Configurações e preferências."); }
  if (!reg) { aba("A"); return E("Informe o registro do animal."); }
  if (!tutor) { aba("T"); return E("Informe o nome do tutor."); }
  if (/\d/.test(tutor)) { aba("T"); return E("O nome do tutor não pode conter números."); }
  if (!cpfOk(cpf)) { aba("T"); return E("CPF do tutor inválido."); }
  if (tel && (/[^\d\s()+\-]/.test(tel) || tel.replace(/\D/g, "").length < 8)) { aba("T"); return E("Telefone inválido: use apenas números (mínimo 8 dígitos)."); }
  const dado = {
    ...(editPac ? pacs[editPac] : { criado: Date.now() }),
    nome, esp, reg, tutor, cpf, tel,
    nasc: $("paD").value, email: $("paE").value.trim(),
    raca: $("paRc").value.trim(), pel: $("paPl").value.trim(),
    sexo: $("paSx").value, cast: $("paCs").checked,
    end: $("paEnd").value.trim(), obito: $("paOb").checked
  };
  const id = editPac || "c" + Date.now();
  try {
    if (colPac) await colPac.doc(id).set(dado);
    else { pacs[id] = dado; lsSave(); renderPac(); }
    $("dlgPac").close();
  } catch (e) { E("Não foi possível salvar. Tente novamente."); }
};

async function delPac(id) {
  for (const x of exList().filter(x => x.pacId === id)) await delEx(x.id);
  try {
    if (colPac) await colPac.doc(id).delete();
    else { delete pacs[id]; lsSave(); renderPac(); }
  } catch (e) {}
}

// ---- Exames (com suporte a nuvem e modo local via DataURL) ----
function lerArquivoDataUrl(file) {
  return new Promise((ok, er) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = er;
    r.readAsDataURL(file);
  });
}

function renderEx() {
  const f = $("exFil"), q = $("exBusca").value, ms = pacList().filter(p => pacMatch(p, q)), ids = new Set(ms.map(p => p.id));
  f.innerHTML = '<option value="">' + (q.trim() ? "Todos os resultados (" + ms.length + ")" : "Todos os pacientes") + "</option>" + ms.map(p => '<option value="' + p.id + '">' + escapar(pacLabel(p)) + "</option>").join("");
  f.value = exPac;
  if (f.value !== exPac) exPac = f.value;
  $("exInfo").textContent = exPac && pacs[exPac] ? pacLabel(pacs[exPac]) : (q.trim() && !ms.length ? "Nenhum paciente encontrado." : "");
  const l = $("exl"), arr = exList().filter(x => exPac ? x.pacId === exPac : (!q.trim() || ids.has(x.pacId)));
  l.innerHTML = arr.length ? "" : '<div class="card">Nenhum exame anexado. Toque em “+ Anexar exame”.</div>';
  arr.forEach(x => {
    const c = document.createElement("div");
    c.className = "card pi";
    const href = x.dataUrl ? x.dataUrl : "/_blob/" + encodeURIComponent(x.asset || "");
    c.innerHTML =
      "<div><b>" + escapar(x.tipo) + "</b><small>" + escapar((pacs[x.pacId] || { nome: "Paciente removido" }).nome) + (x.data ? " · " + fmtData(x.data) : "") + "</small><small>" + escapar(x.arq || "") + (x.obs ? " · " + escapar(x.obs) : "") + "</small></div>" +
      "<div class='row' style='gap:6px'><a class='btn-link' target='_blank' rel='noopener' download='" + aE(x.arq || "exame") + "' href='" + href + "'>Abrir / Baixar</a><button class='s'>Excluir</button></div>";
    const bd = c.querySelector("button");
    bd.onclick = () => confirma(bd, "Excluir", () => delEx(x.id));
    l.appendChild(c);
  });
}
$("exFil").onchange = () => { exPac = $("exFil").value; renderEx(); };
function exSelInfo() {
  const p = pacs[$("exP").value];
  $("exSel").textContent = p ? "Selecionado: " + pacLabel(p) : ($("exQ").value.trim() ? "Nenhum paciente encontrado." : "Selecione o paciente na lista.");
}
function listaExP(sel) {
  const q = $("exQ").value, ms = pacList().filter(p => pacMatch(p, q)), s = $("exP");
  s.innerHTML = ms.map(p => '<option value="' + p.id + '">' + escapar(pacLabel(p)) + "</option>").join("");
  s.value = sel && ms.some(p => p.id === sel) ? sel : (q.trim() && ms.length === 1 ? ms[0].id : "");
  exSelInfo();
}
$("exQ").oninput = () => listaExP($("exP").value);
$("exP").onchange = exSelInfo;
$("exBusca").oninput = () => { const q = $("exBusca").value, m = pacList().filter(p => pacMatch(p, q)); exPac = q.trim() && m.length === 1 ? m[0].id : ""; renderEx(); };

function abrirEx() {
  const arr = pacList();
  $("exQ").value = ""; listaExP(exPac);
  $("exT").value = ""; $("exD").value = $("date").value; $("exF").value = ""; $("exN").value = "";
  $("exErr").textContent = arr.length ? "" : "Cadastre um paciente antes de anexar exames.";
  $("dlgEx").showModal();
}
$("bNewEx").onclick = abrirEx;
$("exClose").onclick = () => $("dlgEx").close();
$("exOk").onclick = async () => {
  const E = m => { $("exErr").textContent = m; }, pac = $("exP").value, f = $("exF").files[0];
  if (!pac) return E("Pesquise e selecione o paciente.");
  if (!f) return E("Selecione o arquivo do exame.");
  if (f.size > 20 * 1048576) return E("Arquivo acima de 20 MB.");
  $("exOk").disabled = true; E("Anexando…");
  try {
    const id = "e" + Date.now();
    if (ASSETS) {
      const r = await ASSETS.upload(f);
      const dado = { pacId: pac, tipo: $("exT").value.trim() || "Exame", data: $("exD").value, obs: $("exN").value.trim(), asset: r.id, arq: f.name, mime: f.type, criado: Date.now() };
      if (colEx) await colEx.doc(id).set(dado);
      else { exs[id] = dado; lsSave(); }
    } else {
      if (f.size > 4 * 1048576) return E("No modo local (offline), anexe arquivos de até 4 MB.");
      const dataUrl = await lerArquivoDataUrl(f);
      exs[id] = { pacId: pac, tipo: $("exT").value.trim() || "Exame", data: $("exD").value, obs: $("exN").value.trim(), dataUrl, arq: f.name, mime: f.type, criado: Date.now() };
      lsSave();
    }
    exPac = pac; renderEx(); renderPac(); $("dlgEx").close();
  } catch (e) { E("Não foi possível anexar. Tente novamente."); }
  $("exOk").disabled = false;
};
async function delEx(id) {
  const x = exs[id];
  try { if (x && x.asset && ASSETS) await ASSETS.delete(x.asset); } catch (e) {}
  try {
    if (colEx) await colEx.doc(id).delete();
    else { delete exs[id]; lsSave(); renderEx(); renderPac(); }
  } catch (e) {}
}

// ---- Profissionais ----
function horarioDe(id) {
  const p = profs[id];
  if (p && !p.usaEmpresa && p.horario) return normalizarCfg(p.horario);
  return normalizarCfg(cfg);
}
function renderProfSel() {
  const s = $("prof"), cur = s.value, arr = profList();
  s.innerHTML = arr.map(p => '<option value="' + p.id + '">' + escapar(p.nome + (p.cargo ? " – " + p.cargo : "")) + "</option>").join("");
  if (arr.some(p => p.id === cur)) s.value = cur;
  if (typeof render === "function") render();
}
function resumoHor(p) {
  if (p.usaEmpresa || !p.horario) return "Horário da empresa";
  const h = normalizarCfg(p.horario);
  const ativos = [1, 2, 3, 4, 5, 6, 0].filter(i => h.semanal[i]?.ativo);
  if (!ativos.length) return "Sem dias ativos";
  const prim = h.semanal[ativos[0]].turnos.map(t => t.ini + "–" + t.fim).join(" / ");
  return ativos.map(i => DIAS[i]).join(", ") + " · " + prim;
}
function abaPf(t) {
  $("tpPfDados").hidden = t !== "dados";
  $("tpPfCrmv").hidden = t !== "crmv";
  $("tpPfHor").hidden = t !== "hor";
  $("tbPfDados").className = t === "dados" ? "p" : "s";
  $("tbPfCrmv").className = t === "crmv" ? "p" : "s";
  $("tbPfHor").className = t === "hor" ? "p" : "s";
  $("tbPfDados").setAttribute("aria-selected", t === "dados" ? "true" : "false");
  $("tbPfCrmv").setAttribute("aria-selected", t === "crmv" ? "true" : "false");
  $("tbPfHor").setAttribute("aria-selected", t === "hor" ? "true" : "false");
}
$("tbPfDados").onclick = () => abaPf("dados");
$("tbPfCrmv").onclick = () => abaPf("crmv");
$("tbPfHor").onclick = () => abaPf("hor");
if ($("pfCrmvNum")) {
  $("pfCrmvNum").oninput = e => {
    e.target.value = e.target.value.replace(/[^0-9A-Za-z-]/g, "").toUpperCase().slice(0, 12);
  };
}

function renderPfl() {
  const l = $("pfl"), arr = profList();
  l.innerHTML = arr.length ? "" : '<div class="note">Nenhum profissional cadastrado.</div>';
  arr.forEach(p => {
    const c = document.createElement("div");
    c.className = "card pi"; c.style.margin = "0 0 8px";
    const cr = formatCrmv(p);
    const badges = [
      cr ? '<span class="tag">' + escapar(cr) + "</span>" : "",
      p.rt ? '<span class="tag" style="background:rgba(44,177,153,0.16);color:#167968">RT</span>' : ""
    ].filter(Boolean).join(" ");
    const subParts = [
      escapar(p.cargo || "Sem cargo"),
      p.espVet ? escapar(p.espVet) : "",
      escapar(resumoHor(p))
    ].filter(Boolean).join(" · ");
    c.innerHTML = "<div><b>" + escapar(p.nome) + "</b> " + badges + "<small>" + subParts + "</small></div><div class='row' style='gap:6px'><button class='s'>Editar</button><button class='s'>Excluir</button></div>";
    const [be, bd] = c.querySelectorAll("button");
    be.onclick = () => abrirPf(p.id);
    bd.onclick = () => confirma(bd, "Excluir", () => delPf(p.id));
    l.appendChild(c);
  });
  if (!arr.length) {
    const b = document.createElement("button");
    b.className = "s";
    b.textContent = "Adicionar equipe padrão (Dra. Ana, Dr. Bruno, Dra. Carla)";
    b.onclick = restauraPf;
    l.appendChild(b);
  }
}
async function restauraPf() {
  const ant = {
    clinico: { nome: "Dra. Ana Paula", cargo: "Veterinário(a)", crmvUf: "SP", crmvNum: "34812", crmvTipo: "VP", espVet: "Clínica Geral", rt: true },
    pediatra: { nome: "Dr. Bruno Mendes", cargo: "Cirurgião(ã) Veterinário(a)", crmvUf: "SP", crmvNum: "41209", crmvTipo: "VP", espVet: "Cirurgia e Ortopedia", rt: false },
    derma: { nome: "Dra. Carla Nogueira", cargo: "Veterinário(a)", crmvUf: "SP", crmvNum: "38954", crmvTipo: "VP", espVet: "Dermatologia", rt: false }
  };
  for (const [id, info] of Object.entries(ant)) {
    const dado = { ...info, usaEmpresa: true };
    try {
      if (colProf) await colProf.doc(id).set(dado);
      else profs[id] = dado;
    } catch (e) {}
  }
  lsSave(); renderProfSel(); renderPfl();
}
function abrirPf(id) {
  editPf = id || null;
  const p = id ? profs[id] : {}, usa = !id || p.usaEmpresa !== false;
  if ($("pfCrmvUf") && $("pfCrmvUf").options.length <= 1 && typeof UFS !== "undefined") {
    $("pfCrmvUf").innerHTML = '<option value="">Selecione a UF</option>' + UFS.map(u => '<option value="' + u + '">' + u + "</option>").join("");
  }
  $("pfTitle").textContent = id ? "Editar profissional" : "Novo profissional";
  $("pfN").value = p.nome || "";
  $("pfC").value = p.cargo || "";
  $("pfTel").value = p.tel || "";
  $("pfEmail").value = p.email || "";
  $("pfCrmvUf").value = p.crmvUf || "";
  $("pfCrmvNum").value = p.crmvNum || "";
  $("pfCrmvTipo").value = p.crmvTipo || "VP";
  $("pfEspVet").value = p.espVet || "";
  $("pfRt").checked = !!p.rt;
  escreveEditor("pf", p.horario || cloneCfg(cfg));
  $("pfUsa").checked = usa; $("pfEd").hidden = usa; $("pfErr").textContent = "";
  abaPf("dados");
  $("dlgPf").showModal();
}
$("bNewPf").onclick = () => abrirPf();
$("pfClose").onclick = () => $("dlgPf").close();
$("pfUsa").onchange = () => { $("pfEd").hidden = $("pfUsa").checked; };
$("pfOk").onclick = async () => {
  const nome = $("pfN").value.trim(), cargo = $("pfC").value.trim(), usa = $("pfUsa").checked, E = m => { $("pfErr").textContent = m; };
  const tel = $("pfTel").value.trim(), email = $("pfEmail").value.trim();
  const crmvUf = $("pfCrmvUf").value.trim().toUpperCase();
  const crmvNum = $("pfCrmvNum").value.trim().toUpperCase();
  const crmvTipo = $("pfCrmvTipo").value || "VP";
  const espVet = $("pfEspVet").value.trim();
  const rt = $("pfRt").checked;

  if (!nome) { abaPf("dados"); return E("Informe o nome do profissional."); }
  if (!cargo) { abaPf("dados"); return E("Informe o cargo."); }
  if (tel && (/[^\d\s()+\-]/.test(tel) || tel.replace(/\D/g, "").length < 8)) {
    abaPf("dados");
    return E("Telefone inválido: informe ao menos 8 dígitos.");
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    abaPf("dados");
    return E("E-mail profissional inválido.");
  }
  if (crmvNum && !crmvUf) {
    abaPf("crmv");
    return E("Selecione a UF do CRMV correspondente ao número informado.");
  }
  if (crmvUf && crmvTipo !== "NA" && !crmvNum) {
    abaPf("crmv");
    return E("Informe o número de inscrição do CRMV ou selecione 'Não se aplica'.");
  }
  if (crmvNum && !/^[0-9]{1,8}(-[A-Z0-9]{1,3})?$/.test(crmvNum)) {
    abaPf("crmv");
    return E("Número do CRMV inválido (use apenas números, ex.: 12345).");
  }

  const dado = { nome, cargo, tel, email, crmvUf, crmvNum, crmvTipo, espVet, rt, usaEmpresa: usa };
  if (!usa) {
    const r = lerEditor("pf");
    if (r.erro) { abaPf("hor"); return E(r.erro); }
    dado.horario = r.c;
  }
  const id = editPf || "f" + Date.now();
  try {
    if (colProf) await colProf.doc(id).set(dado);
    else { profs[id] = dado; lsSave(); renderProfSel(); renderPfl(); }
    $("dlgPf").close();
  } catch (e) { E("Não foi possível salvar. Tente novamente."); }
};
async function delPf(id, forca) {
  const h = hoje.toISOString().slice(0, 10), M = $("pfMsg"), fut = Object.entries(marcados).filter(([k, a]) => a.prof === id && a.data >= h);
  M.textContent = "";
  if (fut.length && !forca) {
    M.textContent = "Este profissional tem " + fut.length + " consulta(s) futura(s) agendada(s). ";
    const b = document.createElement("button");
    b.className = "s";
    b.textContent = "Cancelar as consultas e excluir";
    b.onclick = () => delPf(id, true);
    M.appendChild(b);
    M.scrollIntoView({ block: "nearest" });
    return;
  }
  try {
    if (forca) for (const [k] of fut) { if (colRef) await colRef.doc(k).delete(); else delete marcados[k]; }
    if (colProf) await colProf.doc(id).delete();
    else { delete profs[id]; lsSave(); renderProfSel(); renderPfl(); }
    M.textContent = "Profissional excluído.";
  } catch (e) { M.textContent = "Não foi possível excluir. Tente novamente."; }
}

// ---- Espécies ----
function espSel(atual) {
  const l = espList();
  if (atual && !l.includes(atual)) l.push(atual);
  l.sort((a, b) => a.localeCompare(b, "pt-BR"));
  $("paEsp").innerHTML = '<option value="">' + (l.length ? "Selecione" : "Nenhuma espécie cadastrada") + "</option>" + l.map(n => "<option>" + escapar(n) + "</option>").join("");
  $("paEsp").value = atual || "";
}
const espId = n => norm(n).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
function renderEsp() {
  const l = $("espl"), arr = espList();
  l.innerHTML = arr.length ? "" : '<div class="note">Nenhuma espécie cadastrada.</div>';
  arr.forEach(n => {
    const c = document.createElement("span");
    c.style.cssText = "display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border:1px solid var(--bd);border-radius:999px;background:var(--bg)";
    c.append(n);
    const x = document.createElement("button");
    x.type = "button"; x.textContent = "×"; x.title = "Remover " + n; x.setAttribute("aria-label", "Remover " + n);
    x.style.cssText = "border:0;background:none;color:var(--mu);cursor:pointer;font-size:16px;line-height:1;padding:0 2px";
    x.onclick = () => delEsp(n);
    c.appendChild(x); l.appendChild(c);
  });
  if (!arr.length) {
    const b = document.createElement("button");
    b.className = "s"; b.type = "button";
    b.textContent = "Adicionar espécies padrão (Aves, Caninos, Felinos, Répteis)";
    b.onclick = () => ["Aves", "Caninos", "Felinos", "Répteis"].forEach(addEsp);
    l.appendChild(b);
  }
}
async function addEsp(nome) {
  const M = $("espMsg"); M.textContent = "";
  nome = nome.trim().replace(/\s+/g, " ");
  if (nome.length < 2) { M.textContent = "Informe o nome da espécie."; return; }
  if (/\d/.test(nome)) { M.textContent = "O nome da espécie não pode conter números."; return; }
  nome = nome[0].toUpperCase() + nome.slice(1);
  if (espList().some(e => norm(e) === norm(nome))) { M.textContent = "Esta espécie já está cadastrada."; return; }
  const id = espId(nome), dado = { nome };
  try {
    if (colEsp) await colEsp.doc(id).set(dado);
    else { esps[id] = dado; lsSave(); renderEsp(); }
    $("espN").value = "";
  } catch (e) { M.textContent = "Não foi possível salvar. Tente novamente."; }
}
async function delEsp(n) {
  const M = $("espMsg"), q = pacList().filter(p => p.esp === n).length; M.textContent = "";
  if (q) { M.textContent = "Há " + q + " paciente(s) cadastrado(s) como " + n + ". Altere a espécie deles antes de remover."; return; }
  const par = Object.entries(esps).find(([k, e]) => e.nome === n);
  if (!par) return;
  try {
    if (colEsp) await colEsp.doc(par[0]).delete();
    else { delete esps[par[0]]; lsSave(); renderEsp(); }
  } catch (e) { M.textContent = "Não foi possível remover. Tente novamente."; }
}
$("espAdd").onclick = () => addEsp($("espN").value);
$("espN").onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); addEsp($("espN").value); } };
