/* ================= FINANCEIRO E RELATÓRIOS GERENCIAIS ================= */
let pgCtx = null;

const lerValor = s => {
  const t = String(s).trim();
  const n = t.includes(",") ? parseFloat(t.replace(/\./g, "").replace(",", ".")) : parseFloat(t);
  return isNaN(n) ? NaN : Math.round(n * 100) / 100;
};
const formaTxt = c => c.forma === "Crédito parcelado" ? "Crédito parcelado em " + c.parcelas + "x de " + brl(c.valor / c.parcelas) : c.forma;

async function gravaCob(id, c) {
  if (colCob) await colCob.doc(id).set(c);
  else { cobs[id] = c; lsSave(); renderFin(); }
}

async function setPres(k, a, v) {
  const n = { ...a, presenca: v };
  if (v) n.presencaEm = Date.now();
  else delete n.presencaEm;
  try {
    if (colRef) await colRef.doc(k).set(n);
    else { marcados[k] = n; lsSave(); render(); }
  } catch (e) {}
  $("dlg2").close();
}

function renderPres(k, a) {
  const D = $("d2pres"); D.innerHTML = "";
  $("d2del").style.display = a.presenca === "sim" ? "none" : "";
  const pb = $("d2pr"), lib = iniAg(a) - 30 * 60000 <= Date.now();
  pb.disabled = !lib;
  pb.title = lib ? "" : "O prontuário só fica disponível a partir de 30 minutos antes da consulta.";

  const mk = (t, cls, fn) => { const b = document.createElement("button"); b.type = "button"; b.className = cls; b.textContent = t; b.onclick = fn; return b; };
  const linha = (txt, bold) => {
    const d = document.createElement("div");
    d.style.cssText = "margin-top:12px;padding-top:10px;border-top:1px solid var(--bd);" + (bold ? "font-weight:600" : "color:var(--mu);font-size:13px");
    d.textContent = txt;
    D.appendChild(d);
  };
  const bts = (...b) => {
    const r = document.createElement("div");
    r.className = "btns";
    r.style.cssText = "justify-content:flex-start;margin-top:8px";
    b.forEach(x => r.appendChild(x));
    D.appendChild(r);
  };

  if (a.presenca === "sim") {
    linha("✓ Paciente compareceu. A cobrança foi gerada no Financeiro.");
    bts(mk("Ver no Financeiro", "s", () => { $("dlg2").close(); $("fnFin").click(); }));
  } else if (a.presenca === "nao") {
    linha("✗ Paciente não compareceu.");
    bts(mk("Desfazer", "s", () => setPres(k, a, "")));
  } else if (iniAg(a) - 30 * 60000 <= Date.now()) {
    linha("O paciente esteve presente?", true);
    bts(
      mk("Sim, compareceu", "p", () => { $("dlg2").close(); abrirPg({ k, a }); }),
      mk("Não compareceu", "s", () => setPres(k, a, "nao"))
    );
  } else {
    const t = new Date(iniAg(a) - 30 * 60000), z = x => String(x).padStart(2, "0");
    linha("A confirmação de presença fica disponível a partir de " + z(t.getDate()) + "/" + z(t.getMonth() + 1) + "/" + t.getFullYear() + " às " + z(t.getHours()) + ":" + z(t.getMinutes()) + " (30 minutos antes da consulta).");
  }
}

function updPg() {
  const par = $("pgForma").value === "Crédito parcelado";
  $("pgParW").hidden = !par;
  const v = lerValor($("pgVal").value), n = +$("pgPar").value;
  $("pgParNote").textContent = par && !isNaN(v) ? n + "x de " + brl(v / n) : "";
}

function abrirPg(ctx) {
  pgCtx = ctx;
  const c = ctx.edit ? ctx.c : null, a = ctx.a, p = a ? pacDe(a) : {};
  const i = c ? c : { paciente: a.nome, tutor: p.tutor || a.tutor || "", cpf: p.cpf || "", tel: p.tel || a.tel || "", proc: a.proc || "Consulta", prof: profNome(a.prof), data: a.data, hora: a.hora };
  $("pgTitle").textContent = c ? "Editar cobrança" : "Gerar cobrança";
  $("pgResumo").innerHTML = "<b>" + escapar(i.paciente) + "</b><br>Tutor: " + escapar(i.tutor || "—") + "<br>CPF: " + escapar(i.cpf || "—") + " · Tel: " + escapar(i.tel || "—") + "<br>" + escapar(i.proc) + " · " + escapar(i.prof) + "<br>" + fmtData(i.data) + " às " + i.hora;
  $("pgVal").value = Number(c ? c.valor : (a.preco || 0)).toFixed(2).replace(".", ",");
  $("pgForma").value = c ? c.forma : "";
  $("pgPar").value = c && c.parcelas > 1 ? String(c.parcelas) : "2";
  $("pgPago").checked = c ? c.status === "pago" : true;
  $("pgErr").textContent = "";
  $("pgOk").textContent = c ? "Salvar" : "Gerar cobrança";
  $("pgOk").disabled = false;
  updPg();
  $("dlgPg").showModal();
}

$("pgForma").onchange = updPg;
$("pgPar").onchange = updPg;
$("pgVal").oninput = updPg;
$("pgClose").onclick = () => $("dlgPg").close();

$("pgOk").onclick = async () => {
  const E = m => { $("pgErr").textContent = m; }, v = lerValor($("pgVal").value), forma = $("pgForma").value;
  if (isNaN(v) || v < 0) return E("Informe um valor válido.");
  if (!forma) return E("Escolha a forma de pagamento.");
  const par = forma === "Crédito parcelado" ? +$("pgPar").value : 1, pago = $("pgPago").checked, ctx = pgCtx;
  $("pgOk").disabled = true;
  try {
    if (ctx.edit) {
      const c = { ...ctx.c };
      c.valor = v; c.forma = forma; c.parcelas = par;
      if (pago) { if (c.status !== "pago") c.pagoEm = Date.now(); } else delete c.pagoEm;
      c.status = pago ? "pago" : "pendente";
      await gravaCob(ctx.edit, c);
    } else {
      const { k, a } = ctx, p = pacDe(a);
      const c = { agKey: k, pacId: a.pacId || "", paciente: a.nome, tutor: p.tutor || a.tutor || "", cpf: p.cpf || "", tel: p.tel || a.tel || "", proc: a.proc || "Consulta", prof: profNome(a.prof), data: a.data, hora: a.hora, valor: v, forma, parcelas: par, status: pago ? "pago" : "pendente", criado: Date.now() };
      if (pago) c.pagoEm = Date.now();
      await gravaCob(k, c);
      const n = { ...a, presenca: "sim", presencaEm: Date.now() };
      if (colRef) await colRef.doc(k).set(n);
      else { marcados[k] = n; lsSave(); render(); }
    }
    $("dlgPg").close();
  } catch (e) { E("Não foi possível salvar. Tente novamente."); }
  $("pgOk").disabled = false;
};

async function setPago(id, pago) {
  const c = { ...cobs[id] };
  if (pago) { c.status = "pago"; c.pagoEm = Date.now(); }
  else { c.status = "pendente"; delete c.pagoEm; }
  try { await gravaCob(id, c); } catch (e) {}
}

async function delCob(id) {
  const c = cobs[id];
  try {
    if (colCob) await colCob.doc(id).delete();
    else { delete cobs[id]; lsSave(); renderFin(); }
    const a = c && marcados[c.agKey];
    if (a) {
      const n = { ...a, presenca: "" };
      delete n.presencaEm;
      if (colRef) await colRef.doc(c.agKey).set(n);
      else { marcados[c.agKey] = n; lsSave(); render(); }
    }
  } catch (e) {}
}

function renderFin() {
  const q = norm($("finBusca").value.trim()), qd = q.replace(/\D/g, ""), per = $("finPer").value, st = $("finSt").value;
  const n = new Date(), p2 = x => String(x).padStart(2, "0"), hj = n.getFullYear() + "-" + p2(n.getMonth() + 1) + "-" + p2(n.getDate());
  const base = Object.entries(cobs).map(([id, c]) => ({ id, ...c })).filter(c => (per === "todos" || (per === "hoje" ? c.data === hj : (c.data || "").startsWith(hj.slice(0, 7)))) && (!q || norm(c.paciente).includes(q) || norm(c.tutor).includes(q) || (qd.length >= 3 && String(c.cpf || "").replace(/\D/g, "").includes(qd))));
  const soma = a => a.reduce((t, c) => t + (+c.valor || 0), 0), pend = base.filter(c => c.status !== "pago"), pagas = base.filter(c => c.status === "pago");
  const card = (t, v, sub) => '<div class="card" style="margin:0"><small style="color:var(--mu)">' + t + '</small><div style="font-size:20px;font-weight:600">' + brl(v) + '</div><small style="color:var(--mu)">' + sub + "</small></div>";
  $("finRes").innerHTML = card("A receber", soma(pend), pend.length + " cobrança(s)") + card("Recebido", soma(pagas), pagas.length + " cobrança(s)") + card("Total cobrado", soma(base), base.length + " cobrança(s)");

  const arr = base.filter(c => !st || (st === "pago") === (c.status === "pago")).sort((a, b) => ((b.data || "") + (b.hora || "")).localeCompare((a.data || "") + (a.hora || "")));
  const l = $("finl");
  l.innerHTML = arr.length ? "" : '<div class="card">Nenhuma cobrança encontrada. As cobranças são geradas ao confirmar a presença do paciente na agenda.</div>';
  arr.forEach(c => {
    const pg = c.status === "pago", d = document.createElement("div");
    d.className = "card";
    const nfVinc = Object.values(nfses || {}).find(n => n && n.cobId === c.id && n.status !== "cancelada");
    const nfTag = nfVinc
      ? " <span class='tag" + (nfVinc.status === "autorizada" ? " on" : "") + "'>" + (nfVinc.numero ? "NFS-e #" + escapar(nfVinc.numero) : "NFS-e " + escapar(nfVinc.status)) + "</span>"
      : "";
    d.innerHTML = "<div style='display:flex;justify-content:space-between;gap:10px;align-items:flex-start'><div><b>" + escapar(c.paciente) + "</b>" + nfTag + "<small style='display:block;color:var(--mu)'>Tutor: " + escapar(c.tutor || "—") + (c.cpf ? " · CPF " + escapar(c.cpf) : "") + (c.tel ? " · " + escapar(c.tel) : "") + "</small><small style='display:block;color:var(--mu)'>" + escapar(c.proc) + " · " + escapar(c.prof) + " · " + fmtData(c.data) + " " + escapar(c.hora) + "</small><small style='display:block;color:var(--mu)'>" + escapar(formaTxt(c)) + (pg && c.pagoEm ? " · pago em " + new Date(c.pagoEm).toLocaleDateString("pt-BR") : "") + "</small></div><div style='text-align:right'><b>" + brl(c.valor) + "</b><br><span class='tag" + (pg ? " on" : "") + "'>" + (pg ? "Pago" : "Pendente") + "</span></div></div><div class='row' style='gap:6px;margin-top:10px;flex-wrap:wrap'><button class='" + (pg ? "s" : "p") + "' data-act='pg'>" + (pg ? "Voltar para pendente" : "Marcar como pago") + "</button><button class='s' data-act='nf'>" + (nfVinc ? "Ver NFS-e" : "Emitir NFS-e") + "</button><button class='s' data-act='ed'>Editar</button><button class='s' data-act='del'>Excluir</button></div>";
    d.querySelector("[data-act='pg']").onclick = () => setPago(c.id, !pg);
    d.querySelector("[data-act='nf']").onclick = () => {
      if (nfVinc) { ir("vFiscal"); }
      else if (typeof window.abrirEmitirNfse === "function") { window.abrirEmitirNfse({ id: c.id, ...c }); }
    };
    d.querySelector("[data-act='ed']").onclick = () => abrirPg({ edit: c.id, c: { ...cobs[c.id] } });
    const bDel = d.querySelector("[data-act='del']");
    bDel.onclick = () => confirma(bDel, "Excluir", () => delCob(c.id));
    l.appendChild(d);
  });
}

$("finBusca").oninput = renderFin;
$("finPer").onchange = renderFin;
$("finSt").onchange = renderFin;

// ================= RELATÓRIOS =================
(function () {
  const z2 = x => String(x).padStart(2, "0");
  const ymd = d => d.getFullYear() + "-" + z2(d.getMonth() + 1) + "-" + z2(d.getDate());
  const addD = (s, n) => { const d = new Date(s + "T12:00:00"); d.setDate(d.getDate() + n); return ymd(d); };
  const difD = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 864e5);
  const tsD = t => t ? ymd(new Date(t)) : "";
  const brD = s => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(s || "").trim()); return m ? m[3] + "-" + m[2] + "-" + m[1] : ""; };
  const pct = (a, b) => b ? Math.round(a / b * 100) + "%" : "—";
  const soma = a => a.reduce((t, c) => t + (+c.valor || 0), 0);
  const esc = escapar;
  const kpi = (t, n, s) => '<div class="card"><small>' + t + '</small><div class="n">' + n + "</div>" + (s ? "<small>" + s + "</small>" : "") + "</div>";
  const delta = (a, b) => {
    if (!b) return a ? '<span class="up">novo</span>' : "—";
    const v = Math.round((a - b) / b * 100);
    if (!v) return "igual ao período anterior";
    return '<span class="' + (v > 0 ? "up" : "dn") + '">' + (v > 0 ? "▲ " : "▼ ") + Math.abs(v) + "%</span> vs. anterior";
  };
  const sec = t => '<div class="rsec">' + t + "</div>";
  const sub = t => '<div class="rsub">' + t + "</div>";
  const vazio = '<div class="note">Sem dados no período.</div>';

  function barras(L, fmt) {
    if (!L.length) return vazio;
    const mx = Math.max(...L.map(x => x.v)) || 1;
    return L.map(x => '<div class="rb"><div class="rbh"><span>' + esc(x.t) + "</span><b>" + (fmt ? fmt(x.v) : x.v) + '</b></div><div class="rbt"><i style="width:' + Math.max(2, Math.round(x.v / mx * 100)) + '%"></i></div>' + (x.s ? "<small>" + x.s + "</small>" : "") + "</div>").join("");
  }
  function agrupa(arr, fk, fv) {
    const m = new Map();
    arr.forEach(x => { const k = fk(x) || "Não informado"; const o = m.get(k) || { t: k, n: 0, v: 0 }; o.n++; o.v += fv ? fv(x) : 0; m.set(k, o); });
    return [...m.values()];
  }
  function periodo() {
    const per = $("relPer").value, h = new Date(), hj = ymd(h);
    const mesDe = (y, m) => [ymd(new Date(y, m, 1)), ymd(new Date(y, m + 1, 0))];
    let ini, fim, a1, a2, rot = "período anterior";
    if (per === "hoje") { ini = fim = hj; }
    else if (per === "7") { fim = hj; ini = addD(hj, -6); }
    else if (per === "30") { fim = hj; ini = addD(hj, -29); }
    else if (per === "mes") [ini, fim] = mesDe(h.getFullYear(), h.getMonth());
    else if (per === "mesant") [ini, fim] = mesDe(h.getFullYear(), h.getMonth() - 1);
    else if (per === "ano") { ini = h.getFullYear() + "-01-01"; fim = h.getFullYear() + "-12-31"; }
    else { ini = $("relDe").value; fim = $("relAte").value; }
    if (!ini || !fim || ini > fim) return null;
    if (per === "mes" || per === "mesant") { const [y, m] = ini.split("-").map(Number);[a1, a2] = mesDe(y, m - 2); rot = "mês anterior"; }
    else if (per === "ano") { const y = +ini.slice(0, 4) - 1; a1 = y + "-01-01"; a2 = y + "-12-31"; rot = "ano anterior"; }
    else { const n = difD(ini, fim) + 1; a2 = addD(ini, -1); a1 = addD(a2, -(n - 1)); }
    return { ini, fim, a1, a2, rot, hj };
  }
  function dados(ini, fim, prof) {
    const todos = Object.entries(marcados).map(([k, a]) => ({ k, ...a }));
    const ags = todos.filter(a => a.data && a.data >= ini && a.data <= fim && (!prof || a.prof === prof));
    const cobAll = Object.entries(cobs).map(([id, c]) => ({ id, ...c, profId: (marcados[c.agKey] || {}).prof || "" }));
    const cb = cobAll.filter(c => c.data && c.data >= ini && c.data <= fim && (!prof || c.profId === prof || (!c.profId && c.prof === profNome(prof))));
    return { todos, ags, cobAll, cb };
  }
  const fimAg = a => iniAg(a).getTime() + (a.slots || 1) * 30 * 60000;
  const pk = a => a.pacId || norm(a.nome || "");

  function serie(cb, ini, fim) {
    const n = difD(ini, fim) + 1, mensal = n > 62, m = new Map(), ks = [];
    cb.forEach(c => { const k = mensal ? c.data.slice(0, 7) : c.data; m.set(k, (m.get(k) || 0) + (+c.valor || 0)); });
    if (mensal) { let [y, mo] = ini.split("-").map(Number); const [y2, m2] = fim.split("-").map(Number); while (y < y2 || (y === y2 && mo <= m2)) { ks.push(y + "-" + z2(mo)); mo++; if (mo > 12) { mo = 1; y++; } } }
    else for (let i = 0; i < n; i++) ks.push(addD(ini, i));
    const mx = Math.max(...ks.map(k => m.get(k) || 0)) || 1;
    const lab = k => mensal ? z2(k.slice(5)) + "/" + k.slice(0, 4) : fmtData(k);
    const bars = ks.map(k => { const v = m.get(k) || 0; return '<span style="height:' + (v ? Math.max(3, Math.round(v / mx * 100)) : 0) + '%" title="' + lab(k) + " — " + brl(v) + '"></span>'; }).join("");
    return '<div class="rch">' + bars + '</div><div class="rax"><span>' + lab(ks[0]) + "</span><span>" + lab(ks[ks.length - 1]) + "</span></div>";
  }

  function ocupacao(ini, fim, prof, ags, hj) {
    const f = fim < hj ? fim : hj;
    if (ini > f) return null;
    const ids = prof ? [prof] : Object.keys(profs);
    if (!ids.length) return null;
    const n = Math.min(difD(ini, f) + 1, 800);
    let cap = 0;
    for (let i = 0; i < n; i++) {
      const d = addD(ini, i), dw = new Date(d + "T12:00:00").getDay();
      ids.forEach(id => { const H = horarioDe(id); if (diaAtivoNoHorario(d, H)) cap += horasDia(d, H).length; });
    }
    const oc = ags.filter(a => a.data <= f).reduce((t, a) => t + (a.slots || 1), 0);
    return cap ? { cap, oc, p: Math.round(oc / cap * 100) } : null;
  }

  window.reforcosVac = function reforcos(hj) {
    const L = [], lim = addD(hj, 30), ini = addD(hj, -180);
    Object.entries(vacs).forEach(([pid, r]) => {
      if (pid === "_clinica" || !r) return;
      const p = pacs[pid];
      if (!p || p.obito) return;
      const chk = (arr, kp, kr, tipo) => (arr || []).forEach(e => {
        if (!e) return;
        const dr = brD(e[kr]);
        if (!dr || dr > lim || dr < ini) return;
        const nome = (e[kp] || "").trim(), nk = norm(nome), d0 = brD(e.d);
        const feito = (arr || []).some(o => o && o !== e && norm((o[kp] || "").trim()) === nk && brD(o.d) > (d0 || ""));
        if (feito) return;
        L.push({ data: dr, pac: p.nome || "", tutor: p.tutor || "", tel: p.tel || "", oq: nome || tipo, tipo });
      });
      chk(r.vac, "v", "r", "Vacina");
      chk(r.verm, "pr", "n", "Vermífugo/ectoparasita");
    });
    return L.sort((a, b) => a.data.localeCompare(b.data));
  };

  window.relRender = function relRender() {
    const out = $("relOut"), ps = $("relProf"), cur = ps.value;
    const opts = '<option value="">Todos</option>' + Object.entries(profs).sort((a, b) => (a[1].nome || "").localeCompare(b[1].nome || "", "pt-BR")).map(([id, p]) => '<option value="' + aE(id) + '">' + esc(p.nome || id) + "</option>").join("");
    if (ps.dataset.o !== opts) { ps.innerHTML = opts; ps.dataset.o = opts; ps.value = cur; if (ps.value !== cur) ps.value = ""; }
    $("relCust").hidden = $("relPer").value !== "x";
    const P = periodo();
    if (!P) { out.innerHTML = '<div class="card">Informe a data inicial e a final do período.</div>'; $("relCab").textContent = ""; return; }
    const prof = ps.value, { ini, fim, hj } = P;
    $("relCab").textContent = (sess && sess.neg ? sess.neg + " · " : "") + "Período: " + fmtData(ini) + " a " + fmtData(fim) + " · Profissional: " + (prof ? profNome(prof) : "todos");
    const D = dados(ini, fim, prof), A = dados(P.a1, P.a2, prof), agora = Date.now();
    const { ags, cb, todos } = D;
    const sim = ags.filter(a => a.presenca === "sim"), nao = ags.filter(a => a.presenca === "nao");
    const futuros = ags.filter(a => !a.presenca && iniAg(a).getTime() > agora);
    const simA = A.ags.filter(a => a.presenca === "sim");
    const pagas = cb.filter(c => c.status === "pago"), pend = cb.filter(c => c.status !== "pago");
    const fat = soma(cb), fatA = soma(A.cb);

    const prim = new Map();
    Object.entries(marcados).forEach(([k, a]) => { if (a.presenca === "sim" && a.data) { const c = pk(a); if (!prim.has(c) || a.data < prim.get(c)) prim.set(c, a.data); } });
    const unic = new Set(sim.map(pk));
    const novosAt = [...unic].filter(c => { const d = prim.get(c); return d && d >= ini && d <= fim; }).length;
    const H = [];

    const base = prof ? todos.filter(a => a.prof === prof) : todos;
    const semConf = base.filter(a => a.data && !a.presenca && fimAg(a) < agora);
    const cobPend = Object.entries(cobs).map(([id, c]) => ({ id, ...c, profId: (marcados[c.agKey] || {}).prof || "" })).filter(c => c.status !== "pago" && (!prof || c.profId === prof));
    const atras = cobPend.filter(c => c.data && c.data < addD(hj, -30));
    const semPr = base.filter(a => a.presenca === "sim" && !(pronts[a.k] && pronts[a.k].salvo));
    const pen = [];
    if (semConf.length) pen.push('<div class="rli"><span>Atendimentos passados sem confirmação de presença<small>Confirme na agenda para gerar a cobrança ou registrar a falta.</small></span><b>' + semConf.length + "</b></div>");
    if (cobPend.length) pen.push('<div class="rli"><span>Cobranças a receber (todo o período)<small>' + (atras.length ? atras.length + " em aberto há mais de 30 dias" : "Nenhuma em aberto há mais de 30 dias") + "</small></span><b>" + brl(soma(cobPend)) + "</b></div>");
    if (semPr.length) pen.push('<div class="rli"><span>Atendimentos realizados sem prontuário preenchido</span><b>' + semPr.length + "</b></div>");
    if (pen.length) H.push(sec("Pendências") + '<div class="card rwarn">' + pen.join("") + "</div>");

    H.push(sec("Resumo do período"));
    H.push('<div class="rk">' +
      kpi("Agendamentos", ags.length, futuros.length ? futuros.length + " ainda por vir" : "") +
      kpi("Atendimentos realizados", sim.length, delta(sim.length, simA.length)) +
      kpi("Faltas", nao.length, pct(nao.length, sim.length + nao.length) + " das confirmadas") +
      kpi("Comparecimento", pct(sim.length, sim.length + nao.length), "entre presença e falta") +
      kpi("Pacientes atendidos", unic.size, novosAt + " primeira vez · " + (unic.size - novosAt) + " retorno(s)") +
    "</div>");

    H.push(sec("Rendimentos"));
    H.push('<div class="rk">' +
      kpi("Faturado", brl(fat), delta(fat, fatA)) +
      kpi("Recebido", brl(soma(pagas)), pagas.length + " cobrança(s)") +
      kpi("A receber", brl(soma(pend)), pend.length + " cobrança(s)") +
      kpi("Ticket médio", brl(cb.length ? fat / cb.length : 0), cb.length + " cobrança(s)") +
    "</div>");
    if (cb.length) {
      H.push('<div class="card">' + sub("Faturamento " + (difD(ini, fim) + 1 > 62 ? "por mês" : "por dia")) + serie(cb, ini, fim) + "</div>");
      H.push('<div class="card">' + sub("Por forma de pagamento") + barras(agrupa(cb, c => c.forma, c => +c.valor || 0).sort((a, b) => b.v - a.v).map(x => ({ t: x.t, v: x.v, s: x.n + " cobrança(s)" })), brl) + "</div>");
      H.push('<div class="card">' + sub("Por procedimento") + barras(agrupa(cb, c => c.proc, c => +c.valor || 0).sort((a, b) => b.v - a.v).map(x => ({ t: x.t, v: x.v, s: x.n + " atendimento(s) · ticket " + brl(x.v / x.n) })), brl) + "</div>");
      H.push('<div class="card">' + sub("Por profissional") + barras(agrupa(cb, c => c.prof, c => +c.valor || 0).sort((a, b) => b.v - a.v).map(x => ({ t: x.t, v: x.v, s: x.n + " atendimento(s) · ticket " + brl(x.v / x.n) })), brl) + "</div>");
    } else H.push('<div class="card">' + vazio + "</div>");

    H.push(sec("Atendimentos"));
    const oc = ocupacao(ini, fim, prof, ags, hj);
    if (oc) H.push('<div class="rk">' + kpi("Ocupação da agenda", oc.p + "%", oc.oc + " de " + oc.cap + " blocos de 30 min (até hoje)") + "</div>");
    H.push('<div class="card">' + sub("Realizados por procedimento") + barras(agrupa(sim, a => a.proc).sort((a, b) => b.n - a.n).map(x => ({ t: x.t, v: x.n }))) + "</div>");
    H.push('<div class="card">' + sub("Por profissional") + barras(agrupa(ags.filter(a => a.presenca === "sim" || a.presenca === "nao"), a => profNome(a.prof)).sort((a, b) => b.n - a.n).map(x => { const f = nao.filter(a => profNome(a.prof) === x.t).length; return { t: x.t, v: x.n, s: (x.n - f) + " realizado(s) · " + f + " falta(s)" }; })) + "</div>");
    const dw = [0, 1, 2, 3, 4, 5, 6].map(i => ({ t: DIAS[i], v: ags.filter(a => new Date(a.data + "T12:00:00").getDay() === i).length }));
    H.push('<div class="card">' + sub("Agendamentos por dia da semana") + (ags.length ? barras(dw) : vazio) + "</div>");
    const hh = agrupa(ags, a => (a.hora || "").slice(0, 2) + "h").sort((a, b) => a.t.localeCompare(b.t)).map(x => ({ t: x.t, v: x.n }));
    H.push('<div class="card">' + sub("Agendamentos por horário") + barras(hh) + "</div>");

    H.push(sec("Pacientes"));
    const vivos = Object.entries(pacs).filter(([id, p]) => !p.obito), obitos = Object.values(pacs).filter(p => p.obito).length;
    const novosCad = Object.values(pacs).filter(p => tsD(p.criado) >= ini && tsD(p.criado) <= fim).length;
    H.push('<div class="rk">' + kpi("Pacientes ativos", vivos.length, obitos + " em óbito") + kpi("Novos cadastros", novosCad, "no período") + "</div>");
    H.push('<div class="card">' + sub("Atendidos por espécie") + barras(agrupa(sim, a => (pacDe(a) || {}).esp).sort((a, b) => b.n - a.n).map(x => ({ t: x.t, v: x.n }))) + "</div>");
    const top = agrupa(sim, a => pk(a)).sort((a, b) => b.n - a.n).slice(0, 5);
    const nomeDe = k => { const p = pacs[k]; if (p) return p.nome + " (" + (p.tutor || "sem tutor") + ")"; const a = sim.find(x => pk(x) === k); return a ? a.nome : k; };
    H.push('<div class="card">' + sub("Pacientes mais atendidos") + barras(top.map(x => ({ t: nomeDe(x.t), v: x.n }))) + "</div>");
    const ult = new Map();
    Object.values(marcados).forEach(a => { if (a.presenca === "sim" && a.pacId && a.data && (!ult.has(a.pacId) || a.data > ult.get(a.pacId))) ult.set(a.pacId, a.data); });
    const reat = vivos.map(([id, p]) => ({ id, p, u: ult.get(id) })).filter(x => x.u && x.u < addD(hj, -180)).sort((a, b) => a.u.localeCompare(b.u));
    H.push('<div class="card">' + sub("Sem atendimento há mais de 6 meses (" + reat.length + ")") + (reat.length ? reat.slice(0, 8).map(x => '<div class="rli"><span>' + esc(x.p.nome) + "<small>" + esc(x.p.tutor || "") + (x.p.tel ? " · " + esc(x.p.tel) : "") + "</small></span><small>último: " + fmtData(x.u) + "</small></div>").join("") + (reat.length > 8 ? '<div class="note">Mostrando os 8 mais antigos.</div>' : "") : '<div class="note">Nenhum paciente nessa situação.</div>') + "</div>");

    H.push(sec("Saúde e acompanhamento"));
    const ex = exList().filter(x => { const d = x.data || tsD(x.criado); return d >= ini && d <= fim; });
    let nv = 0, nm = 0;
    const tv = new Map();
    Object.entries(vacs).forEach(([pid, r]) => {
      if (pid === "_clinica" || !r || !pacs[pid]) return;
      (r.vac || []).forEach(e => { const d = brD(e && e.d); if (d && d >= ini && d <= fim) { nv++; const k = (e.v || "").trim() || "Não informada"; tv.set(k, (tv.get(k) || 0) + 1); } });
      (r.verm || []).forEach(e => { const d = brD(e && e.d); if (d && d >= ini && d <= fim) nm++; });
    });
    const comPr = sim.filter(a => pronts[a.k] && pronts[a.k].salvo).length;
    H.push('<div class="rk">' + kpi("Exames anexados", ex.length) + kpi("Vacinas aplicadas", nv) + kpi("Vermifugações / ectoparasitas", nm) + kpi("Prontuários preenchidos", pct(comPr, sim.length), comPr + " de " + sim.length + " atendimento(s)") + "</div>");
    if (ex.length) H.push('<div class="card">' + sub("Exames por tipo") + barras(agrupa(ex, x => x.tipo).sort((a, b) => b.n - a.n).map(x => ({ t: x.t, v: x.n }))) + "</div>");
    if (tv.size) H.push('<div class="card">' + sub("Vacinas aplicadas") + barras([...tv].sort((a, b) => b[1] - a[1]).map(([t, v]) => ({ t, v }))) + "</div>");
    const rf = window.reforcosVac(hj);
    H.push('<div class="card">' + sub("Reforços vencidos (últimos 180 dias) e a vencer (30 dias)") + (rf.length ? rf.slice(0, 10).map(r => { const n = difD(hj, r.data); const q = n < 0 ? '<span class="dn">vencido há ' + (-n) + " dia(s)</span>" : n === 0 ? '<span class="dn">vence hoje</span>' : "em " + n + " dia(s)"; return '<div class="rli"><span>' + esc(r.pac) + " — " + esc(r.oq) + "<small>" + esc(r.tutor) + (r.tel ? " · " + esc(r.tel) : "") + "</small></span><small style='text-align:right'>" + fmtData(r.data) + "<br>" + q + "</small></div>"; }).join("") + (rf.length > 10 ? '<div class="note">Mostrando os 10 mais próximos da data atual.</div>' : "") : '<div class="note">Nenhum reforço pendente.</div>') + "</div>");
    out.innerHTML = H.join("");
  };

  function csv() {
    const P = periodo();
    if (!P) return;
    const D = dados(P.ini, P.fim, $("relProf").value), porAg = new Map();
    Object.entries(cobs).forEach(([id, c]) => { if (c.agKey) porAg.set(c.agKey, c); });
    const q = v => { let s = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const L = [["Data", "Hora", "Paciente", "Tutor", "Procedimento", "Profissional", "Presença", "Valor (R$)", "Forma de pagamento", "Parcelas", "Pagamento"]];
    D.ags.sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora)).forEach(a => {
      const c = porAg.get(a.k) || {};
      L.push([fmtData(a.data), a.hora, a.nome, a.tutor || (pacDe(a) || {}).tutor || "", a.proc || "", profNome(a.prof), a.presenca === "sim" ? "Compareceu" : a.presenca === "nao" ? "Faltou" : "Sem confirmação", c.valor != null ? (+c.valor).toFixed(2).replace(".", ",") : "", c.forma || "", c.parcelas || "", c.status ? (c.status === "pago" ? "Pago" : "Pendente") : ""]);
    });
    const blob = new Blob(["\ufeff" + L.map(r => r.map(q).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const u = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = u; a.download = "relatorio_" + P.ini + "_a_" + P.fim + ".csv"; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
  }

  ["relPer", "relProf", "relDe", "relAte"].forEach(i => $(i).onchange = window.relRender);
  $("relPdf").onclick = () => window.print();
  $("relCsv").onclick = csv;
})();
