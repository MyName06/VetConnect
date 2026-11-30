/* ================= AGENDA DA CLÍNICA (POR PROFISSIONAL E LADO A LADO) ================= */
let sel = null, occ = {}, cancelKey = null, agModo = "single";

$("date").value = hoje.toISOString().slice(0, 10);
$("prof").onchange = render;
$("date").onchange = render;

$("agModo1").onclick = () => {
  agModo = "single";
  $("agModo1").classList.add("on");
  $("agModoAll").classList.remove("on");
  $("agProfWrap").hidden = false;
  render();
};
$("agModoAll").onclick = () => {
  agModo = "all";
  $("agModoAll").classList.add("on");
  $("agModo1").classList.remove("on");
  $("agProfWrap").hidden = true;
  render();
};

const corDe = a => corOk((procs[a.procId] || {}).cor) || corOk(a.cor);
const iniAg = a => new Date(a.data + "T" + a.hora + ":00");
const pacDe = a => pacs[a.pacId] || pacList().find(p => p.nome === a.nome) || {};

function calcOcc() {
  occ = {};
  for (const [k, a] of Object.entries(marcados)) {
    for (let i = 0; i < (a.slots || 1); i++) {
      occ[key(a.prof, a.data, toH(toMin(a.hora) + 30 * i))] = { k, a, start: i === 0 };
    }
  }
}

function criaSlotBtn(p, d, h, agora, H) {
  const o = occ[key(p, d, h)];
  const passado = new Date(d + "T" + h + ":00") < agora;
  const b = document.createElement("button");
  const cor = o ? corDe(o.a) : "";
  b.className = "slot " + (o ? "busy" + (cor ? " cor" : "") : passado ? "past free" : "free");
  if (cor) b.style.setProperty("--c", cor);
  const logWpp = o && o.start ? (typeof window.wppGetLog === "function" ? window.wppGetLog("agendamento", o.k) : null) : null;
  const wppStTag = o && o.start
    ? (o.a.status === "confirmado" ? ' <span class="status-ag-confirmado">Confirmado</span>'
      : o.a.status === "cancelado" ? ' <span class="status-ag-cancelado">Cancelado</span>' : "")
    : "";
  const wppBadgeHtml = logWpp && typeof window.renderSeloWhatsapp === "function"
    ? " " + window.renderSeloWhatsapp(logWpp)
    : "";
  const badge = o ? (o.start ? (o.a.presenca === "sim" ? "✓ " : o.a.presenca === "nao" ? "✗ " : (iniAg(o.a) - 30 * 60000 <= agora ? "⏳ " : "")) : "↳ ") : "";
  b.innerHTML = "<b>" + h + "</b><span>" + (o ? (o.start ? badge + escapar(o.a.nome) + (o.a.proc ? " · " + escapar(o.a.proc) : "") + wppStTag + wppBadgeHtml : "↳ " + escapar(o.a.nome)) : passado ? "Encerrado" : "Livre") + "</span>";
  if (o) b.onclick = () => abrirCancelar(o.k, o.a);
  else if (!passado) b.onclick = () => abrirNovo(h, p);
  return b;
}

function render() {
  calcOcc();
  const d = $("date").value, g = $("grid");
  g.innerHTML = "";
  if (!d) return;
  const listaProfs = profList();
  if (!listaProfs.length) {
    g.className = "grid";
    g.innerHTML = '<div class="note">Nenhum profissional cadastrado. Cadastre em Configurações e preferências.</div>';
    return;
  }
  const agora = new Date();
  const dw = new Date(d + "T12:00:00").getDay();

  if (agModo === "all") {
    g.className = "ag-board";
    listaProfs.forEach(pr => {
      const col = document.createElement("div");
      col.className = "ag-col";
      const H = horarioDe(pr.id);
      col.innerHTML = '<div class="ag-col-hd">' + escapar(pr.nome) + "<small>" + escapar(pr.cargo || "Profissional") + "</small></div>";
      const list = document.createElement("div");
      list.className = "ag-col-list";
      if (!diaAtivoNoHorario(d, H)) {
        list.innerHTML = '<div class="note" style="margin:0">Sem atendimento neste dia.</div>';
      } else {
        horasDia(d, H).forEach(h => list.appendChild(criaSlotBtn(pr.id, d, h, agora, H)));
      }
      col.appendChild(list);
      g.appendChild(col);
    });
  } else {
    g.className = "grid";
    const p = $("prof").value, H = horarioDe(p);
    if (!p) { g.innerHTML = '<div class="note">Selecione um profissional.</div>'; return; }
    if (!diaAtivoNoHorario(d, H)) { g.innerHTML = '<div class="note">Sem atendimento deste profissional neste dia da semana.</div>'; return; }
    horasDia(d, H).forEach(h => g.appendChild(criaSlotBtn(p, d, h, agora, H)));
  }

  $("leg").innerHTML = procList().filter(p => corOk(p.cor)).map(p => '<span><i class="dot" style="--c:' + p.cor + '"></i>' + escapar(p.nome) + "</span>").join("");
}

function atualizaFim() {
  const pr = procs[$("pproc").value], dur = pr ? pr.dur : 30;
  $("dend").textContent = "Ocupa " + fmtDur(nSlots(dur) * 30) + " · término previsto às " + toH(toMin(sel.h) + nSlots(dur) * 30);
}
function infoAg() {
  const p = pacs[$("pselp").value];
  $("pinfo").textContent = p
    ? "Tutor: " + (p.tutor || "—") + (p.tel ? " · " + p.tel : "")
    : ($("pbq").value.trim() ? "Nenhum paciente encontrado." : (pacList().length ? "Selecione o paciente na lista." : "Nenhum paciente cadastrado. Cadastre em Pacientes antes de agendar."));
}
function listaAg(selId) {
  const q = $("pbq").value, ms = pacList().filter(p => !p.obito && pacMatch(p, q)), s = $("pselp");
  s.innerHTML = ms.map(p => '<option value="' + p.id + '">' + escapar(pacLabel(p)) + "</option>").join("");
  s.value = selId && ms.some(p => p.id === selId) ? selId : (q.trim() && ms.length === 1 ? ms[0].id : "");
  infoAg();
}
$("pbq").oninput = () => listaAg($("pselp").value);
$("pselp").onchange = infoAg;

function abrirNovo(h, profOverride) {
  const profId = profOverride || $("prof").value;
  sel = { h, profId };
  $("dtitle").textContent = nomeProf(profId) + " · " + fmtData($("date").value) + " às " + h;
  $("pproc").innerHTML = '<option value="">Sem procedimento (0,5 h)</option>' + procList().map(p => `<option value="${p.id}">${escapar(p.nome)} · ${fmtDur(p.dur)} · ${brl(p.preco)}</option>`).join("");
  $("pbq").value = ""; listaAg(); $("derr").textContent = "";
  atualizaFim(); $("dlg").showModal(); $("pbq").focus();
}
$("pproc").onchange = atualizaFim;
$("dcancel").onclick = () => $("dlg").close();

$("dok").onclick = async () => {
  const pid = $("pselp").value, pc = pacs[pid];
  if (!pc) {
    $("derr").textContent = pacList().length ? "Selecione um paciente da lista." : "Cadastre o paciente em Pacientes antes de agendar.";
    return;
  }
  const nome = pc.nome, tel = pc.tel || "";
  const p = sel.profId || $("prof").value, d = $("date").value, pr = procs[$("pproc").value];
  const H = horarioDe(p), dur = pr ? pr.dur : 30, n = nSlots(dur), HD = horasDia(d, H);
  for (let i = 0; i < n; i++) {
    const th = toH(toMin(sel.h) + 30 * i), o = occ[key(p, d, th)];
    if (o) { $("derr").textContent = "Conflito: " + th + " já está ocupado por " + o.a.nome + " (consulta às " + o.a.hora + ")."; return; }
    if (!HD.includes(th)) {
      $("derr").textContent = motivoHorarioFechado(d, toMin(sel.h), n * 30, H);
      return;
    }
  }
  const k = key(p, d, sel.h);
  const dado = {
    prof: p, data: d, hora: sel.h, nome, tel, pacId: pid, tutor: pc.tutor || "",
    criado: Date.now(), proc: pr ? pr.nome : "Consulta", procId: pr ? $("pproc").value : "",
    cor: pr ? corOk(pr.cor) : "", tipo: pr ? pr.tipo || "" : "Consulta", dur, preco: pr ? pr.preco : 0, slots: n
  };
  try {
    if (colRef) {
      const ref = colRef.doc(k), s = await ref.get();
      if (s.exists) { $("derr").textContent = "Este horário acabou de ser ocupado. Escolha outro."; return; }
      await ref.set(dado);
    } else {
      marcados[k] = dado;
      lsSave();
      render();
    }
    $("dlg").close();
  } catch (e) { $("derr").textContent = "Não foi possível salvar. Tente novamente."; }
};

function abrirCancelar(k, a) {
  cancelKey = k;
  const fim = toH(toMin(a.hora) + (a.slots || 1) * 30);
  $("d2info").innerHTML =
    "<b>" + escapar(a.nome) + "</b><br>" + nomeProf(a.prof) + "<br>" +
    fmtData(a.data) + " das " + a.hora + " às " + fim + "<br>" +
    escapar(a.proc || "Consulta") + (a.tipo ? " (" + escapar(a.tipo) + ")" : "") + " · " + brl(a.preco) +
    (a.tel ? "<br>Tel: " + escapar(a.tel) : "");

  const pc = pacDe(a);
  const logWpp = typeof window.wppGetLog === "function" ? window.wppGetLog("agendamento", k) : null;
  const seloBox = $("d2wppSelo");
  if (seloBox) {
    seloBox.innerHTML =
      (a.status === "confirmado" ? '<span class="status-ag-confirmado">Confirmado pelo tutor</span> ' :
       a.status === "cancelado" ? '<span class="status-ag-cancelado">Cancelado pelo tutor</span> ' : "") +
      (logWpp && typeof window.renderSeloWhatsapp === "function" ? window.renderSeloWhatsapp(logWpp) : "");
  }
  const bWa = $("d2wa");
  if (bWa) {
    bWa.hidden = false;
    bWa.textContent = logWpp ? "Reenviar WhatsApp" : "Enviar WhatsApp";
    bWa.onclick = () => {
      if (typeof window.abrirModalWhatsapp === "function") {
        window.abrirModalWhatsapp({
          tipo: "agendamento",
          referenciaId: k,
          contexto: {
            tutor: a.tutor || pc.tutor || "",
            telefone: a.tel || pc.tel || "",
            paciente: a.nome || "",
            data: fmtData(a.data),
            hora: a.hora || "",
            profissional: profNome(a.prof),
            clinica: (sess && sess.neg) || "VetConnect"
          },
          onEnviado: () => abrirCancelar(k, a)
        });
      }
    };
  }

  $("d2vac").onclick = () => { $("dlg2").close(); abrirVac(a.pacId || ""); };
  renderPres(k, a);
  $("dlg2").showModal();
}
$("d2close").onclick = () => $("dlg2").close();
$("d2del").onclick = async () => {
  try {
    if (colRef) await colRef.doc(cancelKey).delete();
    else { delete marcados[cancelKey]; lsSave(); render(); }
  } catch (e) {}
  $("dlg2").close();
};
