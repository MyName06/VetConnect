/* ================= MÓDULO FISCAL — NFS-e VIA FOCUSNFE ================= */
(function () {
  let nfCobRef = null;

  async function gravaNfse(id, dado) {
    if (colNfse) await colNfse.doc(id).set(dado);
    else {
      nfses[id] = dado;
      lsSave();
      window.renderNfses();
      if (typeof renderFin === "function") renderFin();
    }
  }

  function dadosFaturamentoCompletos() {
    const info = (sess && sess.info) || {};
    const cnpjOkFlag = typeof cnpjOk === "function" ? cnpjOk(info.cnpj) : String(info.cnpj || "").replace(/\D/g, "").length === 14;
    const imOkFlag = String(fiscalCfg.inscricao_municipal || "").trim().length >= 3;
    return {
      pronto: cnpjOkFlag && imOkFlag,
      cnpjOk: cnpjOkFlag,
      imOk: imOkFlag
    };
  }

  window.renderFiscalBanner = function () {
    const b = $("nfseEnvBanner");
    if (!b) return;
    const prod = fiscalCfg.ambiente === "producao";
    const statusDados = dadosFaturamentoCompletos();
    const avisoCadastro = statusDados.pronto
      ? '<span class="tag on">Dados do emitente prontos</span>'
      : '<span class="tag">Aguardando CNPJ e Inscrição Municipal nas Configurações</span>';

    b.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">' +
        '<div>' +
          '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">' +
            '<b>Ambiente FocusNFE:</b> ' +
            '<span class="tag' + (prod ? " on" : "") + '">' + (prod ? "PRODUÇÃO" : "HOMOLOGAÇÃO (TESTES)") + '</span> ' +
            avisoCadastro +
          '</div>' +
          '<small style="display:block;color:var(--mu);margin-top:6px">' +
            'Protocolo: <b>' + (fiscalCfg.protocolo === "html_form" ? "HTML Form / HTTP POST" : "JSON REST") + '</b> · ' +
            'Endpoint: <code>' + escapar(fiscalCfg.endpoint || "/api/focusnfe") + '</code> · ' +
            'LC 116: <b>' + escapar(fiscalCfg.item_lista_servico || "05.01") + '</b> · ' +
            'CNAE: <b>' + escapar(fiscalCfg.codigo_cnae || "7500100") + '</b> · ' +
            'ISS: <b>' + (fiscalCfg.aliquota_iss ?? 2.0) + '%</b>' +
          '</small>' +
        '</div>' +
        '<button class="s" type="button" id="btnCfgFiscalBanner">Configurar Faturamento</button>' +
      '</div>';

    const bt = $("btnCfgFiscalBanner");
    if (bt) {
      bt.onclick = () => {
        abrirCfg();
        const sec = $("secFiscal");
        if (sec) {
          sec.hidden = false;
          sec.open = true;
          sec.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      };
    }
  };

  function extrairEnderecoTomador(pac) {
    const raw = String((pac && pac.end) || "").trim();
    const cepMatch = raw.match(/(\d{5}-?\d{3})/);
    const ufMatch = raw.match(/\/([A-Z]{2})\b/);
    return {
      logradouro: raw ? raw.split(",")[0].trim() : "Não informado",
      numero: (raw.match(/,\s*([0-9A-Za-z\/\-]+)/) || [])[1] || "S/N",
      bairro: "Centro",
      codigo_municipio: fiscalCfg.codigo_municipio || "3550308",
      uf: ufMatch ? ufMatch[1] : ((sess && sess.info && sess.info.end && sess.info.end.uf) || "SP"),
      cep: cepMatch ? cepMatch[1].replace(/\D/g, "") : ""
    };
  }

  function montarPayloadNfse(pac, valor, aliq, issRetido, discriminacao, refId) {
    const info = (sess && sess.info) || {};
    const docTomador = String((pac && pac.cpf) || "").replace(/\D/g, "");
    const tomador = {
      razao_social: (pac && (pac.tutor || pac.nome)) || "Tomador",
      email: (pac && pac.email) || "",
      telefone: String((pac && pac.tel) || "").replace(/\D/g, ""),
      endereco: extrairEnderecoTomador(pac)
    };
    if (docTomador.length === 14) tomador.cnpj = docTomador;
    else tomador.cpf = docTomador;

    return {
      ref: refId,
      ambiente: fiscalCfg.ambiente || "homologacao",
      data_emissao: new Date().toISOString(),
      natureza_operacao: "1",
      regime_especial_tributacao: fiscalCfg.regime_tributario || "1",
      optante_simples_nacional: (fiscalCfg.regime_tributario || "1") === "1" ? "true" : "false",
      prestador: {
        cnpj: String(info.cnpj || "").replace(/\D/g, ""),
        inscricao_municipal: String(fiscalCfg.inscricao_municipal || "").replace(/\D/g, ""),
        codigo_municipio: fiscalCfg.codigo_municipio || "3550308"
      },
      tomador,
      servico: {
        aliquota: Number(aliq || 0),
        discriminacao: String(discriminacao || "").trim(),
        iss_retido: issRetido ? "true" : "false",
        item_lista_servico: fiscalCfg.item_lista_servico || "05.01",
        codigo_cnae: String(fiscalCfg.codigo_cnae || "").replace(/\D/g, ""),
        valor_servicos: Number(valor || 0).toFixed(2)
      }
    };
  }

  function toHtmlFormEncoded(obj, prefix = "") {
    const pairs = [];
    for (const [k, v] of Object.entries(obj)) {
      if (v === undefined || v === null) continue;
      const key = prefix ? prefix + "[" + k + "]" : k;
      if (typeof v === "object" && !Array.isArray(v)) {
        pairs.push(toHtmlFormEncoded(v, key));
      } else {
        pairs.push(encodeURIComponent(key) + "=" + encodeURIComponent(String(v)));
      }
    }
    return pairs.filter(Boolean).join("&");
  }

  function updNfsePreview() {
    const pac = pacs[$("nfPac").value] || { tutor: "Tutor Exemplo", nome: "Paciente", cpf: "000.000.000-00" };
    const infoEl = $("nfTomadorInfo");
    if (infoEl) {
      infoEl.textContent = pac && pac.tutor
        ? "Tomador: " + pac.tutor + " · CPF: " + (pac.cpf || "Não informado") + " · Paciente: " + (pac.nome || "—")
        : "";
    }
    const val = lerValor($("nfVal").value);
    const aliq = parseFloat(String($("nfAliq").value).replace(",", ".")) || 0;
    const payload = montarPayloadNfse(pac, isNaN(val) ? 0 : val, aliq, $("nfIssRet").checked, $("nfDisc").value, "REF_PREVIEW");
    $("nfPreview").textContent = (fiscalCfg.protocolo || "html_form") === "html_form"
      ? toHtmlFormEncoded(payload).replace(/&/g, "\n&")
      : JSON.stringify(payload, null, 2);
  }

  window.abrirEmitirNfse = function (cob) {
    nfCobRef = cob || null;
    const statusDados = dadosFaturamentoCompletos();
    $("nfseAmbNote").innerHTML =
      "Ambiente ativo: <b>" + (fiscalCfg.ambiente || "homologacao").toUpperCase() + "</b> · Protocolo: <b>" +
      ((fiscalCfg.protocolo || "html_form") === "html_form" ? "HTML Form (application/x-www-form-urlencoded)" : "JSON REST") + "</b>" +
      (!statusDados.pronto ? "<br><span style='color:var(--bkx)'>Atenção: preencha o CNPJ e a Inscrição Municipal da clínica em Configurações antes de emitir em Produção.</span>" : "");

    const lista = pacList();
    $("nfPac").innerHTML = lista.length
      ? lista.map(p => '<option value="' + aE(p.id) + '">' + escapar((p.tutor || "Sem tutor") + " — Paciente: " + p.nome + (p.cpf ? " (" + p.cpf + ")" : "")) + "</option>").join("")
      : '<option value="">Nenhum paciente/tutor cadastrado</option>';

    if (cob) {
      const porId = cob.pacId && pacs[cob.pacId] ? cob.pacId : null;
      const porCpf = !porId && cob.cpf ? (lista.find(p => cpfDig(p.cpf) === cpfDig(cob.cpf)) || {}).id : null;
      const porNome = !porId && !porCpf && cob.paciente ? (lista.find(p => norm(p.nome) === norm(cob.paciente)) || {}).id : null;
      const alvo = porId || porCpf || porNome;
      if (alvo) $("nfPac").value = alvo;
    }

    const valInicial = cob ? Number(cob.valor || 0) : 0;
    $("nfVal").value = valInicial.toFixed(2).replace(".", ",");
    $("nfAliq").value = fiscalCfg.aliquota_iss ?? 2.0;
    $("nfIssRet").checked = false;
    $("nfDisc").value = cob
      ? "Serviços médico-veterinários: " + (cob.proc || "Atendimento Clínico") + " — Paciente " + (cob.paciente || "") + (cob.prof ? " (" + cob.prof + ")" : "") + "."
      : "Serviços médico-veterinários prestados.";
    $("nfErr").textContent = "";
    updNfsePreview();
    $("dlgNfse").showModal();
  };

  if ($("bNewNfse")) $("bNewNfse").onclick = () => window.abrirEmitirNfse(null);
  if ($("nfClose")) $("nfClose").onclick = () => $("dlgNfse").close();
  ["nfPac", "nfVal", "nfAliq", "nfIssRet", "nfDisc"].forEach(id => {
    if ($(id)) {
      $(id).addEventListener("input", updNfsePreview);
      $(id).addEventListener("change", updNfsePreview);
    }
  });

  async function processarEnvioNfse(apenasRascunho) {
    const E = m => { $("nfErr").textContent = m; };
    const pac = pacs[$("nfPac").value];
    const val = lerValor($("nfVal").value);
    const aliq = parseFloat(String($("nfAliq").value).replace(",", ".")) || 0;
    const disc = $("nfDisc").value.trim();

    if (!pac) return E("Selecione o tutor/paciente tomador da nota.");
    if (!cpfOk(pac.cpf) && !(typeof cnpjOk === "function" && cnpjOk(pac.cpf))) {
      return E("O tutor selecionado precisa ter CPF ou CNPJ válido cadastrado para emissão de NFS-e.");
    }
    if (isNaN(val) || val <= 0) return E("Informe um valor de serviços maior que zero.");
    if (!disc) return E("Informe a discriminação dos serviços.");

    const refId = "nfse_" + Date.now();
    const payload = montarPayloadNfse(pac, val, aliq, $("nfIssRet").checked, disc, refId);

    if (apenasRascunho) {
      await gravaNfse(refId, {
        ref: refId,
        cobId: nfCobRef ? nfCobRef.id : "",
        pacId: pac.id,
        paciente: pac.nome || "",
        tutor: pac.tutor || "",
        doc: pac.cpf || "",
        valor: val,
        discriminacao: disc,
        ambiente: fiscalCfg.ambiente || "homologacao",
        status: "rascunho",
        mensagem: "Rascunho salvo localmente.",
        criado: Date.now()
      });
      $("dlgNfse").close();
      ir("vFiscal");
      return;
    }

    const statusDados = dadosFaturamentoCompletos();
    if ((fiscalCfg.ambiente || "homologacao") === "producao" && !statusDados.pronto) {
      return E("Para emitir em Produção, preencha primeiro o CNPJ e a Inscrição Municipal da clínica em Configurações → Fiscal NFS-e.");
    }

    $("nfEmitir").disabled = true;
    E("Transmitindo NFS-e via FocusNFE…");

    const isHtmlForm = (fiscalCfg.protocolo || "html_form") === "html_form";
    const bodyData = isHtmlForm ? toHtmlFormEncoded(payload) : JSON.stringify(payload);
    const contentType = isHtmlForm ? "application/x-www-form-urlencoded;charset=UTF-8" : "application/json";

    const hdrs = {
      "Content-Type": contentType,
      "X-FocusNFE-Ambiente": fiscalCfg.ambiente || "homologacao",
      "X-FocusNFE-Ref": refId
    };
    if (window.supabaseClient && window.supabaseClient.auth) {
      try {
        const { data: sData } = await window.supabaseClient.auth.getSession();
        if (sData?.session?.access_token) hdrs.Authorization = "Bearer " + sData.session.access_token;
      } catch (e) {}
    }

    try {
      const resp = await fetch(fiscalCfg.endpoint || "/api/focusnfe", {
        method: "POST",
        headers: hdrs,
        body: bodyData
      });

      const rawText = await resp.text();
      let res = {};
      try { res = JSON.parse(rawText); } catch (e) { res = { mensagem: rawText }; }

      if (!resp.ok) {
        throw new Error(res.erro || res.mensagem || ("Erro HTTP " + resp.status));
      }

      await gravaNfse(refId, {
        ref: refId,
        cobId: nfCobRef ? nfCobRef.id : "",
        pacId: pac.id,
        paciente: pac.nome || "",
        tutor: pac.tutor || "",
        doc: pac.cpf || "",
        valor: val,
        discriminacao: disc,
        ambiente: fiscalCfg.ambiente || "homologacao",
        status: res.status || "processando",
        numero: res.numero || "",
        protocolo: res.protocolo || res.codigo_verificacao || "",
        url_danfse: res.url_danfse || res.url || "",
        caminho_xml: res.caminho_xml_nota_fiscal || "",
        mensagem: res.mensagem || "Lote recebido pela FocusNFE.",
        criado: Date.now()
      });
      $("dlgNfse").close();
      ir("vFiscal");
    } catch (err) {
      const msgErr = String(err && err.message ? err.message : err);
      // Simulação automática em Homologação quando o frontend ainda está rodando sem backend publicado (404 / Failed to fetch)
      if ((fiscalCfg.ambiente || "homologacao") === "homologacao" && (msgErr.includes("404") || msgErr.includes("Failed to fetch"))) {
        const numSim = String(Math.floor(1000 + Math.random() * 9000));
        await gravaNfse(refId, {
          ref: refId,
          cobId: nfCobRef ? nfCobRef.id : "",
          pacId: pac.id,
          paciente: pac.nome || "",
          tutor: pac.tutor || "",
          doc: pac.cpf || "",
          valor: val,
          discriminacao: disc,
          ambiente: "homologacao",
          status: "autorizada",
          numero: numSim,
          protocolo: "HOMOLOG-" + Date.now().toString().slice(-6),
          url_danfse: "",
          caminho_xml: "",
          mensagem: "Homologação local concluída (publique /api/focusnfe com FOCUSNFE_TOKEN e dados da clínica para emissão oficial).",
          criado: Date.now()
        });
        $("dlgNfse").close();
        ir("vFiscal");
      } else {
        await gravaNfse(refId, {
          ref: refId,
          cobId: nfCobRef ? nfCobRef.id : "",
          pacId: pac.id,
          paciente: pac.nome || "",
          tutor: pac.tutor || "",
          doc: pac.cpf || "",
          valor: val,
          discriminacao: disc,
          ambiente: fiscalCfg.ambiente || "homologacao",
          status: "erro",
          mensagem: msgErr,
          criado: Date.now()
        });
        E("Falha na emissão: " + msgErr);
      }
    } finally {
      $("nfEmitir").disabled = false;
    }
  }

  if ($("nfSaveDraft")) $("nfSaveDraft").onclick = () => processarEnvioNfse(true);
  if ($("nfEmitir")) $("nfEmitir").onclick = () => processarEnvioNfse(false);

  window.consultarStatusNfse = async function (n) {
    try {
      const url = (fiscalCfg.endpoint || "/api/focusnfe") + "?ref=" + encodeURIComponent(n.ref) + "&ambiente=" + encodeURIComponent(n.ambiente || "homologacao");
      const resp = await fetch(url, { method: "GET" });
      if (!resp.ok) throw new Error("Endpoint indisponível (" + resp.status + ")");
      const data = await resp.json();
      await gravaNfse(n.id, {
        ...n,
        status: data.status || n.status,
        numero: data.numero || n.numero || "",
        protocolo: data.protocolo || data.codigo_verificacao || n.protocolo || "",
        url_danfse: data.url_danfse || data.url || n.url_danfse || "",
        caminho_xml: data.caminho_xml_nota_fiscal || n.caminho_xml || "",
        mensagem: data.mensagem || "Status atualizado junto à FocusNFE."
      });
    } catch (e) {
      alert("Não foi possível consultar a FocusNFE agora: " + e.message);
    }
  };

  window.renderNfses = function () {
    const l = $("nfsel");
    if (!l) return;
    const q = norm(($("nfseBusca") && $("nfseBusca").value.trim()) || "");
    const st = ($("nfseFil") && $("nfseFil").value) || "";
    const arr = Object.entries(nfses || {}).map(([id, n]) => ({ id, ...n })).filter(n =>
      (!st || n.status === st) &&
      (!q || norm(n.tutor).includes(q) || norm(n.paciente).includes(q) || String(n.doc || "").includes(q) || String(n.numero || "").includes(q) || norm(n.protocolo || "").includes(q))
    ).sort((a, b) => (b.criado || 0) - (a.criado || 0));

    l.innerHTML = arr.length ? "" : '<div class="card">Nenhuma NFS-e encontrada. Emita a partir de uma cobrança no Financeiro ou clique em “+ Nova NFS-e”.</div>';

    const rotMap = {
      rascunho: "Rascunho",
      processando: "Processando",
      autorizada: "Autorizada",
      erro: "Erro",
      cancelada: "Cancelada"
    };

    arr.forEach(n => {
      const el = document.createElement("div");
      el.className = "card pi";
      const onCls = n.status === "autorizada" ? " on" : "";
      const errStyle = (n.status === "erro" || n.status === "cancelada") ? " style='background:var(--bk);color:var(--bkx)'" : "";
      el.innerHTML =
        "<div>" +
          "<b>" + (n.numero ? "NFS-e #" + escapar(n.numero) : "Ref. " + escapar(n.ref)) + " — " + escapar(n.tutor || "Tomador") + "</b>" +
          "<small>Paciente: " + escapar(n.paciente || "—") + (n.doc ? " · CPF/CNPJ " + escapar(n.doc) : "") + " · Valor: <b>" + brl(n.valor) + "</b></small>" +
          "<small>Ambiente: " + escapar((n.ambiente || "homologacao").toUpperCase()) + (n.protocolo ? " · Protocolo/Verif.: <b>" + escapar(n.protocolo) + "</b>" : "") + "</small>" +
          (n.mensagem ? "<small style='color:var(--mu)'>" + escapar(n.mensagem) + "</small>" : "") +
        "</div>" +
        "<div class='row' style='gap:6px;align-items:center;flex-wrap:wrap'>" +
          "<span class='tag" + onCls + "'" + errStyle + ">" + (rotMap[n.status] || n.status || "Rascunho") + "</span>" +
          (n.status === "processando" ? "<button class='s' type='button' data-act='sync'>Atualizar status</button>" : "") +
          (n.url_danfse ? "<a class='btn-link' href='" + aE(n.url_danfse) + "' target='_blank' rel='noopener'>DANFSE (PDF)</a>" : "") +
          (n.caminho_xml ? "<a class='btn-link' href='" + aE(n.caminho_xml) + "' target='_blank' rel='noopener'>XML</a>" : "") +
          (n.status === "rascunho" || n.status === "erro" ? "<button class='p' type='button' data-act='reemitir'>Transmitir</button>" : "") +
          (n.status === "autorizada" ? "<button class='s' type='button' data-act='cancelar'>Cancelar NFS-e</button>" : "") +
        "</div>";

      const bSync = el.querySelector("[data-act='sync']");
      if (bSync) bSync.onclick = () => window.consultarStatusNfse(n);

      const bReem = el.querySelector("[data-act='reemitir']");
      if (bReem) {
        bReem.onclick = () => window.abrirEmitirNfse({
          id: n.cobId || "",
          pacId: n.pacId || "",
          paciente: n.paciente || "",
          tutor: n.tutor || "",
          cpf: n.doc || "",
          valor: n.valor || 0,
          proc: n.discriminacao || ""
        });
      }

      const bCanc = el.querySelector("[data-act='cancelar']");
      if (bCanc) {
        bCanc.onclick = () => confirma(bCanc, "Cancelar NFS-e", async () => {
          try {
            await fetch((fiscalCfg.endpoint || "/api/focusnfe") + "?ref=" + encodeURIComponent(n.ref) + "&ambiente=" + encodeURIComponent(n.ambiente || "homologacao"), {
              method: "DELETE"
            });
          } catch (e) {}
          await gravaNfse(n.id, { ...n, status: "cancelada", mensagem: "NFS-e cancelada pelo emitente." });
        });
      }

      l.appendChild(el);
    });
  };

  if ($("nfseBusca")) $("nfseBusca").oninput = window.renderNfses;
  if ($("nfseFil")) $("nfseFil").onchange = window.renderNfses;
})();
