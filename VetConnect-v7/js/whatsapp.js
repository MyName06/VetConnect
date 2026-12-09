/* ================= MÓDULO WHATSAPP (CONFIGURAÇÕES, DISPARO MANUAL, SELOS E WEBHOOK) ================= */
(function () {
  const MODELOS_PADRAO = {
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

  function aplicarVariaveisWpp(texto, ctx) {
    return String(texto || "")
      .replaceAll("{tutor}", ctx.tutor || "")
      .replaceAll("{paciente}", ctx.paciente || "")
      .replaceAll("{data}", ctx.data || "")
      .replaceAll("{hora}", ctx.hora || "")
      .replaceAll("{profissional}", ctx.profissional || "")
      .replaceAll("{vacina}", ctx.vacina || "")
      .replaceAll("{clinica}", ctx.clinica || (sess && sess.neg) || "VetConnect");
  }

  window.wppGetLog = function (tipo, referenciaId) {
    if (!referenciaId) return null;
    const direct = wppLogs[tipo + "_" + referenciaId];
    if (direct) return direct;
    const matches = Object.values(wppLogs)
      .filter(l => l && l.tipo_referencia === tipo && l.referencia_id === referenciaId)
      .sort((a, b) => String(b.enviado_em || "").localeCompare(String(a.enviado_em || "")));
    return matches[0] || null;
  };

  window.renderSeloWhatsapp = function (log) {
    if (!log || !log.enviado_em) return "";
    const dt = new Date(log.enviado_em);
    if (isNaN(dt.getTime())) return "";
    const dFmt = dt.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
    const hFmt = dt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    return '<span class="badge-wpp-enviado" title="Último disparo em ' + dFmt + " às " + hFmt + '">✓ WhatsApp enviado em ' + dFmt + "</span>";
  };


  // ---- Configurações: Conexão Multi-Tenant Meta Cloud API ----
  async function getAuthHeadersWpp() {
    const hdrs = { "Content-Type": "application/json" };
    if (window.supabaseClient && window.supabaseClient.auth) {
      const { data: sData } = await window.supabaseClient.auth.getSession();
      if (sData?.session?.access_token) {
        hdrs.Authorization = "Bearer " + sData.session.access_token;
      }
    }
    return hdrs;
  }

  window.initMetaConfigUI = async function () {
    const badge = $("metaConnBadge");
    const urlEl = $("metaWebhookUrl");
    if (!badge) return;

    if (urlEl && typeof location !== "undefined" && location.origin && location.origin !== "null") {
      urlEl.textContent = location.origin + "/api/whatsapp-webhook";
    }

    $("metaCfgErr").textContent = "";
    $("metaCfgOk").textContent = "";

    try {
      const hdrs = await getAuthHeadersWpp();
      if (!hdrs.Authorization) {
        badge.textContent = "Modo local (sem sessão Supabase)";
        badge.className = "tag";
        return;
      }
      const resp = await fetch("/api/whatsapp-config", { headers: hdrs });
      if (!resp.ok) {
        badge.textContent = "Não configurado";
        badge.className = "tag";
        return;
      }
      const info = await resp.json();
      if (info.conectado) {
        badge.textContent = "Conectado" + (info.numero_exibicao ? " · " + info.numero_exibicao : "");
        badge.className = "tag on";
        $("metaPhoneId").value = info.phone_number_id || "";
        $("metaNumeroExib").value = info.numero_exibicao || "";
        $("metaToken").placeholder = "•••••••••••• (salvo no servidor — preencha apenas para trocar)";
        if (info.tem_app_secret) {
          $("metaAppSecret").placeholder = "•••••••••••• (salvo no servidor)";
        }
        $("btnDesconectarMeta").hidden = false;
      } else {
        badge.textContent = "Não configurado";
        badge.className = "tag";
        $("btnDesconectarMeta").hidden = true;
      }
    } catch (e) {
      badge.textContent = "Offline / Local";
      badge.className = "tag";
    }
  };

  if ($("btnCopiarWebhook")) {
    $("btnCopiarWebhook").onclick = async () => {
      const txt = $("metaWebhookUrl")?.textContent || "";
      try {
        await navigator.clipboard.writeText(txt);
        $("metaCfgOk").textContent = "URL do Webhook copiada para a área de transferência!";
        setTimeout(() => { if ($("metaCfgOk")) $("metaCfgOk").textContent = ""; }, 3000);
      } catch (e) {}
    };
  }

  if ($("btnSalvarMeta")) {
    $("btnSalvarMeta").onclick = async () => {
      const bt = $("btnSalvarMeta");
      $("metaCfgErr").textContent = "";
      $("metaCfgOk").textContent = "";

      const phone_number_id = $("metaPhoneId").value.trim();
      const access_token = $("metaToken").value.trim();
      const app_secret = $("metaAppSecret").value.trim();
      const numero_exibicao = $("metaNumeroExib").value.trim();

      if (!phone_number_id) {
        $("metaCfgErr").textContent = "Informe o Phone Number ID da clínica.";
        return;
      }

      const hdrs = await getAuthHeadersWpp();
      if (!hdrs.Authorization) {
        $("metaCfgErr").textContent = "Conecte o projeto ao Supabase Auth para salvar credenciais da API Meta no servidor.";
        return;
      }

      bt.disabled = true;
      bt.textContent = "Validando na Meta…";
      try {
        const resp = await fetch("/api/whatsapp-config", {
          method: "POST",
          headers: hdrs,
          body: JSON.stringify({ phone_number_id, access_token, app_secret, numero_exibicao })
        });
        const data = await resp.json();
        if (!resp.ok) {
          $("metaCfgErr").textContent = data.error || "Falha ao validar conexão com a Meta.";
          return;
        }
        $("metaToken").value = "";
        $("metaAppSecret").value = "";
        $("metaCfgOk").textContent = "Conexão com a WhatsApp Cloud API validada e salva com segurança!";
        await window.initMetaConfigUI();
      } catch (e) {
        $("metaCfgErr").textContent = "Erro de rede ao conectar com /api/whatsapp-config.";
      } finally {
        bt.disabled = false;
        bt.textContent = "Salvar e Testar Conexão";
      }
    };
  }

  if ($("btnDesconectarMeta")) {
    $("btnDesconectarMeta").onclick = () => confirma($("btnDesconectarMeta"), "Desconectar número", async () => {
      const hdrs = await getAuthHeadersWpp();
      if (!hdrs.Authorization) return;
      await fetch("/api/whatsapp-config", { method: "DELETE", headers: hdrs });
      $("metaPhoneId").value = "";
      $("metaToken").value = "";
      $("metaAppSecret").value = "";
      $("metaNumeroExib").value = "";
      $("metaCfgOk").textContent = "Número desconectado.";
      await window.initMetaConfigUI();
    });
  }

  // ---- Configurações: Modelos de Mensagens ----
  window.initWhatsappTemplates = async function () {
    if (!Object.keys(wppTemplates).length) {
      wppTemplates = JSON.parse(JSON.stringify(MODELOS_PADRAO));
      if (colWppTpl) {
        for (const [id, tpl] of Object.entries(wppTemplates)) {
          try { await colWppTpl.doc(id).set(tpl); } catch (e) {}
        }
      } else {
        lsSave();
      }
    }
    window.renderWppTemplates();
  };

  function atualizarPreviewTpl() {
    const prev = $("tplPreview");
    const txt = $("tplTexto");
    if (!prev || !txt) return;
    prev.textContent = aplicarVariaveisWpp(txt.value, {
      tutor: "Mariana Silva",
      paciente: "Thor",
      data: "30/11/2026",
      hora: "14:30",
      profissional: "Dra. Ana Paula",
      vacina: "V10 Polivalente",
      clinica: (sess && sess.neg) || "VetConnect"
    });
  }

  window.renderWppTemplates = function () {
    const lista = $("listaTemplatesWpp");
    if (!lista) return;
    const arr = Object.entries(wppTemplates).map(([id, t]) => ({ id, ...t }));
    if (!arr.length) {
      lista.innerHTML = '<div class="note">Nenhum modelo configurado. Clique em “+ Novo tipo de mensagem”.</div>';
      return;
    }
    const catRot = {
      confirmacao_consulta: "Confirmação de Consulta",
      reforco_vacina: "Reforço de Vacina",
      personalizada: "Personalizada / Manual"
    };
    lista.innerHTML = arr.map(t => `
      <div class="wpp-tpl-card">
        <div style="flex:1;min-width:220px">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
            <b>${escapar(t.nome)}</b>
            <span class="tag">${escapar(catRot[t.categoria] || t.categoria)}</span>
            ${t.categoria !== "personalizada" ? '<span class="tag">' + (t.dias_antecedencia || 0) + " dia(s) antes</span>" : ""}
          </div>
          <p>${escapar(t.texto)}</p>
        </div>
        <div class="row" style="gap:8px;align-items:center">
          <label style="display:flex;align-items:center;gap:5px;font-size:13px;cursor:pointer">
            <input type="checkbox" class="wpp-tpl-chk" data-id="${aE(t.id)}" style="width:auto;margin:0" ${t.ativo ? "checked" : ""}>
            Ativo
          </label>
          <button type="button" class="s wpp-tpl-edit" data-id="${aE(t.id)}">Editar</button>
          <button type="button" class="s wpp-tpl-del" data-id="${aE(t.id)}">Excluir</button>
        </div>
      </div>
    `).join("");

    lista.querySelectorAll(".wpp-tpl-chk").forEach(chk => {
      chk.onchange = async e => {
        const id = e.target.dataset.id;
        if (!wppTemplates[id]) return;
        wppTemplates[id].ativo = e.target.checked;
        if (colWppTpl) await colWppTpl.doc(id).set(wppTemplates[id]);
        else lsSave();
      };
    });

    lista.querySelectorAll(".wpp-tpl-edit").forEach(btn => {
      btn.onclick = () => {
        const id = btn.dataset.id;
        const t = wppTemplates[id];
        if (!t) return;
        $("modalTplWppTit").textContent = "Editar modelo de mensagem";
        $("tplId").value = id;
        $("tplNome").value = t.nome || "";
        $("tplCat").value = t.categoria || "confirmacao_consulta";
        $("tplDias").value = t.dias_antecedencia != null ? t.dias_antecedencia : 1;
        $("tplTexto").value = t.texto || "";
        $("tplErr").textContent = "";
        atualizarPreviewTpl();
        $("boxTplWpp").hidden = false;
      };
    });

    lista.querySelectorAll(".wpp-tpl-del").forEach(btn => {
      btn.onclick = () => confirma(btn, "Excluir", async () => {
        const id = btn.dataset.id;
        if (colWppTpl) await colWppTpl.doc(id).delete();
        else { delete wppTemplates[id]; lsSave(); window.renderWppTemplates(); }
      });
    });
  };

  if ($("btnNovoTplWpp")) {
    $("btnNovoTplWpp").onclick = () => {
      $("tplId").value = "";
      $("tplNome").value = "";
      $("tplCat").value = "confirmacao_consulta";
      $("tplDias").value = 1;
      $("tplTexto").value = "";
      $("tplErr").textContent = "";
      $("modalTplWppTit").textContent = "Novo tipo de mensagem padrão";
      atualizarPreviewTpl();
      $("boxTplWpp").hidden = false;
      $("tplNome").focus();
    };
  }

  if ($("btnCancelarTplWpp")) {
    $("btnCancelarTplWpp").onclick = () => { $("boxTplWpp").hidden = true; };
  }

  document.querySelectorAll("#vCfg .chip-var").forEach(chip => {
    chip.onclick = () => {
      const ta = $("tplTexto");
      const v = chip.dataset.var;
      const st = ta.selectionStart || 0;
      const en = ta.selectionEnd || 0;
      ta.value = ta.value.slice(0, st) + v + ta.value.slice(en);
      ta.focus();
      ta.selectionStart = ta.selectionEnd = st + v.length;
      atualizarPreviewTpl();
    };
  });

  if ($("tplTexto")) $("tplTexto").oninput = atualizarPreviewTpl;

  if ($("btnSalvarTplWpp")) {
    $("btnSalvarTplWpp").onclick = async () => {
      const nome = $("tplNome").value.trim();
      const cat = $("tplCat").value;
      const dias = Math.max(0, Math.min(60, parseInt($("tplDias").value || "0", 10)));
      const texto = $("tplTexto").value.trim();
      if (nome.length < 2) { $("tplErr").textContent = "Informe o nome do modelo."; return; }
      if (texto.length < 5) { $("tplErr").textContent = "Digite o texto da mensagem."; return; }

      const id = $("tplId").value || ("tpl_" + Date.now());
      const existente = wppTemplates[id];
      const payload = {
        nome,
        categoria: cat,
        dias_antecedencia: dias,
        texto,
        ativo: existente ? existente.ativo !== false : true,
        updated_at: new Date().toISOString()
      };

      try {
        if (colWppTpl) await colWppTpl.doc(id).set(payload);
        else { wppTemplates[id] = payload; lsSave(); window.renderWppTemplates(); }
        $("boxTplWpp").hidden = true;
      } catch (e) {
        $("tplErr").textContent = "Não foi possível salvar o modelo.";
      }
    };
  }

  // ---- Modal Global de Confirmação de Envio Manual ----
  let wppModalCtx = null;

  window.abrirModalWhatsapp = function ({ tipo, referenciaId, contexto, onEnviado }) {
    if (!Object.keys(wppTemplates).length) {
      wppTemplates = JSON.parse(JSON.stringify(MODELOS_PADRAO));
    }
    wppModalCtx = { tipo, referenciaId, contexto, onEnviado };
    const catAlvo = tipo === "agendamento" ? "confirmacao_consulta" : "reforco_vacina";
    const ativos = Object.entries(wppTemplates)
      .map(([id, t]) => ({ id, ...t }))
      .filter(t => t.ativo !== false)
      .sort((a, b) => (a.categoria === catAlvo ? -1 : b.categoria === catAlvo ? 1 : 0));

    const sel = $("wppSelectModelo");
    sel.innerHTML = ativos.length
      ? ativos.map(m => '<option value="' + aE(m.id) + '">' + escapar(m.nome) + "</option>").join("")
      : '<option value="">Mensagem personalizada</option>';

    $("wppDestino").value = (contexto.tutor || "Tutor") + " (" + (contexto.telefone || "Sem telefone cadastrado") + ")";
    $("wppTelRaw").value = contexto.telefone || "";
    $("wppErr").textContent = "";

    const primeiro = ativos[0];
    $("wppMsgFinal").value = primeiro
      ? aplicarVariaveisWpp(primeiro.texto, contexto)
      : aplicarVariaveisWpp("Olá, {tutor}! Mensagem da clínica {clinica} sobre {paciente}.", contexto);

    sel.onchange = () => {
      const m = ativos.find(x => x.id === sel.value);
      if (m) $("wppMsgFinal").value = aplicarVariaveisWpp(m.texto, contexto);
    };

    $("dlgWppConfirm").showModal();
  };

  if ($("btnFecharWppModal")) {
    $("btnFecharWppModal").onclick = () => $("dlgWppConfirm").close();
  }

  if ($("btnEnviarWppModal")) {
    $("btnEnviarWppModal").onclick = async () => {
      const tel = $("wppTelRaw").value.trim();
      const msg = $("wppMsgFinal").value.trim();
      const dig = tel.replace(/\D/g, "");
      if (dig.length < 8) {
        $("wppErr").textContent = "Este tutor não possui telefone/WhatsApp válido cadastrado.";
        return;
      }
      if (!msg) {
        $("wppErr").textContent = "Digite a mensagem antes de enviar.";
        return;
      }

      const bt = $("btnEnviarWppModal");
      bt.disabled = true;
      bt.textContent = "Enviando…";
      $("wppErr").textContent = "";

      const { tipo, referenciaId, onEnviado } = wppModalCtx || {};
      const tplId = $("wppSelectModelo").value || "manual";
      const logId = tipo + "_" + referenciaId;
      const logEntry = {
        referencia_id: referenciaId,
        tipo_referencia: tipo,
        template_id: tplId,
        telefone: tel,
        mensagem_enviada: msg,
        status: "enviado",
        enviado_em: new Date().toISOString()
      };

      try {
        // Tenta acionar a rota serverless /api/whatsapp-send-manual quando hospedado na Vercel/Supabase
        let apiOk = false;
        try {
          const hdrs = { "Content-Type": "application/json" };
          if (window.supabaseClient && window.supabaseClient.auth) {
            const { data: sData } = await window.supabaseClient.auth.getSession();
            if (sData?.session?.access_token) hdrs.Authorization = "Bearer " + sData.session.access_token;
          }
          const resp = await fetch("/api/whatsapp-send-manual", {
            method: "POST",
            headers: hdrs,
            body: JSON.stringify({
              template_id: tplId,
              referencia_id: referenciaId,
              tipo_referencia: tipo,
              telefone: tel,
              mensagem: msg
            })
          });
          if (resp.ok) apiOk = true;
        } catch (netErr) {
          // Fallback local / abertura via WhatsApp Web se estiver offline sem backend
        }

        if (colWppLog) await colWppLog.doc(logId).set(logEntry);
        else { wppLogs[logId] = logEntry; lsSave(); }

        if (!apiOk) {
          const url = waUrl(tel, msg);
          if (url) window.open(url, "_blank", "noopener");
        }

        $("dlgWppConfirm").close();
        if (typeof onEnviado === "function") onEnviado(logEntry);
        if (typeof render === "function") render();
        if (!$("vVac").hidden && typeof renderVac === "function") renderVac();
      } catch (e) {
        $("wppErr").textContent = "Erro ao registrar envio. Tente novamente.";
      } finally {
        bt.disabled = false;
        bt.textContent = "Confirmar e Enviar";
      }
    };
  }
})();
