/* ================= PRONTUÁRIOS E CARTÃO DE VACINAÇÃO (MODO CELULAR/TABLET + FOLHA A4) ================= */
let prKey = "", prA = null, prT = null, prPend = null, prCSujo = false;
let vcSel = "", vcTmp = {}, vcT = null, vcPend = null, vcCfgSujo = false;
let prModo = window.innerWidth <= 860 ? "mob" : "a4";
let vcModo = window.innerWidth <= 860 ? "mob" : "a4";

function idadeDe(n) {
  const d = new Date(n + "T12:00:00"), h = new Date();
  let m = (h.getFullYear() - d.getFullYear()) * 12 + h.getMonth() - d.getMonth();
  if (h.getDate() < d.getDate()) m--;
  if (isNaN(m) || m < 0) return "";
  return m >= 12 ? Math.floor(m / 12) + " ano(s)" : m + " mes(es)";
}

// =========================================================================
// 1. CARTÃO DE VACINAÇÃO E CONTROLE SANITÁRIO
// =========================================================================
const vcCfg = () => vacs._clinica || (vacs._clinica = {});
function vcRec() {
  const r = vcSel ? (vacs[vcSel] || (vacs[vcSel] = {})) : vcTmp;
  r.f = r.f || {};
  r.vac = r.vac || Array.from({ length: 7 }, () => ({}));
  r.verm = r.verm || Array.from({ length: 4 }, () => ({}));
  return r;
}
function vcPadrao(p) {
  const e = p.esp || "", out = e && e !== "Caninos" && e !== "Felinos";
  return {
    nome: p.nome || "", sexo: p.sexo || "", cast: p.cast ? "1" : "", end: p.end || "",
    raca: p.raca || "", pel: p.pel || "", reg: p.reg || "", tutor: p.tutor || "", tel: p.tel || "",
    nasc: p.nasc ? fmtData(p.nasc) + (idadeDe(p.nasc) ? " (" + idadeDe(p.nasc) + ")" : "") : "",
    esp: e === "Caninos" ? "Canina" : e === "Felinos" ? "Felina" : e ? "Outra" : "",
    outra: out ? e : ""
  };
}
function vcVal(k) {
  const r = vcRec(), d = vcPadrao(pacs[vcSel] || {});
  return r.f[k] !== undefined ? r.f[k] : (d[k] || "");
}
function vcSet(k, val) {
  const a = k.split(".");
  if (a[0] === "c") { vcCfg()[a[1]] = val; vcCfgSujo = true; }
  else {
    const r = vcRec();
    if (a[0] === "f") r.f[a[1]] = val;
    else if (a[0] === "obs") r.obs = val;
    else r[a[0]][+a[1]][a[2]] = val;
  }
  vcSalva();
}
function vcSalva() {
  if (!vcSel && !vcCfgSujo) {
    $("vcSt").textContent = "Cartão em branco: o que você preencher serve só para imprimir e não é salvo.";
    return;
  }
  const id = vcSel;
  if (vcPend !== null && vcPend !== id) vcGrava();
  vcPend = id;
  clearTimeout(vcT);
  $("vcSt").textContent = "Salvando…";
  vcT = setTimeout(vcGrava, 600);
}
function vcGrava() {
  clearTimeout(vcT); vcT = null;
  const id = vcPend; vcPend = null;
  if (id === null) return;
  const jobs = [];
  if (colVac) {
    if (id && vacs[id]) jobs.push(colVac.doc(id).set(vacs[id]));
    if (vcCfgSujo && vacs._clinica) { vcCfgSujo = false; jobs.push(colVac.doc("_clinica").set(vacs._clinica)); }
  } else {
    lsSave();
  }
  Promise.all(jobs).then(() => {
    if (vcPend === null) $("vcSt").textContent = colVac ? "Alterações salvas." : "Alterações salvas automaticamente neste aparelho.";
  }).catch(() => { $("vcSt").textContent = "Não foi possível salvar. Tente novamente."; });
}
function vcOpts() {
  const q = $("vcBusca").value, ms = pacList().filter(p => pacMatch(p, q)), f = $("vcPac");
  f.innerHTML = '<option value="">' + (q.trim() ? "Todos os resultados (" + ms.length + ")" : "Cartão em branco (selecione um paciente)") + "</option>" + ms.map(p => '<option value="' + p.id + '">' + escapar(pacLabel(p)) + "</option>").join("");
  f.value = vcSel;
  if (f.value !== vcSel) vcSel = f.value;
  atualizaBarraWppVac();
}

function atualizaBarraWppVac() {
  const bar = $("vcWppBar");
  if (!bar) return;
  if (!vcSel || !pacs[vcSel]) {
    bar.hidden = true;
    return;
  }
  bar.hidden = false;
  const p = pacs[vcSel];
  const log = typeof window.wppGetLog === "function" ? window.wppGetLog("vacina", vcSel) : null;
  $("vcWppSelo").innerHTML = log && typeof window.renderSeloWhatsapp === "function" ? window.renderSeloWhatsapp(log) : "";
  const bt = $("vcWppBtn");
  bt.textContent = log ? "Reenviar WhatsApp" : "Enviar WhatsApp";
  bt.onclick = () => {
    const r = vcRec();
    const prox = (r.vac || []).find(x => x && x.v && x.r) || (r.vac || []).find(x => x && x.v) || {};
    if (typeof window.abrirModalWhatsapp === "function") {
      window.abrirModalWhatsapp({
        tipo: "vacina",
        referenciaId: vcSel,
        contexto: {
          tutor: p.tutor || "",
          telefone: p.tel || "",
          paciente: p.nome || "",
          vacina: prox.v || "Reforço vacinal",
          data: prox.r || prox.d || fmtData(hoje.toISOString().slice(0, 10)),
          clinica: (sess && sess.neg) || "VetConnect"
        },
        onEnviado: () => atualizaBarraWppVac()
      });
    }
  };
}

function setVcModo(m) {
  vcModo = m;
  $("vcModoMob").classList.toggle("on", m === "mob");
  $("vcModoA4").classList.toggle("on", m === "a4");
  $("vcMobWrap").hidden = m !== "mob";
  $("vcA4Wrap").hidden = m !== "a4";
  renderVac();
}
$("vcModoMob").onclick = () => setVcModo("mob");
$("vcModoA4").onclick = () => setVcModo("a4");

function renderVacMob() {
  const r = vcRec(), v = vcVal, cf = vcCfg(), esp = v("esp"), sexo = v("sexo"), cast = v("cast");
  const inp = (l, k, val, ph = "") => '<label class="lb">' + l + '<input data-k="' + k + '" value="' + aE(val) + '" placeholder="' + aE(ph) + '"></label>';
  const chip = (g, val, on, t) => '<button type="button" class="mob-chk-chip' + (on ? " on" : "") + '" data-ck="' + g + ":" + val + '">' + (on ? "✓ " : "") + t + "</button>";

  const vacCards = r.vac.map((row, i) => `
    <div class="mob-subcard">
      <div style="font-weight:600;font-size:13px;color:var(--ac);margin-bottom:4px">Dose / Vacina #${i + 1}</div>
      <div class="dg">
        ${inp("Data", "vac." + i + ".d", row.d || "", "dd/mm/aaaa")}
        ${inp("Vacina / Protocolo", "vac." + i + ".v", row.v || "", "Ex.: V10, Antirrábica")}
        ${inp("Lote e Validade", "vac." + i + ".l", row.l || "", "Lote / Validade")}
        ${inp("Revacinar em", "vac." + i + ".r", row.r || "", "dd/mm/aaaa")}
      </div>
      ${inp("Veterinário e CRMV", "vac." + i + ".c", row.c || "", "Nome · CRMV")}
    </div>`).join("");

  const vermCards = r.verm.map((row, i) => `
    <div class="mob-subcard">
      <div style="font-weight:600;font-size:13px;color:var(--ac);margin-bottom:4px">Vermífugo / Antiparasitário #${i + 1}</div>
      <div class="dg">
        ${inp("Data", "verm." + i + ".d", row.d || "", "dd/mm/aaaa")}
        ${inp("Peso (kg)", "verm." + i + ".p", row.p || "", "Ex.: 12,5")}
        ${inp("Produto / Princípio ativo", "verm." + i + ".pr", row.pr || "", "Produto e dose")}
        ${inp("Próxima dose", "verm." + i + ".n", row.n || "", "dd/mm/aaaa")}
      </div>
      ${inp("Veterinário / CRMV", "verm." + i + ".vt", row.vt || "")}
    </div>`).join("");

  $("vcMobWrap").innerHTML = `
    <div class="card">
      <b>Identificação da Clínica e Paciente</b>
      <div class="dg">
        ${inp("Clínica / Hospital", "c.nome", cf.nome !== undefined ? cf.nome : (sess && sess.neg || ""))}
        ${inp("Telefone / Registro", "c.tel", cf.tel !== undefined ? cf.tel : (sess && sess.info && sess.info.tel || ""))}
        ${inp("Nome do animal", "f.nome", v("nome"))}
        ${inp("Microchip / RGA", "f.reg", v("reg"))}
      </div>
      <div class="lb">Espécie</div>
      <div class="mob-chk-grid">
        ${chip("esp", "Canina", esp === "Canina", "Canina")}
        ${chip("esp", "Felina", esp === "Felina", "Felina")}
        ${chip("esp", "Outra", esp === "Outra", "Outra")}
      </div>
      ${esp === "Outra" ? inp("Qual espécie?", "f.outra", v("outra")) : ""}
      <div class="lb">Sexo e Estado Reprodutivo</div>
      <div class="mob-chk-grid">
        ${chip("sexo", "M", sexo === "M", "Macho")}
        ${chip("sexo", "F", sexo === "F", "Fêmea")}
        ${chip("cast", "1", !!cast, "Castrado(a)")}
      </div>
      <div class="dg">
        ${inp("Raça", "f.raca", v("raca"))}
        ${inp("Pelagem / Cor", "f.pel", v("pel"))}
        ${inp("Nascimento / Idade", "f.nasc", v("nasc"))}
        ${inp("Tutor(a)", "f.tutor", v("tutor"))}
        ${inp("Telefone / WhatsApp", "f.tel", v("tel"))}
        ${inp("Endereço / Cidade", "f.end", v("end"))}
      </div>
    </div>
    <div class="card">
      <b>2. Registro de Imunizações (Vacinas)</b>
      <div class="note" style="margin-top:4px">Os dados preenchidos aqui preenchem automaticamente a Folha A4 para impressão.</div>
      ${vacCards}
    </div>
    <div class="card">
      <b>3. Controle de Vermifugação e Ectoparasitas</b>
      ${vermCards}
      <label class="lb">Observações clínicas / Alergias<textarea data-k="obs" rows="3">${escapar(r.obs || "")}</textarea></label>
    </div>`;
}

function renderVac() {
  vcOpts();
  if (vcModo === "mob") renderVacMob();
  const r = vcRec(), v = vcVal, cf = vcCfg(), esp = v("esp"), sexo = v("sexo"), cast = v("cast");
  const fl = (l, k, val) => '<div class="pf"><small>' + l + '</small><input data-k="' + k + '" value="' + aE(val) + '" placeholder=" "></div>';
  const ck = (g, val, on, t) => '<span class="ck" data-ck="' + g + ":" + val + '" style="margin-right:12px;white-space:nowrap"><span class="bx' + (on ? " on" : "") + '"></span>' + t + "</span>";
  const dtI = (g, i, k) => '<input data-k="' + g + "." + i + "." + k + '" value="' + aE(r[g][i][k] || "") + '" placeholder="dd/mm/aaaa">';
  const txI = (g, i, k, h) => '<input data-k="' + g + "." + i + "." + k + '" value="' + aE(r[g][i][k] || "") + '" placeholder=" ">' + (h ? '<span class="hint">' + h + "</span>" : "");
  const rows = (g, n, fn) => Array.from({ length: n }, (_, i) => "<tr>" + fn(g, i).map(x => "<td>" + x + "</td>").join("") + "</tr>").join("");

  $("vcPaper").innerHTML = `<h2>Cartão de Vacinação e Controle Sanitário</h2>
<div class="sub2">Registro Clínico de Imunização e Profilaxia Antiparasitária</div>
<div class="pg" style="grid-template-columns:1.5fr 1fr">${fl("Clínica / Hospital", "c.nome", cf.nome !== undefined ? cf.nome : (sess && sess.neg || ""))}${fl("Telefone / Registro", "c.tel", cf.tel !== undefined ? cf.tel : (sess && sess.info && sess.info.tel || ""))}</div>
<div class="sec">1. Identificação do paciente e do tutor</div>
<div class="pg" style="grid-template-columns:1fr 1.1fr">${fl("Nome do animal", "f.nome", v("nome"))}<div class="pf"><small>Espécie</small><div style="display:flex;align-items:center;padding-top:3px">${ck("esp", "Canina", esp === "Canina", "Canina")}${ck("esp", "Felina", esp === "Felina", "Felina")}${ck("esp", "Outra", esp === "Outra", "Outra:")}<input data-k="f.outra" value="${aE(v("outra"))}" placeholder=" " style="flex:1;min-width:0"></div></div></div>
<div class="pg"><div class="pf"><small>Sexo / Estado reprodutivo</small><div style="padding-top:3px">${ck("sexo", "M", sexo === "M", "M")}${ck("sexo", "F", sexo === "F", "F")}${ck("cast", "1", !!cast, "Castrado(a)")}</div></div></div>
<div class="pg" style="grid-template-columns:1fr 1fr 1.2fr">${fl("Raça", "f.raca", v("raca"))}${fl("Pelagem / Cor", "f.pel", v("pel"))}${fl("Data de nascimento / Idade", "f.nasc", v("nasc"))}</div>
<div class="pg" style="grid-template-columns:1fr 1.3fr">${fl("Nº do microchip / RGA", "f.reg", v("reg"))}${fl("Nome completo do tutor(a)", "f.tutor", v("tutor"))}</div>
<div class="pg" style="grid-template-columns:1fr 1.3fr">${fl("Telefone / WhatsApp", "f.tel", v("tel"))}${fl("Endereço / Cidade", "f.end", v("end"))}</div>
<div class="sec">2. Registro de imunizações (vacinas)</div>
<table><colgroup><col style="width:15%"><col style="width:27%"><col style="width:24%"><col style="width:15%"><col style="width:19%"></colgroup><thead><tr><th>Data</th><th>Vacina / Protocolo</th><th>Etiqueta / Lote e validade</th><th>Revacinar em</th><th>Carimbo e CRMV</th></tr></thead><tbody>${rows("vac", 7, (g, i) => [dtI(g, i, "d"), txI(g, i, "v"), txI(g, i, "l", "Colar etiqueta do frasco"), dtI(g, i, "r"), txI(g, i, "c")])}</tbody></table>
<div class="sec">3. Controle de vermifugação e ectoparasitas</div>
<table><colgroup><col style="width:15%"><col style="width:12%"><col style="width:33%"><col style="width:15%"><col style="width:25%"></colgroup><thead><tr><th>Data</th><th>Peso (kg)</th><th>Produto / Princípio ativo e dose</th><th>Próxima dose</th><th>Veterinário / CRMV</th></tr></thead><tbody>${rows("verm", 4, (g, i) => [dtI(g, i, "d"), txI(g, i, "p"), txI(g, i, "pr"), dtI(g, i, "n"), txI(g, i, "vt")])}</tbody></table>
<div class="pf" style="border:1px solid #b8c2cc;border-radius:4px;padding:6px 8px;height:84px"><small>Observações clínicas / Alergias ou reações adversas</small><textarea data-k="obs" rows="3" placeholder=" " style="font-size:12px;height:60px">${escapar(r.obs || "")}</textarea></div>
<div style="margin-top:auto;text-align:center;font-size:10px;color:#5A6A7A">Documento de controle sanitário veterinário — Apresentar em todas as consultas e viagens. Página 1 de 1</div>`;
}

function handleVacInput(e) {
  const t = e.target, k = t.dataset && t.dataset.k;
  if (!k) return;
  if (/^(vac|verm)\.\d+\.(d|r|n)$/.test(k)) t.value = mData(t.value);
  vcSet(k, t.value);
}
function handleVacClick(e) {
  const c = e.target.closest("[data-ck]");
  if (!c) return;
  const [g, val] = c.dataset.ck.split(":"), cur = vcVal(g), nv = g === "cast" ? (cur ? "" : "1") : (cur === val ? "" : val);
  vcSet("f." + g, nv);
  renderVac();
}
$("vcPaper").addEventListener("input", handleVacInput);
$("vcPaper").addEventListener("click", handleVacClick);
$("vcMobWrap").addEventListener("input", handleVacInput);
$("vcMobWrap").addEventListener("click", handleVacClick);

function abrirVac(id) {
  vcSel = typeof id === "string" ? id : "";
  vcTmp = {};
  $("vcBusca").value = "";
  $("vcMsg").textContent = "";
  $("vcSt").textContent = "";
  ir("vVac");
  setVcModo(window.innerWidth <= 860 ? "mob" : "a4");
}
$("vcBusca").oninput = () => {
  const q = $("vcBusca").value, m = pacList().filter(p => pacMatch(p, q));
  vcSel = q.trim() && m.length === 1 ? m[0].id : "";
  renderVac();
};
$("vcPac").onchange = () => { vcSel = $("vcPac").value; renderVac(); };

$("vcPdf").onclick = async () => {
  const bt = $("vcPdf"), M = $("vcMsg"), P = $("vcPaper");
  M.textContent = ""; bt.disabled = true;
  if (vcModo !== "a4") renderVac();
  try {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    const dl = window.claude && window.claude.use ? await window.claude.use("downloads") : null;
    if (!dl) {
      try { window.print(); } catch (e) { M.textContent = "Não foi possível abrir a impressão neste ambiente."; }
      return;
    }
    M.textContent = "Gerando PDF…";
    if (!window.html2canvas) await libJs("https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js");
    if (!(window.jspdf && window.jspdf.jsPDF)) await libJs("https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js");
    const doc = new window.jspdf.jsPDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true });
    P.classList.add("pdfmode");
    try {
      const cv = await window.html2canvas(P, {
        scale: 2, backgroundColor: "#ffffff", width: 794, height: 1123, windowWidth: 794,
        scrollX: -window.scrollX, scrollY: -window.scrollY,
        onclone: d => {
          const w = d.querySelector(".vcWrap"), p = d.getElementById("vcPaper");
          if (w) { w.hidden = false; w.style.overflow = "visible"; }
          if (p) p.style.margin = "0";
        }
      });
      doc.addImage(cv.toDataURL("image/jpeg", 0.95), "JPEG", 0, 0, 210, 297, undefined, "FAST");
    } finally { P.classList.remove("pdfmode"); }
    const nome = vcVal("nome"), nm = nome ? "-" + norm(nome).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") : "";
    await dl.save({ filename: "cartao-vacinacao" + nm + ".pdf", data: doc.output("arraybuffer") });
    M.textContent = "";
  } catch (e) {
    M.textContent = e && e.code === "declined" ? "" : "Não foi possível gerar o PDF. Tente novamente.";
  } finally { bt.disabled = false; }
};

// =========================================================================
// 2. PRONTUÁRIO DE ATENDIMENTO VETERINÁRIO (4 PÁGINAS A4 + MODO CELULAR)
// =========================================================================
const prCfg = () => pronts._clinica || (pronts._clinica = {});
const pad4 = n => String(n).padStart(4, "0");
const prNext = () => Math.max(0, ...Object.entries(pronts).filter(([k, x]) => k !== "_clinica" && x && x.salvo).map(([k, x]) => +x.num || 0)) + 1;

function prRec() {
  const r = pronts[prKey] || (pronts[prKey] = {});
  r.f = r.f || {};
  r.rx = r.rx || [];
  while (r.rx.length < 7) r.rx.push({});
  if (r.num === undefined) r.num = prNext();
  return r;
}

function prDef() {
  const a = prA || {}, p = pacs[a.pacId] || pacList().find(x => x.nome === a.nome) || {}, e = p.esp || "";
  const vr = vacs[a.pacId] || {}, ult = l => [...(l || [])].reverse().find(x => x && Object.values(x).some(Boolean));
  const vl = ult(vr.vac), ml = ult(vr.verm), pl = [...(vr.verm || [])].reverse().find(x => x && x.p);
  const t = norm((a.proc || "") + " " + (a.tipo || ""));
  return {
    data: a.data ? fmtData(a.data) : "", hora: a.hora || "",
    mod: /vacin/.test(t) ? "vac" : /cirurg|internac/.test(t) ? "cir" : /retorno/.test(t) ? "ret" : /emerg/.test(t) ? "eme" : /consulta/.test(t) ? "cons" : "",
    tutor: p.tutor || a.tutor || "", cpf: p.cpf || "", cpfAss: p.cpf || "", end: p.end || "", tel: p.tel || a.tel || "", email: p.email || "",
    nome: p.nome || a.nome || "", esp: e === "Caninos" ? "can" : e === "Felinos" ? "fel" : e ? "out" : "", outra: e && e !== "Caninos" && e !== "Felinos" ? e : "",
    reg: p.reg || "", raca: p.raca || "", sexo: p.sexo === "M" || p.sexo === "F" ? p.sexo : "", repro: p.cast ? "cas" : "", pel: p.pel || "",
    nasc: p.nasc ? fmtData(p.nasc) + (idadeDe(p.nasc) ? " (" + idadeDe(p.nasc) + ")" : "") : "",
    peso: pl ? pl.p : "", ultDose: vl ? [vl.d, vl.v].filter(Boolean).join(" — ") : "", vermif: ml ? [ml.pr, ml.d].filter(Boolean).join(" — ") : "",
    vet: profNome(a.prof || ""),
    crmv: typeof profCrmv === "function" ? profCrmv(a.prof || "") : ""
  };
}

function prVal(k) {
  const r = prRec(), d = prDef();
  d.ficha = pad4(r.num);
  return r.f[k] !== undefined ? r.f[k] : (d[k] ?? "");
}
function prCur(path) {
  const a = path.split(".");
  if (a[0] === "rx") return prRec().rx[+a[1]][a[2]] || "";
  return prVal(a[1]);
}
function prPut(path, val) {
  const a = path.split("."), r = prRec();
  if (a[0] === "rx") r.rx[+a[1]][a[2]] = val;
  else if (a[0] === "c") { prCfg()[a[1]] = val; prCSujo = true; }
  else r.f[a[1]] = val;
  if (a[0] !== "c") r.salvo = true;
  prSalva();
}
function prSalva() {
  if (prPend !== null && prPend !== prKey) prGrava();
  prPend = prKey;
  clearTimeout(prT);
  $("prSt").textContent = "Salvando…";
  prT = setTimeout(prGrava, 600);
}
function prGrava() {
  clearTimeout(prT); prT = null;
  const id = prPend; prPend = null;
  if (id === null) return;
  const jobs = [];
  if (colPr) {
    if (id && pronts[id] && pronts[id].salvo) jobs.push(colPr.doc(id).set(pronts[id]));
    if (prCSujo && pronts._clinica) { prCSujo = false; jobs.push(colPr.doc("_clinica").set(pronts._clinica)); }
  } else {
    lsSave();
  }
  Promise.all(jobs).then(() => {
    if (prPend === null) $("prSt").textContent = colPr ? "Alterações salvas." : "Alterações salvas automaticamente neste aparelho.";
  }).catch(() => { $("prSt").textContent = "Não foi possível salvar. Tente novamente."; });
}

const SIS = [
  ["dig", "Digestório", [["n", "Normal"], ["hip", "Hiporexia/Anorexia"], ["vom", "Vômito"], ["dia", "Diarreia"], ["mel", "Melena/Hematoquezia"], ["dis", "Disfagia"]]],
  ["car", "Cardiorrespiratório", [["n", "Normal"], ["tos", "Tosse"], ["esp", "Espirros"], ["sec", "Secreção nasal"], ["dsp", "Dispneia"], ["int", "Intolerância ao exercício"]]],
  ["gen", "Geniturinário", [["n", "Normal"], ["pol", "Poliúria/Polidipsia"], ["dis", "Disúria"], ["hem", "Hematúria"], ["sec", "Secreção vaginal/prepucial"]]],
  ["neu", "Neurológico / Locomotor", [["n", "Normal"], ["cla", "Claudicação"], ["dor", "Dor à manipulação"], ["con", "Convulsões"], ["ata", "Ataxia"], ["apa", "Apatia"]]],
  ["teg", "Tegumentar / Otológico / Oftalmológico", [["n", "Normal"], ["pru", "Prurido"], ["alo", "Alopecia/Lesões"], ["oti", "Otite"], ["sec", "Secreção ocular"], ["ble", "Blefaroespasmo"]]]
];

function setPrModo(m) {
  prModo = m;
  $("prModoMob").classList.toggle("on", m === "mob");
  $("prModoA4").classList.toggle("on", m === "a4");
  $("prMobWrap").hidden = m !== "mob";
  $("prA4Wrap").hidden = m !== "a4";
  renderPr();
}
$("prModoMob").onclick = () => setPrModo("mob");
$("prModoA4").onclick = () => setPrModo("a4");

function renderPrMob() {
  const r = prRec(), d = prDef();
  d.ficha = pad4(r.num);
  const v = k => r.f[k] !== undefined ? r.f[k] : (d[k] ?? "");
  const vm = k => { const x = v(k); return Array.isArray(x) ? x : (x ? [x] : []); };
  const cf = prCfg(), cv = (k, def) => cf[k] !== undefined ? cf[k] : def;

  const inp = (l, path, val, ph = "") => '<label class="lb">' + l + '<input data-k="' + path + '" value="' + aE(val) + '" placeholder="' + aE(ph) + '"></label>';
  const F = (l, k, ph = "") => inp(l, "f." + k, v(k), ph);
  const TA = (l, k, rows = 3) => '<label class="lb">' + l + '<textarea data-k="f.' + k + '" rows="' + rows + '">' + escapar(v(k)) + "</textarea></label>";
  const chips = (path, opts, cur, multi) =>
    '<div class="mob-chk-grid">' + opts.map(([val, label]) => {
      const on = multi ? (Array.isArray(cur) ? cur : []).includes(val) : cur === val;
      return '<button type="button" class="mob-chk-chip' + (on ? " on" : "") + '" data-ck="' + path + "|" + val + '" data-multi="' + (multi ? 1 : 0) + '">' + (on ? "✓ " : "") + label + "</button>";
    }).join("") + "</div>";

  const sisHtml = SIS.map(([k, nm, op]) => `
    <div class="mob-subcard">
      <div style="font-weight:600;font-size:13.5px;margin-bottom:4px">${nm}</div>
      ${chips("f.sis_" + k, op, vm("sis_" + k), true)}
      ${F("Observações (" + nm + ")", "obs_" + k)}
    </div>`).join("");

  const rxHtml = Array.from({ length: 7 }, (_, i) => {
    const row = r.rx[i] || {};
    return `
    <div class="mob-subcard">
      <div style="font-weight:600;font-size:13px;color:var(--ac);margin-bottom:4px">Prescrição / Item #${i + 1}</div>
      ${inp("Fármaco / Princípio ativo", "rx." + i + ".f", row.f || "", "Ex.: Amoxicilina + Clavulanato")}
      <div class="dg">
        ${inp("Dose / Concentração", "rx." + i + ".d", row.d || "", "Ex.: 250 mg")}
        ${inp("Via", "rx." + i + ".v", row.v || "", "VO, SC, IV…")}
        ${inp("Frequência", "rx." + i + ".q", row.q || "", "BID (12/12h)")}
        ${inp("Duração / Uso", "rx." + i + ".t", row.t || "", "7 dias")}
      </div>
      ${chips("rx." + i + ".l", [["amb", "Uso Ambulatorial"], ["casa", "Uso em Casa"]], row.l || "", false)}
    </div>`;
  }).join("");

  $("prMobWrap").innerHTML = `
    <div class="card">
      <b>Identificação da Ficha e Atendimento</b>
      <div class="dg">
        ${F("Ficha Nº", "ficha")}
        ${inp("Estabelecimento", "c.nome", cv("nome", sess && sess.neg || ""))}
        ${F("Data", "data", "dd/mm/aaaa")}
        ${F("Hora", "hora", "hh:mm")}
      </div>
      <div class="lb">Modalidade</div>
      ${chips("f.mod", [["cons", "Consulta Clínica"], ["ret", "Retorno"], ["eme", "Emergência"], ["vac", "Vacinação"], ["cir", "Cirurgia/Internação"]], v("mod"), false)}
    </div>

    <div class="card">
      <b>1. Tutor e 2. Paciente</b>
      <div class="dg">
        ${F("Nome do Tutor", "tutor")}
        ${F("CPF / RG", "cpf")}
        ${F("Telefone / WhatsApp", "tel")}
        ${F("E-mail", "email")}
      </div>
      ${F("Endereço completo", "end")}
      <div class="dg">
        ${F("Nome do Animal", "nome")}
        ${F("Microchip / Registro", "reg")}
        ${F("Raça", "raca")}
        ${F("Pelagem / Cor", "pel")}
        ${F("Nascimento / Idade", "nasc")}
        ${F("Peso atual (kg)", "peso")}
      </div>
      <div class="lb">Sexo e Condição Reprodutiva</div>
      ${chips("f.sexo", [["M", "Macho"], ["F", "Fêmea"]], v("sexo"), false)}
      ${chips("f.repro", [["int", "Inteiro(a)"], ["cas", "Castrado(a)"]], v("repro"), false)}
    </div>

    <div class="card">
      <b>3. Histórico Sanitário, Manejo e Antecedentes</b>
      <div class="lb">Vacinação atualizada?</div>
      ${chips("f.vacOk", [["s", "Sim"], ["n", "Não"], ["x", "Não informado"]], v("vacOk"), false)}
      <div class="dg">
        ${F("Última dose / Protocolo", "ultDose")}
        ${F("Vermifugação / Ectoparasitas", "vermif")}
      </div>
      ${TA("Alergias conhecidas (fármacos / alimentos)", "alerg", 2)}
      ${TA("Doenças prévias, cirurgias e medicações em uso", "doencas", 3)}
    </div>

    <div class="card">
      <b>4. Anamnese e Queixa Principal</b>
      ${TA("Queixa principal (motivo do atendimento e duração)", "queixa", 3)}
      ${sisHtml}
    </div>

    <div class="card">
      <b>5. Exame Físico Geral e Parâmetros Vitais</b>
      <div class="dg">
        ${F("Temperatura retal (°C)", "temp")}
        ${F("Frequência cardíaca (bpm)", "fc")}
        ${F("Frequência respiratória (mpm)", "fr")}
        ${F("TPC (segundos)", "tpc")}
        ${F("Pressão arterial sistólica (mmHg)", "pa")}
        ${F("Desidratação (%)", "desid")}
      </div>
      <div class="lb">Estado Mental</div>
      ${chips("f.mental", [["al", "Alerta"], ["ap", "Apático"], ["es", "Estupor/Coma"]], v("mental"), false)}
      <div class="lb">Mucosas Aparentes</div>
      ${chips("f.muc", [["nc", "Normocoradas"], ["pa", "Pálidas"], ["ic", "Ictéricas"], ["ci", "Cianóticas"]], vm("muc"), true)}
      ${TA("Achados do exame físico específico", "achados", 3)}
    </div>

    <div class="card">
      <b>6. Diagnóstico e Exames Complementares</b>
      ${TA("Suspeitas diagnósticas / Diagnóstico diferencial", "susp", 2)}
      ${TA("Diagnóstico definitivo e prognóstico", "diag", 2)}
      <div class="lb">Exames solicitados / realizados</div>
      ${chips("f.exm", [["hemo", "Hemograma"], ["bio", "Bioquímico"], ["uri", "Urinálise"], ["us", "Ultrassonografia"], ["rx", "Radiografia"], ["cit", "Citologia"], ["sor", "Sorologia/PCR"], ["out", "Outros"]], vm("exm"), true)}
      ${TA("Principais resultados e laudos", "laudos", 3)}
    </div>

    <div class="card">
      <b>7. Conduta Terapêutica e Prescrição</b>
      ${rxHtml}
      ${TA("Procedimentos realizados no atendimento", "proc", 2)}
    </div>

    <div class="card">
      <b>8. Orientações, Retorno e Encerramento</b>
      ${TA("Orientações ao tutor e sinais de alerta", "orient", 3)}
      <div class="lb">Desfecho</div>
      ${chips("f.desf", [["alta", "Alta clínica"], ["int", "Internação"], ["esp", "Especialista"], ["obi", "Óbito / Eutanásia"]], v("desf"), false)}
      <div class="dg">
        ${F("Data de retorno", "retorno", "dd/mm/aaaa")}
        ${F("Médico(a) Veterinário(a)", "vet")}
        ${F("CRMV-UF Nº", "crmv")}
      </div>
    </div>`;
}

function renderPr() {
  if (prModo === "mob") renderPrMob();
  const r = prRec(), d = prDef();
  d.ficha = pad4(r.num);
  const v = k => r.f[k] !== undefined ? r.f[k] : (d[k] ?? "");
  const vm = k => { const x = v(k); return Array.isArray(x) ? x : (x ? [x] : []); };
  const cf = prCfg(), cv = (k, def) => cf[k] !== undefined ? cf[k] : def;
  const raw = (path, val, st) => '<input data-k="' + path + '" value="' + aE(val) + '" placeholder=" "' + (st ? ' style="' + st + '"' : "") + ">";
  const RI = (k, st) => raw("f." + k, v(k), st);
  const pfi = (l, path, val) => '<div class="pf"><small>' + l + "</small>" + raw(path, val) + "</div>";
  const F = (l, k) => pfi(l, "f." + k, v(k));
  const LG = (l, h) => '<div class="pf"><small>' + l + "</small>" + h + "</div>";
  const ckb = (path, val, label, on, multi) => '<span class="ck" data-ck="' + path + "|" + val + '" data-multi="' + (multi ? 1 : 0) + '"><span class="bx' + (on ? " on" : "") + '"></span>' + label + "</span>";
  const grp = (path, opts, cur, multi, vert) => '<div class="cks' + (vert ? " v" : "") + '">' + opts.map(([val, label]) => ckb(path, val, label, multi ? (Array.isArray(cur) ? cur : []).includes(val) : cur === val, multi)).join("") + "</div>";
  const G = (k, opts, multi, vert) => grp("f." + k, opts, multi ? vm(k) : v(k), multi, vert);
  const TA = (l, k, h) => '<div class="pf" style="border:1px solid #b8c2cc;border-radius:4px;padding:5px 7px;height:' + h + 'px"><small>' + l + '</small><textarea data-k="f.' + k + '" placeholder=" " style="font-size:12px;height:' + (h - 26) + 'px">' + escapar(v(k)) + "</textarea></div>";
  const S = t => '<div class="sec">' + t + "</div>";
  const BX = (t, h) => '<div style="border:1px solid #b8c2cc;border-radius:4px;padding:6px 8px;display:flex;flex-direction:column;gap:6px"><div style="font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:.04em;color:#1d7f6e">' + t + "</div>" + h + "</div>";
  const foot = n => '<div class="pfoot">Prontuário de Atendimento Veterinário — Documento Clínico · Página ' + n + " de 4</div>";
  const TI = k => raw("f." + k, v(k));
  const sisRows = SIS.map(([k, nm, op]) => '<tr><td class="pd" style="font-weight:600">' + nm + '</td><td class="pd">' + G("sis_" + k, op, true) + '<div style="display:flex;align-items:center;gap:6px;font-size:11.5px;margin-top:3px">Obs.: ' + RI("obs_" + k) + "</div></td></tr>").join("");
  const rxRows = Array.from({ length: 7 }, (_, i) => {
    const g = x => raw("rx." + i + "." + x, r.rx[i][x] || "");
    return "<tr><td>" + g("f") + "</td><td>" + g("d") + "</td><td>" + g("v") + "</td><td>" + g("q") + "</td><td>" + g("t") + '</td><td class="pd">' + grp("rx." + i + ".l", [["amb", "Ambulatorial"], ["casa", "Casa"]], r.rx[i].l || "", false, true) + "</td></tr>";
  }).join("");

  const p1 = `<div style="display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #2CB199;padding-bottom:6px"><h2 style="text-align:left;font-size:18px">PRONTUÁRIO DE ATENDIMENTO VETERINÁRIO</h2><div style="font-weight:600;white-space:nowrap;display:flex;align-items:center;gap:6px">FICHA Nº <input data-k="f.ficha" value="${aE(v("ficha"))}" placeholder=" " style="width:70px;border-bottom:1px solid #9aa7b5"></div></div>
<div class="pg" style="grid-template-columns:2fr 1.2fr 1.2fr">${pfi("Estabelecimento", "c.nome", cv("nome", sess && sess.neg || ""))}${pfi("CNPJ", "c.cnpj", cv("cnpj", ""))}${pfi("Telefone", "c.tel", cv("tel", sess && sess.info && sess.info.tel || ""))}</div>
<div class="pg" style="grid-template-columns:1fr .6fr 3fr">${F("Data", "data")}${F("Hora", "hora")}${LG("Modalidade", G("mod", [["cons", "Consulta Clínica"], ["ret", "Retorno"], ["eme", "Emergência"], ["vac", "Vacinação"], ["cir", "Cirurgia/Internação"]], false))}</div>
${S("1. Identificação do responsável (tutor)")}
<div class="pg" style="grid-template-columns:1.4fr 1fr">${F("Nome completo", "tutor")}${F("CPF / RG", "cpf")}</div>
<div class="pg" style="grid-template-columns:1.4fr 1fr">${F("Endereço completo (rua, nº, bairro, cidade/UF, CEP)", "end")}${LG("Telefone / WhatsApp e e-mail", '<div style="display:flex;gap:8px">' + RI("tel") + RI("email") + "</div>")}</div>
${S("2. Identificação do paciente")}
<div class="pg" style="grid-template-columns:1fr 1.2fr 1fr">
${F("Nome do animal", "nome")}${LG("Espécie", G("esp", [["can", "Canina"], ["fel", "Felina"], ["out", "Outra:"]], false) + RI("outra"))}${F("Nº do microchip / registro", "reg")}
${F("Raça", "raca")}${LG("Sexo", G("sexo", [["M", "Macho"], ["F", "Fêmea"]], false))}${LG("Condição reprodutiva", G("repro", [["int", "Inteiro(a)"], ["cas", "Castrado(a)"]], false))}
${F("Pelagem / cor / sinais particulares", "pel")}${F("Idade / data de nascimento", "nasc")}${LG("Peso atual (kg) / escore corporal (1–9)", '<div style="display:flex;gap:8px">' + RI("peso") + RI("escore") + "</div>")}
</div>
${S("3. Histórico sanitário e manejo")}
<div class="pg" style="grid-template-columns:1fr 1fr 1fr">
${BX("Profilaxia", LG("Vacinação atualizada", G("vacOk", [["s", "Sim"], ["n", "Não"], ["x", "Não informado"]], false)) + F("Última dose / protocolo", "ultDose") + F("Vermifugação e ectoparasiticidas — produto / data da última aplicação", "vermif"))}
${BX("Nutrição e ambiente", LG("Alimentação principal", G("alim", [["seca", "Ração seca"], ["umida", "Úmida"], ["nat", "Natural"], ["mista", "Mista"]], false)) + F("Marca / frequência / apetite", "alimMarca") + LG("Ambiente e contactantes", G("amb", [["dom", "Domiciliado"], ["rua", "Acesso à rua"], ["rur", "Rural"]], true)) + F("Outros animais na residência", "outros"))}
${BX("Antecedentes clínicos", TA("Alergias conhecidas (fármacos / alimentos)", "alerg", 120) + TA("Doenças prévias, cirurgias e medicações em uso", "doencas", 250))}
</div>${foot(1)}`;

  const p2 = `${S("4. Anamnese e queixa principal")}
${TA("Queixa principal (motivo do atendimento e duração)", "queixa", 120)}
<div style="font-size:11px;font-weight:600;color:#5A6A7A;text-transform:uppercase;letter-spacing:.04em">Anamnese dirigida por sistemas</div>
<table><colgroup><col style="width:24%"><col style="width:76%"></colgroup><thead><tr><th>Sistema</th><th>Alterações relatadas pelo tutor (início, evolução, frequência e intensidade)</th></tr></thead><tbody>${sisRows}</tbody></table>
${S("5. Exame físico geral e parâmetros vitais")}
<table><colgroup><col style="width:22%"><col style="width:18%"><col style="width:22%"><col style="width:38%"></colgroup><thead><tr><th>Parâmetro</th><th>Valor aferido</th><th>Parâmetro</th><th>Avaliação clínica</th></tr></thead><tbody>
<tr><td class="pd">Temperatura retal (°C)</td><td>${TI("temp")}</td><td class="pd">Estado mental / nível de consciência</td><td class="pd">${G("mental", [["al", "Alerta"], ["ap", "Apático"], ["es", "Estupor/Coma"]], false)}</td></tr>
<tr><td class="pd">Frequência cardíaca (bpm)</td><td>${TI("fc")}</td><td class="pd">Hidratação (turgor cutâneo)</td><td class="pd">${G("hid", [["n", "Normohidratado"], ["d", "Desidratado"]], false)}<div style="display:flex;align-items:center;gap:6px;font-size:11.5px;margin-top:3px">Desidratação (%): ${RI("desid", "width:60px")}</div></td></tr>
<tr><td class="pd">Frequência respiratória (mpm)</td><td>${TI("fr")}</td><td class="pd">Mucosas aparentes</td><td class="pd">${G("muc", [["nc", "Normocoradas"], ["pa", "Pálidas"], ["ic", "Ictéricas"], ["ci", "Cianóticas"]], true)}</td></tr>
<tr><td class="pd">TPC (segundos)</td><td>${TI("tpc")}</td><td class="pd">Linfonodos palpáveis</td><td class="pd">${G("linfo", [["n", "Normais"], ["r", "Reativos"]], false)}<div style="display:flex;align-items:center;gap:6px;font-size:11.5px;margin-top:3px">Quais: ${RI("linfoq")}</div></td></tr>
<tr><td class="pd">Pressão arterial sistólica (mmHg)</td><td>${TI("pa")}</td><td class="pd">Pulso femoral</td><td class="pd">${G("pulso", [["f", "Forte/Sincrônico"], ["fr", "Fraco"]], false)}</td></tr>
</tbody></table>
${TA("Achados do exame físico específico (palpação abdominal, ausculta cardiopulmonar, cavidade oral, pele, olhos e ouvidos)", "achados", 190)}${foot(2)}`;

  const p3 = `${S("6. Diagnóstico e exames complementares")}
<div class="pg" style="grid-template-columns:1fr 1fr">${TA("Suspeitas diagnósticas / diagnóstico diferencial", "susp", 150)}${TA("Diagnóstico definitivo e prognóstico", "diag", 150)}</div>
<div class="pg" style="grid-template-columns:1fr 1fr">${LG("Exames solicitados / realizados", G("exm", [["hemo", "Hemograma completo"], ["bio", "Bioquímico (renal / hepático)"], ["uri", "Urinálise / coproparasitológico"], ["us", "Ultrassonografia abdominal"], ["rx", "Radiografia"], ["cit", "Citologia / histopatológico"], ["sor", "Teste rápido / sorologia / PCR"], ["out", "Outros"]], true, true) + F("Radiografia — região", "radReg") + F("Outros exames", "exOutros"))}${TA("Principais resultados e laudos", "laudos", 340)}</div>
${S("7. Conduta terapêutica, procedimentos e prescrição")}
<table><colgroup><col style="width:28%"><col style="width:15%"><col style="width:9%"><col style="width:14%"><col style="width:16%"><col style="width:18%"></colgroup><thead><tr><th>Fármaco / princípio ativo</th><th>Dose / conc.</th><th>Via</th><th>Frequência</th><th>Duração / uso</th><th>Local</th></tr></thead><tbody>${rxRows}</tbody></table>${foot(3)}`;

  const p4 = `${TA("Procedimentos realizados no atendimento (fluidoterapia, curativos, coletas, imobilizações)", "proc", 200)}
${S("8. Orientações gerais, retorno e encerramento")}
<div class="pg" style="grid-template-columns:1.4fr 1fr">${TA("Orientações ao tutor e sinais de alerta", "orient", 330)}<div style="display:flex;flex-direction:column;gap:8px">${LG("Desfecho", G("desf", [["alta", "Alta clínica com prescrição"], ["int", "Encaminhamento para internação"], ["esp", "Encaminhamento para especialista"], ["obi", "Óbito / eutanásia (termo anexo)"]], false, true))}${F("Data de retorno", "retorno")}</div></div>
<div style="border:1px solid #b8c2cc;border-radius:4px;padding:8px 10px;font-size:11px;line-height:1.45;color:#3a4654"><b>Declaração de ciência:</b> Declaro que as informações prestadas neste prontuário são verídicas e que fui devidamente esclarecido(a) pelo(a) médico(a) veterinário(a) responsável sobre o estado clínico do paciente, as suspeitas diagnósticas, os exames recomendados, o plano terapêutico proposto e os eventuais riscos envolvidos.</div>
<div class="pg" style="grid-template-columns:1fr 1fr;gap:40px;margin-top:24px"><div><div style="height:46px"></div><div style="border-top:1px solid #1A2029;padding-top:4px;text-align:center;font-size:11px">Assinatura do tutor / responsável legal</div>${F("CPF", "cpfAss")}</div><div><div style="height:46px"></div><div style="border-top:1px solid #1A2029;padding-top:4px;text-align:center;font-size:11px">Médico(a) veterinário(a) responsável</div>${F("Nome", "vet")}${F("CRMV-UF nº", "crmv")}</div></div>${foot(4)}`;

  $("prPages").innerHTML = [p1, p2, p3, p4].map(h => '<div class="paper">' + h + "</div>").join("");
  $("prTit").textContent = "Prontuário — " + (prA.nome || "") + " · " + fmtData(prA.data) + " " + prA.hora;
}

function handlePrInput(e) {
  const t = e.target, k = t.dataset && t.dataset.k;
  if (!k) return;
  if (k === "f.retorno" || k === "f.data") t.value = mData(t.value);
  prPut(k, t.value);
}
function handlePrClick(e) {
  const c = e.target.closest("[data-ck]");
  if (!c) return;
  const [g, val] = c.dataset.ck.split("|"), multi = c.dataset.multi === "1", cur = prCur(g);
  let nv;
  if (multi) {
    const a = Array.isArray(cur) ? cur.slice() : [], i = a.indexOf(val);
    if (i >= 0) a.splice(i, 1); else a.push(val);
    nv = a;
  } else nv = cur === val ? "" : val;
  prPut(g, nv);
  renderPr();
}
$("prPages").addEventListener("input", handlePrInput);
$("prPages").addEventListener("click", handlePrClick);
$("prMobWrap").addEventListener("input", handlePrInput);
$("prMobWrap").addEventListener("click", handlePrClick);

function abrirPr(k) {
  const a = marcados[k];
  if (!a) return;
  if (iniAg(a) - 30 * 60000 > Date.now()) return;
  prKey = k; prA = a;
  $("prSt").textContent = ""; $("prMsg").textContent = "";
  ir("vPront");
  setPrModo(window.innerWidth <= 860 ? "mob" : "a4");
}

function renderPrL() {
  const q = norm($("prBusca").value.trim()), qd = q.replace(/\D/g, ""), per = $("prPer").value;
  const n = new Date(), z = x => String(x).padStart(2, "0"), hj = n.getFullYear() + "-" + z(n.getMonth() + 1) + "-" + z(n.getDate());
  const arr = Object.entries(marcados).map(([k, a]) => ({ k, a })).filter(({ a }) => {
    if (per === "hoje" && a.data !== hj) return false;
    if (per === "mes" && !(a.data || "").startsWith(hj.slice(0, 7))) return false;
    if (!q) return true;
    const pc = pacDe(a);
    return norm(a.nome).includes(q) || norm(a.tutor || pc.tutor || "").includes(q) || (qd.length >= 3 && String(pc.cpf || "").replace(/\D/g, "").includes(qd));
  }).sort((x, y) => (y.a.data + y.a.hora).localeCompare(x.a.data + x.a.hora));

  const l = $("prLista");
  l.innerHTML = arr.length ? "" : '<div class="card">Nenhum atendimento encontrado neste período. Os prontuários são criados a partir dos agendamentos.</div>';
  arr.forEach(({ k, a }) => {
    const feito = !!(pronts[k] && pronts[k].salvo), c = document.createElement("div");
    c.className = "card pi";
    c.innerHTML = "<div><b>" + escapar(a.nome) + "</b><small>" + fmtData(a.data) + " " + escapar(a.hora) + " · " + escapar(a.proc || "Consulta") + " · " + escapar(profNome(a.prof)) + "</small><small>Tutor: " + escapar(a.tutor || pacDe(a).tutor || "—") + "</small></div><div class='row' style='gap:8px;align-items:center'><span class='tag" + (feito ? " on" : "") + "'>" + (feito ? "Preenchido" : "Sem prontuário") + "</span><button class='p'>" + (feito ? "Abrir" : "Preencher") + "</button></div>";
    if (iniAg(a) - 30 * 60000 > Date.now()) {
      const t = new Date(iniAg(a) - 30 * 60000), z2 = x => String(x).padStart(2, "0"), bt = c.querySelector("button"), tg = c.querySelector(".tag");
      bt.disabled = true; bt.textContent = "Indisponível";
      tg.className = "tag"; tg.textContent = "Libera em " + z2(t.getDate()) + "/" + z2(t.getMonth() + 1) + " às " + z2(t.getHours()) + ":" + z2(t.getMinutes());
    }
    c.querySelector("button").onclick = () => abrirPr(k);
    l.appendChild(c);
  });
}

$("prBusca").oninput = renderPrL;
$("prPer").onchange = renderPrL;
$("prBack").onclick = () => { ir("vPrL"); renderPrL(); };
$("d2pr").onclick = () => { const k = cancelKey; $("dlg2").close(); if (k) abrirPr(k); };

$("prPdf").onclick = async () => {
  const bt = $("prPdf"), M = $("prMsg");
  M.textContent = ""; bt.disabled = true;
  if (prModo !== "a4") renderPr();
  const pages = [...document.querySelectorAll("#prPages .paper")];
  try {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    const dl = window.claude && window.claude.use ? await window.claude.use("downloads") : null;
    if (!dl) {
      try { window.print(); } catch (e) { M.textContent = "Não foi possível abrir a impressão neste ambiente."; }
      return;
    }
    M.textContent = "Gerando PDF…";
    if (!window.html2canvas) await libJs("https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js");
    if (!(window.jspdf && window.jspdf.jsPDF)) await libJs("https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js");
    const doc = new window.jspdf.jsPDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true });
    for (let i = 0; i < pages.length; i++) {
      const P = pages[i]; P.classList.add("pdfmode");
      try {
        const cv = await window.html2canvas(P, {
          scale: 2, backgroundColor: "#ffffff", width: 794, height: 1123, windowWidth: 794,
          scrollX: -window.scrollX, scrollY: -window.scrollY,
          onclone: d => {
            const w = d.querySelector("#vPront .vcWrap");
            if (w) { w.hidden = false; w.style.overflow = "visible"; }
            d.querySelectorAll("#prPages .paper").forEach(x => x.style.margin = "0");
          }
        });
        if (i) doc.addPage();
        doc.addImage(cv.toDataURL("image/jpeg", 0.95), "JPEG", 0, 0, 210, 297, undefined, "FAST");
      } finally { P.classList.remove("pdfmode"); }
    }
    const nm = norm(prVal("nome")).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    await dl.save({ filename: "prontuario" + (nm ? "-" + nm : "") + ".pdf", data: doc.output("arraybuffer") });
    M.textContent = "";
  } catch (e) {
    M.textContent = e && e.code === "declined" ? "" : "Não foi possível gerar o PDF. Tente novamente.";
  } finally { bt.disabled = false; }
};
