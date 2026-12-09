/* ================= DB, HELPERS GLOBAIS E PERSISTÊNCIA ================= */
const $ = id => document.getElementById(id);

const toMin = h => +h.slice(0, 2) * 60 + +h.slice(3);
const toH = m => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
const brl = v => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmtDur = m => {
  const h = m / 60;
  return (Number.isInteger(h) ? h : h.toLocaleString("pt-BR", { maximumFractionDigits: 2 })) + " h";
};
const okH = h => /^\d{2}:\d{2}$/.test(h || "");
const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const DIAS_FULL = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const CFG0 = {
  semanal: {
    0: { ativo: false, turnos: [] },
    1: { ativo: true, turnos: [{ ini: "08:00", fim: "12:00" }, { ini: "14:00", fim: "18:00" }] },
    2: { ativo: true, turnos: [{ ini: "08:00", fim: "12:00" }, { ini: "14:00", fim: "18:00" }] },
    3: { ativo: true, turnos: [{ ini: "08:00", fim: "12:00" }, { ini: "14:00", fim: "18:00" }] },
    4: { ativo: true, turnos: [{ ini: "08:00", fim: "12:00" }, { ini: "14:00", fim: "18:00" }] },
    5: { ativo: true, turnos: [{ ini: "08:00", fim: "12:00" }, { ini: "14:00", fim: "18:00" }] },
    6: { ativo: true, turnos: [{ ini: "08:00", fim: "12:00" }] }
  },
  excecoes: []
};
function cloneCfg(c) {
  return JSON.parse(JSON.stringify(c || CFG0));
}
function normalizarCfg(raw) {
  if (!raw || typeof raw !== "object") return cloneCfg(CFG0);
  if (raw.semanal && typeof raw.semanal === "object") {
    const sem = {};
    for (let i = 0; i < 7; i++) {
      const d = raw.semanal[i] || raw.semanal[String(i)] || {};
      const turnos = Array.isArray(d.turnos)
        ? d.turnos.filter(t => t && okH(t.ini) && okH(t.fim) && toMin(t.fim) > toMin(t.ini))
            .map(t => ({ ini: t.ini, fim: t.fim }))
            .sort((a, b) => toMin(a.ini) - toMin(b.ini))
        : [];
      sem[i] = { ativo: !!d.ativo && turnos.length > 0, turnos };
    }
    const excs = Array.isArray(raw.excecoes)
      ? raw.excecoes.filter(e => e && /^\d{4}-\d{2}-\d{2}$/.test(e.data || "")).map(e => ({
          data: e.data,
          motivo: String(e.motivo || "").trim(),
          ativo: !!e.ativo,
          turnos: Array.isArray(e.turnos)
            ? e.turnos.filter(t => t && okH(t.ini) && okH(t.fim) && toMin(t.fim) > toMin(t.ini)).map(t => ({ ini: t.ini, fim: t.fim }))
            : []
        }))
      : [];
    return { semanal: sem, excecoes: excs };
  }
  // Migração automática do formato legado (ini/fim/pIni/pFim/dias/var/porDia)
  const diasLeg = Array.isArray(raw.dias) ? raw.dias : [1, 2, 3, 4, 5, 6];
  const convBloco = b => {
    if (!b || !okH(b.ini) || !okH(b.fim) || toMin(b.fim) <= toMin(b.ini)) return [{ ini: "08:00", fim: "18:00" }];
    if (okH(b.pIni) && okH(b.pFim) && toMin(b.pFim) > toMin(b.pIni) && toMin(b.pIni) > toMin(b.ini) && toMin(b.pFim) < toMin(b.fim)) {
      return [{ ini: b.ini, fim: b.pIni }, { ini: b.pFim, fim: b.fim }];
    }
    return [{ ini: b.ini, fim: b.fim }];
  };
  const sem = {};
  for (let i = 0; i < 7; i++) {
    const ativo = diasLeg.includes(i);
    const bloco = raw.var && raw.porDia && raw.porDia[i] ? raw.porDia[i] : raw;
    sem[i] = { ativo, turnos: ativo ? convBloco(bloco) : [] };
  }
  return { semanal: sem, excecoes: [] };
}

const escapar = s => {
  const e = document.createElement("div");
  e.textContent = s == null ? "" : s;
  return e.innerHTML;
};
const aE = s => escapar(s).replace(/"/g, "&quot;");
const norm = s => (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const key = (p, d, h) => p + "_" + d + "_" + h.replace(":", "");
const nSlots = dur => Math.max(1, Math.ceil((dur || 30) / 30));
const fmtData = d => {
  if (!d || !d.includes("-")) return d || "";
  const [a, m, dd] = d.split("-");
  return dd + "/" + m + "/" + a;
};
const mData = s => {
  const d = String(s || "").replace(/\D/g, "").slice(0, 8);
  return d.length > 4 ? d.slice(0, 2) + "/" + d.slice(2, 4) + "/" + d.slice(4) : d.length > 2 ? d.slice(0, 2) + "/" + d.slice(2) : d;
};
const corOk = c => /^#[0-9a-f]{6}$/i.test(c || "") ? c : "";
const PALETA = ["#0f766e", "#2563eb", "#9333ea", "#db2777", "#ea580c", "#ca8a04", "#16a34a", "#dc2626"];

const confirma = (bt, txt, fn) => {
  if (bt.dataset.c) fn();
  else {
    bt.dataset.c = 1;
    bt.textContent = "Confirmar?";
    setTimeout(() => { delete bt.dataset.c; bt.textContent = txt; }, 3000);
  }
};

const libJs = u => new Promise((ok, er) => {
  const s = document.createElement("script");
  s.src = u;
  s.onload = ok;
  s.onerror = er;
  document.head.appendChild(s);
});

const hoje = new Date();
hoje.setMinutes(hoje.getMinutes() - hoje.getTimezoneOffset());

// Estado global compartilhado entre módulos
let cfg = cloneCfg(CFG0);
let profs = {}, colProf = null, editPf = null;
let marcados = {}, procs = {}, colRef = null, colProc = null, cfgRef = null;
let pacs = {}, exs = {}, colPac = null, colEx = null;
let esps = {}, colEsp = null;
let vacs = {}, colVac = null;
let cobs = {}, colCob = null;
let nfses = {}, colNfse = null, fiscalRef = null;
let fiscalCfg = {
  ambiente: "homologacao",
  protocolo: "html_form",
  inscricao_municipal: "",
  codigo_municipio: "3550308",
  item_lista_servico: "05.01",
  codigo_cnae: "7500100",
  aliquota_iss: 2.0,
  regime_tributario: "1",
  endpoint: "/api/focusnfe"
};
let pronts = {}, colPr = null;
let wppTemplates = {}, colWppTpl = null;
let wppLogs = {}, colWppLog = null;
let DB = null, ASSETS = null, uns = [], sess = null, usersLocal = {};

// Persistência local automática (fallback offline / tablet / navegador)
const LS_KEY = "vc_data_v3_";
function lsLoad(u) {
  try {
    const raw = localStorage.getItem(LS_KEY + u);
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}
function lsSave() {
  if (!sess || DB) return;
  try {
    const payload = {
      neg: sess.neg,
      info: sess.info || {},
      cfg,
      profs,
      procs,
      pacs,
      exs,
      esps,
      marcados,
      vacs,
      cobs,
      nfses,
      fiscalCfg,
      pronts,
      wppTemplates,
      wppLogs
    };
    localStorage.setItem(LS_KEY + sess.u, JSON.stringify(payload));
    if (typeof window.atualizaKpisHub === "function") window.atualizaKpisHub();
  } catch (e) {}
}

function carregarDemoVetConnect() {
  const hj = hoje.toISOString().slice(0, 10);
  const dAmanha = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  esps = {
    caninos: { nome: "Caninos" },
    felinos: { nome: "Felinos" },
    aves: { nome: "Aves" },
    repteis: { nome: "Répteis" }
  };
  profs = {
    clinico: { nome: "Dra. Ana Paula", cargo: "Veterinário(a)", crmvUf: "SP", crmvNum: "34812", crmvTipo: "VP", espVet: "Clínica Geral", rt: true, usaEmpresa: true },
    cirurgiao: { nome: "Dr. Bruno Mendes", cargo: "Cirurgião(ã) Veterinário(a)", crmvUf: "SP", crmvNum: "41209", crmvTipo: "VP", espVet: "Cirurgia e Ortopedia", rt: false, usaEmpresa: true },
    derma: { nome: "Dra. Carla Nogueira", cargo: "Veterinário(a)", crmvUf: "SP", crmvNum: "38954", crmvTipo: "VP", espVet: "Dermatologia", rt: false, usaEmpresa: true }
  };
  procs = {
    p1: { nome: "Consulta Clínica", tipo: "Consulta", dur: 30, preco: 160, cor: "#0f766e" },
    p2: { nome: "Vacinação Polivalente", tipo: "Vacinação", dur: 30, preco: 130, cor: "#2563eb" },
    p3: { nome: "Ultrassom Abdominal", tipo: "Exame", dur: 60, preco: 240, cor: "#9333ea" },
    p4: { nome: "Retorno Clínico", tipo: "Retorno", dur: 30, preco: 0, cor: "#16a34a" }
  };
  pacs = {
    c1: {
      nome: "Thor", esp: "Caninos", reg: "VC-1024", tutor: "Mariana Silva",
      cpf: "123.456.789-09", tel: "(11) 98765-4321", email: "mariana@email.com",
      nasc: "2022-04-15", raca: "Golden Retriever", pel: "Dourada", sexo: "M",
      cast: true, end: "Rua das Acácias, 210 - Jardim Botânico, São Paulo/SP", obito: false, criado: Date.now() - 86400000 * 20
    },
    c2: {
      nome: "Luna", esp: "Felinos", reg: "VC-1025", tutor: "Carlos Eduardo Souza",
      cpf: "987.654.321-00", tel: "(11) 99123-4567", email: "carlos@email.com",
      nasc: "2023-08-10", raca: "Siamês", pel: "Seal Point", sexo: "F",
      cast: true, end: "Av. Paulista, 1500 - Bela Vista, São Paulo/SP", obito: false, criado: Date.now() - 86400000 * 12
    }
  };
  marcados = {
    ["clinico_" + hj + "_0900"]: {
      prof: "clinico", data: hj, hora: "09:00", nome: "Thor", tel: "(11) 98765-4321",
      pacId: "c1", tutor: "Mariana Silva", criado: Date.now() - 3600000,
      proc: "Consulta Clínica", procId: "p1", cor: "#0f766e", tipo: "Consulta", dur: 30, preco: 160, slots: 1, presenca: "sim", presencaEm: Date.now()
    },
    ["clinico_" + hj + "_1030"]: {
      prof: "clinico", data: hj, hora: "10:30", nome: "Luna", tel: "(11) 99123-4567",
      pacId: "c2", tutor: "Carlos Eduardo Souza", criado: Date.now() - 1800000,
      proc: "Vacinação Polivalente", procId: "p2", cor: "#2563eb", tipo: "Vacinação", dur: 30, preco: 130, slots: 1
    },
    ["cirurgiao_" + dAmanha + "_1400"]: {
      prof: "cirurgiao", data: dAmanha, hora: "14:00", nome: "Thor", tel: "(11) 98765-4321",
      pacId: "c1", tutor: "Mariana Silva", criado: Date.now(),
      proc: "Ultrassom Abdominal", procId: "p3", cor: "#9333ea", tipo: "Exame", dur: 60, preco: 240, slots: 2
    }
  };
  cobs = {
    ["clinico_" + hj + "_0900"]: {
      agKey: "clinico_" + hj + "_0900", pacId: "c1", paciente: "Thor", tutor: "Mariana Silva",
      cpf: "123.456.789-09", tel: "(11) 98765-4321", proc: "Consulta Clínica", prof: "Dra. Ana Paula",
      data: hj, hora: "09:00", valor: 160, forma: "Pix", parcelas: 1, status: "pago", criado: Date.now(), pagoEm: Date.now()
    }
  };
  nfses = {
    nfse_demo_1: {
      ref: "nfse_demo_1",
      cobId: "clinico_" + hj + "_0900",
      pacId: "c1",
      paciente: "Thor",
      tutor: "Mariana Silva",
      doc: "123.456.789-09",
      valor: 160,
      discriminacao: "Serviços médico-veterinários: Consulta Clínica — Paciente Thor.",
      ambiente: "homologacao",
      status: "rascunho",
      mensagem: "Rascunho pronto. Configure os dados fiscais da clínica para transmitir via FocusNFE.",
      criado: Date.now() - 1800000
    }
  };
  vacs = {
    c1: {
      f: {},
      vac: [
        { d: "15/05/2025", v: "V10 Polivalente", l: "Lote A982 - Val 12/2026", r: "15/05/2026", c: "Dra. Ana Paula · CRMV-SP 41290" },
        { d: "20/06/2025", v: "Antirrábica", l: "Lote R441 - Val 10/2026", r: "20/06/2026", c: "Dra. Ana Paula · CRMV-SP 41290" },
        {}, {}, {}, {}, {}
      ],
      verm: [
        { d: "10/10/2026", p: "29,5", pr: "Drontal Plus 10kg (3 comp.)", n: "10/01/2027", vt: "Dra. Ana Paula" },
        {}, {}, {}
      ],
      obs: "Sem reações vacinais anteriores."
    }
  };
  wppTemplates = {
    tpl_conf_24h: {
      nome: "Confirmação de Consulta (24h antes)",
      categoria: "confirmacao_consulta",
      ativo: true,
      dias_antecedencia: 1,
      texto: "Olá, {tutor}! 🐾 Confirmamos o agendamento de *{paciente}* na *{clinica}* para o dia *{data}* às *{hora}* com {profissional}. Responda SIM para confirmar."
    },
    tpl_vac_7d: {
      nome: "Alerta de Reforço de Vacina (7 dias antes)",
      categoria: "reforco_vacina",
      ativo: true,
      dias_antecedencia: 7,
      texto: "Olá, {tutor}! 💉 O reforço da vacina *{vacina}* de *{paciente}* vence em *{data}*. Vamos agendar o horário na *{clinica}*?"
    }
  };
  wppLogs = {
    ["agendamento_clinico_" + hj + "_0900"]: {
      referencia_id: "clinico_" + hj + "_0900",
      tipo_referencia: "agendamento",
      telefone: "(11) 98765-4321",
      status: "confirmado",
      enviado_em: new Date(Date.now() - 86400000).toISOString(),
      resposta_texto: "SIM"
    }
  };
  lsSave();
}

const dbPronto = (async () => {
  try {
    if (window.claude && window.claude.use) {
      DB = await Promise.race([window.claude.use("db"), new Promise(r => setTimeout(() => r(null), 5000))]);
    }
  } catch (e) { DB = null; }
  try {
    if (window.claude && window.claude.use) {
      ASSETS = await window.claude.use("assets");
    }
  } catch (e) { ASSETS = null; }
})();

function okDias(a) { return Array.isArray(a) ? a.filter(x => Number.isInteger(x) && x >= 0 && x <= 6) : CFG0.dias.slice(); }
function okPorDia(o) {
  const r = {};
  if (o && typeof o === "object") {
    for (let i = 0; i < 7; i++) {
      const c = o[i];
      if (c && okH(c.ini) && okH(c.fim) && toMin(c.fim) > toMin(c.ini)) {
        r[i] = { ini: c.ini, fim: c.fim, pIni: okH(c.pIni) ? c.pIni : "", pFim: okH(c.pFim) ? c.pFim : "" };
      }
    }
  }
  return r;
}
function desconectar() { uns.forEach(f => { try { f(); } catch (e) {} }); uns = []; }

async function abrirSessao(u, neg, forceDemo = false) {
  await dbPronto;
  sess = { u, neg, base: u === "123" ? "" : "negocios/" + u + "/" };
  marcados = {}; procs = {}; pacs = {}; exs = {}; profs = {}; esps = {}; vacs = {}; cobs = {}; nfses = {}; pronts = {}; wppTemplates = {}; wppLogs = {};
  cfg = cloneCfg(CFG0);
  fiscalCfg = {
    ambiente: "homologacao", protocolo: "html_form", inscricao_municipal: "",
    codigo_municipio: "3550308", item_lista_servico: "05.01", codigo_cnae: "7500100",
    aliquota_iss: 2.0, regime_tributario: "1", endpoint: "/api/focusnfe"
  };
  sess.info = { local: "", end: null, tel: "", razao: "", cnpj: "" };

  if (DB) {
    try {
      const x = await DB.doc("negocios/" + u).get();
      if (x.exists) {
        const d = x.data();
        sess.info = { local: d.local || "", end: d.end || null, tel: d.tel || "", razao: d.razao || "", cnpj: d.cnpj || "" };
        if (d.nome) sess.neg = d.nome;
      }
    } catch (e) {}
  } else {
    const saved = lsLoad(u);
    if (saved) {
      if (saved.neg) sess.neg = saved.neg;
      if (saved.info) sess.info = saved.info;
      if (saved.cfg) cfg = normalizarCfg(saved.cfg);
      if (saved.profs) profs = saved.profs;
      if (saved.procs) procs = saved.procs;
      if (saved.pacs) pacs = saved.pacs;
      if (saved.exs) exs = saved.exs;
      if (saved.esps) esps = saved.esps;
      if (saved.marcados) marcados = saved.marcados;
      if (saved.vacs) vacs = saved.vacs;
      if (saved.cobs) cobs = saved.cobs;
      if (saved.nfses) nfses = saved.nfses;
      if (saved.fiscalCfg) fiscalCfg = { ...fiscalCfg, ...saved.fiscalCfg };
      if (saved.pronts) pronts = saved.pronts;
      if (saved.wppTemplates) wppTemplates = saved.wppTemplates;
      if (saved.wppLogs) wppLogs = saved.wppLogs;
    } else if (forceDemo || u === "demo") {
      carregarDemoVetConnect();
    }
  }

  $("hubNeg").textContent = sess.neg;
  if ($("hdrNeg")) {
    $("hdrNeg").textContent = sess.neg;
    $("hdrNeg").hidden = false;
  }
  conectar();
  if (typeof window.atualizaKpisHub === "function") window.atualizaKpisHub();
}

function conectar() {
  desconectar();
  const L = "Modo local (dados salvos automaticamente neste aparelho).";
  if (!DB) {
    colRef = colProc = cfgRef = colPac = colEx = colProf = colEsp = colVac = colCob = colNfse = fiscalRef = colPr = colWppTpl = colWppLog = null;
    if ($("status")) $("status").textContent = L;
    if ($("pstatus")) $("pstatus").textContent = L;
    if (typeof window.initWhatsappTemplates === "function") window.initWhatsappTemplates();
    if (typeof window.renderFiscalBanner === "function") window.renderFiscalBanner();
    if (typeof window.renderNfses === "function") window.renderNfses();
    aplicaCfg(); renderProcs(); renderProfSel(); renderPfl(); renderEsp(); renderFin();
    return;
  }
  const b = sess.base;
  colRef = DB.collection(b + "agendamentos");
  colProc = DB.collection(b + "procedimentos");
  colPac = DB.collection(b + "pacientes");
  colEx = DB.collection(b + "exames");
  colProf = DB.collection(b + "profissionais");
  colEsp = DB.collection(b + "especies");
  colVac = DB.collection(b + "vacinas");
  colCob = DB.collection(b + "cobrancas");
  colNfse = DB.collection(b + "nfses");
  fiscalRef = DB.doc(b + "config/fiscal");
  colPr = DB.collection(b + "prontuarios");
  colWppTpl = DB.collection(b + "whatsapp_templates");
  colWppLog = DB.collection(b + "whatsapp_logs");
  cfgRef = DB.doc(b + "config/horario");

  uns.push(cfgRef.onSnapshot(x => {
    const d = x.exists ? x.data() : null;
    cfg = normalizarCfg(d);
    aplicaCfg();
  }, () => {}));

  uns.push(colRef.onSnapshot(x => {
    const n = {}; x.docs.forEach(y => { if (y.exists) n[y.id] = y.data(); });
    marcados = n; $("status").textContent = "Agenda compartilhada e atualizada em tempo real."; render();
  }, () => { $("status").textContent = "Não foi possível carregar a agenda."; }));

  uns.push(colProc.onSnapshot(x => {
    const n = {}; x.docs.forEach(y => { if (y.exists) n[y.id] = y.data(); });
    procs = n; $("pstatus").textContent = "Lista compartilhada e atualizada em tempo real."; renderProcs();
  }, () => { $("pstatus").textContent = "Não foi possível carregar os procedimentos."; }));

  uns.push(colPac.onSnapshot(x => { const n = {}; x.docs.forEach(y => { if (y.exists) n[y.id] = y.data(); }); pacs = n; renderPac(); renderEx(); vcOpts(); }, () => {}));
  uns.push(colEx.onSnapshot(x => { const n = {}; x.docs.forEach(y => { if (y.exists) n[y.id] = y.data(); }); exs = n; renderEx(); renderPac(); }, () => {}));
  uns.push(colProf.onSnapshot(x => { const n = {}; x.docs.forEach(y => { if (y.exists) n[y.id] = y.data(); }); profs = n; renderProfSel(); renderPfl(); }, () => {}));
  uns.push(colEsp.onSnapshot(x => { const n = {}; x.docs.forEach(y => { if (y.exists) n[y.id] = y.data(); }); esps = n; renderEsp(); }, () => {}));
  uns.push(colVac.onSnapshot(x => {
    const n = {}; x.docs.forEach(y => { if (y.exists) n[y.id] = y.data(); });
    const cur = vcPend !== null && vcPend !== "" ? vacs[vcPend] : null, cc = vcCfgSujo ? vacs._clinica : null;
    vacs = n;
    if (cur) vacs[vcPend] = cur;
    if (cc) vacs._clinica = cc;
    vcOpts();
    if (!$("vVac").hidden && vcPend === null && !$("vcPaper").contains(document.activeElement)) renderVac();
  }, () => {}));
  uns.push(colCob.onSnapshot(x => { const n = {}; x.docs.forEach(y => { if (y.exists) n[y.id] = y.data(); }); cobs = n; renderFin(); }, () => {}));
  uns.push(colNfse.onSnapshot(x => {
    const n = {}; x.docs.forEach(y => { if (y.exists) n[y.id] = y.data(); });
    nfses = n;
    if (typeof window.renderNfses === "function") window.renderNfses();
    renderFin();
  }, () => {}));
  uns.push(fiscalRef.onSnapshot(x => {
    if (x.exists) fiscalCfg = { ...fiscalCfg, ...x.data() };
    if (typeof window.renderFiscalBanner === "function") window.renderFiscalBanner();
  }, () => {}));
  uns.push(colPr.onSnapshot(x => {
    const n = {}; x.docs.forEach(y => { if (y.exists) n[y.id] = y.data(); });
    const cur = prPend !== null && prPend !== "" ? pronts[prPend] : null, cc = prCSujo ? pronts._clinica : null;
    pronts = n;
    if (cur) pronts[prPend] = cur;
    if (cc) pronts._clinica = cc;
    if (!$("vPrL").hidden) renderPrL();
    if (!$("vPront").hidden && prPend === null && !$("prPages").contains(document.activeElement) && prA) renderPr();
  }, () => {}));
  uns.push(colWppTpl.onSnapshot(x => {
    const n = {}; x.docs.forEach(y => { if (y.exists) n[y.id] = y.data(); });
    wppTemplates = n;
    if (typeof window.renderWppTemplates === "function") window.renderWppTemplates();
  }, () => {}));
  uns.push(colWppLog.onSnapshot(x => {
    const n = {}; x.docs.forEach(y => { if (y.exists) n[y.id] = y.data(); });
    wppLogs = n;
    if (typeof render === "function") render();
    if (!$("vVac").hidden && typeof renderVac === "function") renderVac();
  }, () => {}));
}

// Sincronização em tempo real com Supabase (reflete agendamentos/confirmações feitos pelo WhatsApp)
let canalAgendaRealtime = null;
window.iniciarRealtimeAgendaSupabase = function (clinicId) {
  if (!window.supabaseClient || !clinicId || typeof window.supabaseClient.channel !== "function") return;
  if (canalAgendaRealtime) {
    try { window.supabaseClient.removeChannel(canalAgendaRealtime); } catch (e) {}
  }
  canalAgendaRealtime = window.supabaseClient
    .channel("agenda-wpp-realtime-" + clinicId)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "agendamentos",
        filter: "clinic_id=eq." + clinicId
      },
      payload => {
        const reg = payload.new;
        if (!reg || !reg.hora || !reg.data) return;
        const profId = reg.profissional_id || reg.prof;
        const k = key(profId, reg.data, reg.hora);
        if (payload.eventType === "DELETE") {
          delete marcados[k];
        } else {
          marcados[k] = {
            ...(marcados[k] || {}),
            id: reg.id,
            prof: profId,
            data: reg.data,
            hora: reg.hora,
            pacId: reg.paciente_id || marcados[k]?.pacId,
            procId: reg.procedimento_id || marcados[k]?.procId,
            slots: reg.duracao_blocos || marcados[k]?.slots || 1,
            status: reg.status
          };
        }
        if (typeof render === "function") render();
        if (typeof window.atualizaKpisHub === "function") window.atualizaKpisHub();
      }
    )
    .subscribe();
};
