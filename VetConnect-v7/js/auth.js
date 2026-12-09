/* ================= AUTENTICAÇÃO, ENDEREÇO (VIACEP) E HORÁRIOS ================= */
const enc = new TextEncoder();
const bytesHex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
async function hashSenha(sn, salt) {
  const k = await crypto.subtle.importKey("raw", enc.encode(sn), "PBKDF2", false, ["deriveBits"]);
  return bytesHex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: 100000 }, k, 256));
}
const novoSalt = () => bytesHex(crypto.getRandomValues(new Uint8Array(16)));

function getLocalUsers() {
  try { return JSON.parse(localStorage.getItem("vc_users_v2") || "{}"); } catch (e) { return {}; }
}
function saveLocalUser(u, data) {
  usersLocal[u] = data;
  try {
    const all = getLocalUsers();
    all[u] = data;
    localStorage.setItem("vc_users_v2", JSON.stringify(all));
  } catch (e) {}
}
async function getUser(u) {
  await dbPronto;
  if (DB) {
    const x = await DB.doc("usuarios/" + u).get();
    return x.exists ? x.data() : null;
  }
  const all = getLocalUsers();
  return usersLocal[u] || all[u] || null;
}

const UFS = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"];
const MSG0 = "Informe o CEP para preencher o endereço automaticamente.";

function montaLoc(px) {
  $(px + "LocW").innerHTML =
    '<label class="lb">CEP<div class="row" style="gap:8px;flex-wrap:nowrap"><input id="' + px + 'cep" inputmode="numeric" maxlength="9" placeholder="00000-000" autocomplete="postal-code" style="flex:1;min-width:0"><button type="button" class="s" id="' + px + 'busca" style="margin-top:6px;white-space:nowrap">Buscar CEP</button></div></label>' +
    '<div class="note"><span id="' + px + 'lmsg">' + MSG0 + '</span> <button type="button" class="s" id="' + px + 'man" style="padding:3px 8px;font-size:12px">Digitar manualmente</button></div>' +
    '<div id="' + px + 'lcampos" hidden><div class="dg">' +
    '<label class="lb">Estado<select id="' + px + 'uf"><option value="">UF</option>' + UFS.map(u => "<option>" + u + "</option>").join("") + "</select></label>" +
    '<label class="lb">Cidade<input id="' + px + 'cid" autocomplete="address-level2"></label>' +
    '<label class="lb">Bairro<input id="' + px + 'bai" autocomplete="off"></label>' +
    '<label class="lb">Rua<input id="' + px + 'rua" autocomplete="address-line1"></label>' +
    '<label class="lb">Número<input id="' + px + 'num" autocomplete="off" placeholder="Ex.: 120 ou S/N"></label>' +
    "</div></div>";
  $(px + "cep").oninput = e => {
    const d = e.target.value.replace(/\D/g, "").slice(0, 8);
    e.target.value = d.length > 5 ? d.slice(0, 5) + "-" + d.slice(5) : d;
  };
  $(px + "cep").onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); $(px + "busca").click(); } };
  $(px + "man").onclick = () => { $(px + "lcampos").hidden = false; $(px + "uf").focus(); };
  $(px + "busca").onclick = () => buscaCep(px);
}

async function buscaCep(px) {
  const d = $(px + "cep").value.replace(/\D/g, ""), m = $(px + "lmsg"), campos = $(px + "lcampos");
  const manual = t => { m.textContent = t; campos.hidden = false; $(px + "uf").focus(); };
  const ORD = " Digite o endereço manualmente, na ordem: estado, cidade, bairro, rua e número.";
  if (d.length !== 8) return manual("CEP inválido." + ORD);
  m.textContent = "Buscando CEP…";
  try {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 6000);
    const r = await fetch("https://viacep.com.br/ws/" + d + "/json/", { signal: ctl.signal });
    clearTimeout(t);
    const j = await r.json();
    if (!r.ok || j.erro) throw 0;
    $(px + "uf").value = j.uf || "";
    $(px + "cid").value = j.localidade || "";
    $(px + "bai").value = j.bairro || "";
    $(px + "rua").value = j.logradouro || "";
    $(px + "num").value = "";
    campos.hidden = false;
    m.textContent = "Endereço encontrado. Confira e informe o número.";
    $(px + "num").focus();
  } catch (e) { manual("CEP não encontrado." + ORD); }
}

function lerLoc(px) {
  const v = id => $(px + id).value.trim();
  const cep = v("cep"), uf = v("uf"), cid = v("cid"), bai = v("bai"), rua = v("rua"), num = v("num");
  if (!uf || !cid || !bai || !rua || !num) {
    $(px + "lcampos").hidden = false;
    return { erro: "Informe o endereço: busque pelo CEP ou digite estado, cidade, bairro, rua e número." };
  }
  if (cep && cep.replace(/\D/g, "").length !== 8) return { erro: "CEP inválido." };
  return { end: { cep, uf, cidade: cid, bairro: bai, rua, num }, local: rua + ", " + num + " - " + bai + ", " + cid + "/" + uf + (cep ? " - CEP " + cep : "") };
}

function escreveLoc(px, i) {
  const e = (i && i.end) || {}, leg = !!(i && i.local && !i.end);
  $(px + "cep").value = e.cep || "";
  $(px + "uf").value = e.uf || "";
  $(px + "cid").value = e.cidade || "";
  $(px + "bai").value = e.bairro || "";
  $(px + "rua").value = e.rua || "";
  $(px + "num").value = e.num || "";
  $(px + "lcampos").hidden = !(i && i.end) && !leg;
  $(px + "lmsg").textContent = leg ? "Endereço atual: " + i.local + ". Atualize abaixo, na ordem: estado, cidade, bairro, rua e número." : MSG0;
}

const editorState = {};

function turnosDoDia(d, c) {
  const H = normalizarCfg(c || cfg);
  if (d && Array.isArray(H.excecoes)) {
    const exc = H.excecoes.find(x => x.data === d);
    if (exc) return exc.ativo ? (exc.turnos || []) : [];
  }
  const dw = new Date((d || hoje.toISOString().slice(0, 10)) + "T12:00:00").getDay();
  const reg = H.semanal && H.semanal[dw];
  return reg && reg.ativo ? (reg.turnos || []) : [];
}

function diaAtivoNoHorario(d, c) {
  return turnosDoDia(d, c).length > 0;
}

function horasDia(d, s) {
  const turnos = turnosDoDia(d, s);
  const h = [];
  for (const t of turnos) {
    const a = toMin(t.ini), b = toMin(t.fim);
    for (let m = a; m + 30 <= b; m += 30) {
      const hh = toH(m);
      if (!h.includes(hh)) h.push(hh);
    }
  }
  return h;
}

function motivoHorarioFechado(d, thMin, durMin, s) {
  const turnos = turnosDoDia(d, s);
  if (!turnos.length) return "Sem atendimento neste dia.";
  const fimProc = thMin + durMin;
  for (const t of turnos) {
    const a = toMin(t.ini), b = toMin(t.fim);
    if (thMin >= a && fimProc <= b) return "";
  }
  const desc = turnos.map(t => t.ini + " às " + t.fim).join(" e ");
  return "O procedimento ultrapassa os turnos de atendimento (" + desc + "). Escolha outro horário.";
}

function montaEditor(px) {
  editorState[px] = cloneCfg(CFG0);
  $(px + "Ed").innerHTML =
    '<div class="hor-presets">' +
      '<span class="hor-preset-lbl">Preenchimento rápido:</span>' +
      '<button type="button" class="hor-pill" data-preset="seg-sex">Seg–Sex (08h–18h)</button>' +
      '<button type="button" class="hor-pill" data-preset="seg-sab">Seg–Sáb (Sáb até 12h)</button>' +
      '<button type="button" class="hor-pill" data-preset="com-almoco">Com almoço (12h–14h)</button>' +
      '<button type="button" class="hor-pill" data-preset="plantao">Todos os dias (08h–20h)</button>' +
    '</div>' +
    '<div class="hor-grid" id="' + px + 'Grid"></div>' +
    '<div class="hor-exc-box" id="' + px + 'ExcWrap">' +
      '<div class="hor-exc-hd">' +
        '<div><b style="font-size:13.5px">Exceções e Feriados</b><small style="display:block;color:var(--mu);font-size:12px">Datas específicas fechadas ou com horário especial</small></div>' +
        '<button type="button" class="hor-btn-mini" id="' + px + 'AddExcBtn">+ Adicionar data</button>' +
      '</div>' +
      '<div id="' + px + 'ExcForm" class="hor-exc-form" hidden>' +
        '<label class="lb">Data<input type="date" id="' + px + 'ExcData"></label>' +
        '<label class="lb">Motivo (opcional)<input type="text" id="' + px + 'ExcMotivo" placeholder="Ex.: Feriado, Recesso, Plantão"></label>' +
        '<label class="lb">Situação<select id="' + px + 'ExcTipo"><option value="fechado">Fechado o dia todo</option><option value="especial">Horário especial</option></select></label>' +
        '<div style="display:flex;gap:6px;align-items:center">' +
          '<button type="button" class="p" id="' + px + 'ExcSalvar" style="padding:7px 12px;font-size:13px">Salvar</button>' +
          '<button type="button" class="s" id="' + px + 'ExcCanc" style="padding:7px 10px;font-size:13px">✕</button>' +
        '</div>' +
        '<div id="' + px + 'ExcHoras" style="grid-column:1/-1;display:flex;align-items:center;gap:8px;flex-wrap:wrap" hidden>' +
          '<span class="hor-sep">Atendimento das</span>' +
          '<input type="time" step="1800" id="' + px + 'ExcIni" value="08:00" style="width:auto;margin:0;padding:5px 8px">' +
          '<span class="hor-sep">às</span>' +
          '<input type="time" step="1800" id="' + px + 'ExcFim" value="12:00" style="width:auto;margin:0;padding:5px 8px">' +
        '</div>' +
      '</div>' +
      '<div id="' + px + 'ExcList" class="hor-exc-list"></div>' +
    '</div>' +
    '<div class="note" style="margin-top:8px">Ative os dias de atendimento, adicione múltiplos turnos se houver pausa e use “Replicar” para copiar um dia para os demais ativos.</div>';

  const root = $(px + "Ed");
  root.querySelectorAll(".hor-pill").forEach(btn => {
    btn.onclick = () => aplicaPresetEditor(px, btn.dataset.preset);
  });

  $(px + "AddExcBtn").onclick = () => {
    $(px + "ExcForm").hidden = false;
    $(px + "ExcData").value = "";
    $(px + "ExcMotivo").value = "";
    $(px + "ExcTipo").value = "fechado";
    $(px + "ExcHoras").hidden = true;
    $(px + "ExcData").focus();
  };
  $(px + "ExcCanc").onclick = () => { $(px + "ExcForm").hidden = true; };
  $(px + "ExcTipo").onchange = () => {
    $(px + "ExcHoras").hidden = $(px + "ExcTipo").value !== "especial";
  };
  $(px + "ExcSalvar").onclick = () => {
    const dt = $(px + "ExcData").value;
    if (!dt) return;
    const motivo = $(px + "ExcMotivo").value.trim();
    const especial = $(px + "ExcTipo").value === "especial";
    const ini = $(px + "ExcIni").value || "08:00";
    const fim = $(px + "ExcFim").value || "12:00";
    if (especial && toMin(fim) <= toMin(ini)) return;
    const st = editorState[px];
    st.excecoes = (st.excecoes || []).filter(x => x.data !== dt);
    st.excecoes.push({
      data: dt,
      motivo,
      ativo: especial,
      turnos: especial ? [{ ini, fim }] : []
    });
    st.excecoes.sort((a, b) => a.data.localeCompare(b.data));
    $(px + "ExcForm").hidden = true;
    renderEditorGrid(px);
  };
}

function aplicaPresetEditor(px, preset) {
  const st = editorState[px];
  const sem = {};
  for (let i = 0; i < 7; i++) {
    if (preset === "seg-sex") {
      const on = i >= 1 && i <= 5;
      sem[i] = { ativo: on, turnos: on ? [{ ini: "08:00", fim: "18:00" }] : [] };
    } else if (preset === "seg-sab") {
      if (i >= 1 && i <= 5) sem[i] = { ativo: true, turnos: [{ ini: "08:00", fim: "18:00" }] };
      else if (i === 6) sem[i] = { ativo: true, turnos: [{ ini: "08:00", fim: "12:00" }] };
      else sem[i] = { ativo: false, turnos: [] };
    } else if (preset === "com-almoco") {
      if (i >= 1 && i <= 5) sem[i] = { ativo: true, turnos: [{ ini: "08:00", fim: "12:00" }, { ini: "14:00", fim: "18:00" }] };
      else if (i === 6) sem[i] = { ativo: true, turnos: [{ ini: "08:00", fim: "12:00" }] };
      else sem[i] = { ativo: false, turnos: [] };
    } else if (preset === "plantao") {
      sem[i] = { ativo: true, turnos: [{ ini: "08:00", fim: "20:00" }] };
    }
  }
  st.semanal = sem;
  renderEditorGrid(px);
}

function renderEditorGrid(px) {
  const st = editorState[px] || cloneCfg(CFG0);
  const grid = $(px + "Grid");
  if (!grid) return;

  // Ordem de exibição: Segunda (1) a Sábado (6), depois Domingo (0)
  const ordem = [1, 2, 3, 4, 5, 6, 0];
  grid.innerHTML = ordem.map(dw => {
    const reg = st.semanal[dw] || { ativo: false, turnos: [] };
    const turnsHtml = reg.ativo
      ? reg.turnos.map((t, idx) =>
          '<div class="hor-turn-item">' +
            '<input type="time" step="1800" data-dw="' + dw + '" data-idx="' + idx + '" data-side="ini" value="' + aE(t.ini) + '">' +
            '<span class="hor-sep">às</span>' +
            '<input type="time" step="1800" data-dw="' + dw + '" data-idx="' + idx + '" data-side="fim" value="' + aE(t.fim) + '">' +
            (reg.turnos.length > 1
              ? '<button type="button" class="hor-btn-del" data-act="del-turn" data-dw="' + dw + '" data-idx="' + idx + '" title="Remover turno">×</button>'
              : '') +
            (idx === reg.turnos.length - 1
              ? ' <button type="button" class="hor-btn-mini" data-act="add-turn" data-dw="' + dw + '">+ Turno</button>' +
                ' <button type="button" class="hor-btn-mini" data-act="copy-all" data-dw="' + dw + '" title="Copiar estes turnos para todos os outros dias ativos">Replicar</button>'
              : '') +
          '</div>'
        ).join("")
      : '<div class="hor-closed">Fechado</div>';

    return (
      '<div class="hor-row ' + (reg.ativo ? "on" : "off") + '">' +
        '<label class="hor-day">' +
          '<span class="sw"><input type="checkbox" data-act="toggle-day" data-dw="' + dw + '"' + (reg.ativo ? " checked" : "") + '><span class="sw-sl"></span></span>' +
          '<b>' + DIAS[dw] + '</b>' +
        '</label>' +
        '<div class="hor-turns">' + turnsHtml + '</div>' +
      '</div>'
    );
  }).join("");

  grid.querySelectorAll('input[data-act="toggle-day"]').forEach(cb => {
    cb.onchange = () => {
      const dw = +cb.dataset.dw;
      if (cb.checked) {
        const ref = st.semanal[1]?.ativo && st.semanal[1].turnos.length
          ? JSON.parse(JSON.stringify(st.semanal[1].turnos))
          : [{ ini: "08:00", fim: "18:00" }];
        st.semanal[dw] = { ativo: true, turnos: ref };
      } else {
        st.semanal[dw] = { ativo: false, turnos: [] };
      }
      renderEditorGrid(px);
    };
  });

  grid.querySelectorAll('input[type="time"]').forEach(inp => {
    inp.onchange = () => {
      const dw = +inp.dataset.dw, idx = +inp.dataset.idx, side = inp.dataset.side;
      if (st.semanal[dw] && st.semanal[dw].turnos[idx]) {
        st.semanal[dw].turnos[idx][side] = inp.value;
      }
    };
  });

  grid.querySelectorAll('button[data-act="add-turn"]').forEach(btn => {
    btn.onclick = () => {
      const dw = +btn.dataset.dw;
      const list = st.semanal[dw].turnos;
      const last = list[list.length - 1];
      const nextIni = last && okH(last.fim) ? toH(Math.min(22 * 60, toMin(last.fim) + 60)) : "14:00";
      const nextFim = toH(Math.min(23 * 60 + 30, toMin(nextIni) + 240));
      list.push({ ini: nextIni, fim: nextFim });
      renderEditorGrid(px);
    };
  });

  grid.querySelectorAll('button[data-act="del-turn"]').forEach(btn => {
    btn.onclick = () => {
      const dw = +btn.dataset.dw, idx = +btn.dataset.idx;
      st.semanal[dw].turnos.splice(idx, 1);
      renderEditorGrid(px);
    };
  });

  grid.querySelectorAll('button[data-act="copy-all"]').forEach(btn => {
    btn.onclick = () => {
      const srcDw = +btn.dataset.dw;
      const srcTurnos = st.semanal[srcDw].turnos;
      for (let i = 0; i < 7; i++) {
        if (i !== srcDw && st.semanal[i]?.ativo) {
          st.semanal[i].turnos = JSON.parse(JSON.stringify(srcTurnos));
        }
      }
      const origTxt = btn.textContent;
      btn.textContent = "Copiado!";
      setTimeout(() => { renderEditorGrid(px); }, 700);
    };
  });

  // Renderizar lista de exceções
  const excList = $(px + "ExcList");
  if (excList) {
    const excs = st.excecoes || [];
    excList.innerHTML = excs.length
      ? excs.map((ex, idx) =>
          '<div class="hor-exc-item">' +
            '<div><b>' + fmtData(ex.data) + '</b>' + (ex.motivo ? ' · ' + escapar(ex.motivo) : '') +
            ' <span class="tag">' + (ex.ativo && ex.turnos?.length ? ex.turnos.map(t => t.ini + '–' + t.fim).join(', ') : 'Fechado') + '</span></div>' +
            '<button type="button" class="hor-btn-del" data-exc-del="' + idx + '" title="Remover exceção">×</button>' +
          '</div>'
        ).join("")
      : '<div class="note" style="margin:0">Nenhuma exceção ou feriado cadastrado.</div>';

    excList.querySelectorAll("[data-exc-del]").forEach(b => {
      b.onclick = () => {
        st.excecoes.splice(+b.dataset.excDel, 1);
        renderEditorGrid(px);
      };
    });
  }
}

function escreveEditor(px, c) {
  editorState[px] = normalizarCfg(c);
  renderEditorGrid(px);
}

function lerEditor(px) {
  const st = editorState[px];
  if (!st || !st.semanal) return { erro: "Configuração de horário inválida." };
  let algumAtivo = false;
  const semLimpo = {};
  for (let i = 0; i < 7; i++) {
    const reg = st.semanal[i] || { ativo: false, turnos: [] };
    if (!reg.ativo) {
      semLimpo[i] = { ativo: false, turnos: [] };
      continue;
    }
    algumAtivo = true;
    if (!reg.turnos || !reg.turnos.length) {
      return { erro: "Informe ao menos um turno para " + DIAS[i] + "." };
    }
    const ordenados = [...reg.turnos].sort((a, b) => toMin(a.ini || "00:00") - toMin(b.ini || "00:00"));
    for (let k = 0; k < ordenados.length; k++) {
      const t = ordenados[k];
      if (!okH(t.ini) || !okH(t.fim) || toMin(t.fim) <= toMin(t.ini)) {
        return { erro: "Horário inválido em " + DIAS[i] + ": o fechamento deve ser após a abertura." };
      }
      if (k > 0 && toMin(t.ini) < toMin(ordenados[k - 1].fim)) {
        return { erro: "Turnos sobrepostos em " + DIAS[i] + ". Ajuste os horários." };
      }
    }
    semLimpo[i] = { ativo: true, turnos: ordenados.map(t => ({ ini: t.ini, fim: t.fim })) };
  }
  if (!algumAtivo) return { erro: "Ative ao menos um dia da semana para atendimento." };
  return { c: { semanal: semLimpo, excecoes: st.excecoes || [] } };
}

function aplicaCfg() {
  escreveEditor("c", cfg);
  if (typeof render === "function") render();
}

let loginFalhas = 0, loginBloqAte = 0;

async function entrar() {
  const agora = Date.now();
  if (agora < loginBloqAte) {
    const seg = Math.ceil((loginBloqAte - agora) / 1000);
    $("lErr").textContent = "Muitas tentativas. Aguarde " + seg + "s para tentar novamente.";
    return;
  }
  const u = $("lUser").value.trim().toLowerCase(), sn = $("lPass").value;
  const falha = () => {
    loginFalhas++;
    if (loginFalhas >= 5) {
      loginBloqAte = Date.now() + 60000;
      loginFalhas = 0;
      $("lErr").textContent = "Muitas tentativas inválidas. Acesso bloqueado por 60 segundos.";
    } else {
      $("lErr").textContent = "Usuário ou senha inválidos.";
    }
    $("lPass").value = "";
  };
  try {
    let neg = null;
    if (u === "123" && sn === "123") neg = "Clínica Veterinária VetConnect";
    else {
      const d = await getUser(u);
      if (d && typeof d.salt === "string" && await hashSenha(sn, d.salt) === d.hash) neg = d.negocio || u;
    }
    if (neg === null) return falha();
    loginFalhas = 0;
    loginBloqAte = 0;
    $("lErr").textContent = ""; $("lUser").value = ""; $("lPass").value = "";
    await abrirSessao(u, neg);
    ir("vHub");
  } catch (e) { falha(); }
}

$("bLogin").onclick = entrar;
$("bDemo").onclick = async () => {
  $("lErr").textContent = "";
  await abrirSessao("demo", "Clínica Veterinária Vida Pet", true);
  ir("vHub");
};
["lUser", "lPass"].forEach(id => $(id).addEventListener("keydown", e => { if (e.key === "Enter") entrar(); }));

$("bReg").onclick = () => { ["rNeg", "rUser", "rPass"].forEach(i => { $(i).value = ""; }); $("rErr").textContent = ""; ir("vReg"); };
$("rBack").onclick = () => ir("vLogin");
["rNeg", "rUser", "rPass"].forEach(id => $(id).addEventListener("keydown", e => { if (e.key === "Enter") $("rGo").click(); }));

$("rGo").onclick = async () => {
  const neg = $("rNeg").value.trim(), u = $("rUser").value.trim().toLowerCase(), sn = $("rPass").value;
  const E = m => { $("rErr").textContent = m; };
  if (neg.length < 2) return E("Informe o nome do negócio.");
  if (!/^[a-z0-9._-]{3,30}$/.test(u)) return E("Usuário: de 3 a 30 caracteres, só letras minúsculas, números, ponto, hífen ou sublinhado.");
  if (sn.length < 6) return E("Por segurança, a senha precisa ter pelo menos 6 caracteres.");
  try {
    if (u === "123" || u === "demo" || await getUser(u)) return E("Este usuário já existe. Escolha outro.");
    const salt = novoSalt(), dado = { negocio: neg, salt, hash: await hashSenha(sn, salt), criado: Date.now() };
    if (DB) await DB.doc("usuarios/" + u).set(dado);
    else saveLocalUser(u, dado);
    E("");
    await abrirSessao(u, neg);
    escreveLoc("s", null); $("sErr").textContent = "";
    escreveEditor("s", cloneCfg(CFG0));
    ir("vReg2");
  } catch (e) { E("Não foi possível criar o acesso."); }
};

$("sGo").onclick = async () => {
  const L = lerLoc("s"), E = m => { $("sErr").textContent = m; };
  if (L.erro) return E(L.erro);
  const r = lerEditor("s");
  if (r.erro) return E(r.erro);
  const c = r.c;
  try {
    if (DB) {
      await DB.doc("negocios/" + sess.u).set({ nome: sess.neg, local: L.local, end: L.end, criado: Date.now() });
      await cfgRef.set(c);
    } else {
      cfg = c;
      sess.info = { local: L.local, end: L.end, tel: "" };
      lsSave();
      aplicaCfg();
    }
    $("hubNeg").textContent = sess.neg;
    ir("vHub");
  } catch (e) { E("Não foi possível salvar. Tente novamente."); }
};

const cnpjDig = s => String(s || "").replace(/\D/g, "");
const cnpjFmt = s => cnpjDig(s).slice(0, 14)
  .replace(/^(\d{2})(\d)/, "$1.$2")
  .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
  .replace(/\.(\d{3})(\d)/, ".$1/$2")
  .replace(/(\d{4})(\d)/, "$1-$2");
function cnpjOk(s) {
  const d = cnpjDig(s);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const calc = (base, pesos) => {
    let soma = 0;
    for (let i = 0; i < pesos.length; i++) soma += +base[i] * pesos[i];
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  return +d[12] === calc(d.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) &&
         +d[13] === calc(d.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
}
if ($("cCnpj")) {
  $("cCnpj").oninput = e => { e.target.value = cnpjFmt(e.target.value); };
}

function abrirCfg() {
  const i = sess.info || {};
  $("cNeg").value = sess.neg || "";
  if ($("cRazao")) $("cRazao").value = i.razao || "";
  if ($("cCnpj")) $("cCnpj").value = i.cnpj || "";
  $("cTel").value = i.tel || "";
  escreveLoc("c", i);

  if ($("fAmb")) $("fAmb").value = fiscalCfg.ambiente || "homologacao";
  if ($("fProto")) $("fProto").value = fiscalCfg.protocolo || "html_form";
  if ($("fIm")) $("fIm").value = fiscalCfg.inscricao_municipal || "";
  if ($("fIbge")) $("fIbge").value = fiscalCfg.codigo_municipio || "3550308";
  if ($("fItemLc")) $("fItemLc").value = fiscalCfg.item_lista_servico || "05.01";
  if ($("fCnae")) $("fCnae").value = fiscalCfg.codigo_cnae || "7500100";
  if ($("fAliq")) $("fAliq").value = fiscalCfg.aliquota_iss ?? 2.0;
  if ($("fRegime")) $("fRegime").value = fiscalCfg.regime_tributario || "1";
  if ($("fEndpoint")) $("fEndpoint").value = fiscalCfg.endpoint || "/api/focusnfe";

  ["cdErr", "fCfgErr", "cErr", "cpErr"].forEach(x => { if ($(x)) $(x).textContent = ""; });
  $("cpA").value = ""; $("cpN").value = "";
  let s = "";
  try { s = localStorage.getItem("vc-tema") || ""; } catch (e) {}
  $("cTema").value = s === "light" || s === "dark" ? s : "auto";
  ir("vCfg");
}

$("cdOk").onclick = async () => {
  const nome = $("cNeg").value.trim();
  const razao = $("cRazao") ? $("cRazao").value.trim() : "";
  const cnpj = $("cCnpj") ? cnpjFmt($("cCnpj").value) : "";
  const tel = $("cTel").value.trim(), E = m => { $("cdErr").textContent = m; };
  if (nome.length < 2) return E("Informe o nome fantasia da clínica.");
  if (cnpj && !cnpjOk(cnpj)) return E("CNPJ inválido. Confira os 14 dígitos ou deixe em branco por enquanto.");
  if (tel && (/[^\d\s()+\-]/.test(tel) || tel.replace(/\D/g, "").length < 8)) return E("Telefone inválido: use apenas números (mínimo 8 dígitos).");
  const L = lerLoc("c");
  if (L.erro) return E(L.erro);
  try {
    if (DB) {
      const r = DB.doc("negocios/" + sess.u), x = await r.get();
      await r.set({ ...(x.exists ? x.data() : { criado: Date.now() }), nome, razao, cnpj, tel, local: L.local, end: L.end });
      const ur = DB.doc("usuarios/" + sess.u), ux = await ur.get();
      if (ux.exists) await ur.set({ ...ux.data(), negocio: nome });
    } else {
      const uRec = await getUser(sess.u);
      if (uRec) saveLocalUser(sess.u, { ...uRec, negocio: nome });
    }
    sess.neg = nome;
    sess.info = { local: L.local, end: L.end, tel, razao, cnpj };
    $("hubNeg").textContent = nome;
    if ($("hdrNeg")) $("hdrNeg").textContent = nome;
    lsSave();
    E("Dados da empresa salvos.");
  } catch (e) { E("Não foi possível salvar. Tente novamente."); }
};

if ($("fCfgOk")) {
  $("fCfgOk").onclick = async () => {
    const E = m => { $("fCfgErr").textContent = m; };
    const ibge = $("fIbge").value.replace(/\D/g, "");
    const aliq = parseFloat(String($("fAliq").value).replace(",", "."));
    if (ibge && ibge.length !== 7) return E("O código IBGE do município deve ter 7 dígitos (ex.: 3550308).");
    if (isNaN(aliq) || aliq < 0 || aliq > 5) return E("Informe uma alíquota de ISS válida entre 0% e 5%.");
    const novaCfg = {
      ambiente: $("fAmb").value || "homologacao",
      protocolo: $("fProto").value || "html_form",
      inscricao_municipal: $("fIm").value.trim(),
      codigo_municipio: ibge || "3550308",
      item_lista_servico: $("fItemLc").value.trim() || "05.01",
      codigo_cnae: $("fCnae").value.replace(/\D/g, "") || "7500100",
      aliquota_iss: aliq,
      regime_tributario: $("fRegime").value || "1",
      endpoint: $("fEndpoint").value.trim() || "/api/focusnfe"
    };
    try {
      fiscalCfg = { ...fiscalCfg, ...novaCfg };
      if (fiscalRef) await fiscalRef.set(fiscalCfg);
      else lsSave();
      if (typeof window.renderFiscalBanner === "function") window.renderFiscalBanner();
      E("Parâmetros fiscais NFS-e salvos.");
    } catch (e) { E("Não foi possível salvar os parâmetros fiscais."); }
  };
}

$("cSave").onclick = async () => {
  const r = lerEditor("c");
  if (r.erro) { $("cErr").textContent = r.erro; return; }
  try {
    if (cfgRef) await cfgRef.set(r.c);
    else { cfg = r.c; lsSave(); aplicaCfg(); }
    $("cErr").textContent = "Horário salvo.";
  } catch (e) { $("cErr").textContent = "Não foi possível salvar."; }
};

$("cpOk").onclick = async () => {
  const a = $("cpA").value, n = $("cpN").value, E = m => { $("cpErr").textContent = m; };
  if (sess.u === "123" || sess.u === "demo") return E("A conta de teste não pode alterar a senha.");
  if (n.length < 6) return E("Por segurança, a nova senha precisa ter pelo menos 6 caracteres.");
  try {
    const d = await getUser(sess.u);
    if (!d || await hashSenha(a, d.salt) !== d.hash) return E("Senha atual incorreta.");
    const salt = novoSalt(), dado = { ...d, salt, hash: await hashSenha(n, salt) };
    if (DB) await DB.doc("usuarios/" + sess.u).set(dado);
    else saveLocalUser(sess.u, dado);
    $("cpA").value = ""; $("cpN").value = ""; E("Senha alterada.");
  } catch (e) { E("Não foi possível alterar a senha."); }
};

$("bLogout").onclick = () => {
  desconectar();
  sess = null; marcados = {}; procs = {}; pacs = {}; exs = {}; profs = {}; esps = {}; vacs = {}; cobs = {}; nfses = {}; pronts = {};
  if ($("hdrNeg")) $("hdrNeg").hidden = true;
  $("lErr").textContent = "";
  ir("vLogin");
};

montaLoc("s"); montaLoc("c");
montaEditor("c"); montaEditor("s"); montaEditor("pf");
