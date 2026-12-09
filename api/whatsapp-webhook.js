import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import {
  obterCredenciaisMetaPorPhoneNumberId,
  normalizarTelefoneLocal,
  enviarTextoMeta,
  enviarBotoesMeta,
  enviarListaMeta
} from './_lib/meta-client.js';
import {
  calcularHorariosLivres,
  formatarDataBR,
  formatarDataCompletaBR,
  nSlots
} from './_lib/disponibilidade.js';

const supabaseAdmin = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const VERIFY_TOKEN = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
const SESSAO_TTL_MS = 30 * 60 * 1000; // 30 minutos

function verificarAssinaturaMeta(req, appSecret) {
  const secret = appSecret || process.env.WHATSAPP_APP_SECRET;
  if (!secret) return true;
  const sigHeader = String(req.headers['x-hub-signature-256'] || '');
  if (!sigHeader.startsWith('sha256=')) return false;
  const rawBody = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
  const esperado = 'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(sigHeader);
  const b = Buffer.from(esperado);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function interpretarConfirmacaoTexto(texto) {
  const limpo = String(texto || '')
    .trim()
    .slice(0, 40)
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (['SIM', 'S', 'CONFIRMO', 'CONFIRMADO', 'OK', 'VOU SIM'].includes(limpo)) {
    return 'confirmado';
  }
  if (['NAO', 'N', 'CANCELAR', 'CANCELA', 'DESMARCAR'].includes(limpo)) {
    return 'cancelado';
  }
  return null;
}

function extrairEntradaUsuario(msg) {
  if (msg.type === 'text') {
    return {
      tipo: 'text',
      texto: String(msg.text?.body || '').trim().slice(0, 500),
      actionId: null
    };
  }
  if (msg.type === 'interactive') {
    if (msg.interactive?.type === 'button_reply') {
      return {
        tipo: 'button',
        texto: String(msg.interactive.button_reply?.title || '').trim(),
        actionId: String(msg.interactive.button_reply?.id || '').trim()
      };
    }
    if (msg.interactive?.type === 'list_reply') {
      return {
        tipo: 'list',
        texto: String(msg.interactive.list_reply?.title || '').trim(),
        actionId: String(msg.interactive.list_reply?.id || '').trim()
      };
    }
  }
  return null;
}

async function salvarSessao(clinicId, telefone, etapa, contexto) {
  await supabaseAdmin
    .from('whatsapp_sessoes')
    .upsert(
      {
        clinic_id: clinicId,
        telefone,
        etapa,
        contexto: contexto || {},
        updated_at: new Date().toISOString()
      },
      { onConflict: 'clinic_id,telefone' }
    );
}

async function obterHorarioProfissionalOuClinica(clinicId, profObj) {
  if (profObj && profObj.usa_empresa === false && profObj.grade_horarios) {
    return profObj.grade_horarios;
  }
  const { data: clinica } = await supabaseAdmin
    .from('clinics')
    .select('horario_funcionamento')
    .eq('id', clinicId)
    .maybeSingle();
  return clinica?.horario_funcionamento || null;
}

async function avancarParaProcedimento({ creds, telefoneTutor, contexto }) {
  const { data: procs } = await supabaseAdmin
    .from('procedimentos')
    .select('id, nome, valor, duracao_minutos')
    .eq('clinic_id', creds.clinic_id)
    .order('nome', { ascending: true })
    .limit(10);

  if (!procs?.length) {
    await salvarSessao(creds.clinic_id, telefoneTutor, 'INICIO', {});
    await enviarTextoMeta({
      phoneNumberId: creds.phone_number_id,
      accessToken: creds.access_token,
      to: telefoneTutor,
      text: 'No momento não há procedimentos disponíveis para agendamento online. Entre em contato com a recepção da clínica.'
    });
    return;
  }

  await salvarSessao(creds.clinic_id, telefoneTutor, 'ESCOLHER_PROC', contexto);

  const rows = procs.map(p => {
    const dur = Number(p.duracao_minutos) || 30;
    const val = Number(p.valor || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    return {
      id: `proc:${p.id}`,
      title: p.nome,
      description: `Duração: ${dur} min · ${val}`
    };
  });

  await enviarListaMeta({
    phoneNumberId: creds.phone_number_id,
    accessToken: creds.access_token,
    to: telefoneTutor,
    headerText: 'Agendamento Online',
    bodyText: `Pet selecionado: *${contexto.paciente_nome}*.\nQual serviço ou procedimento deseja agendar?`,
    buttonLabel: 'Ver serviços',
    sectionTitle: 'Procedimentos',
    rows
  });
}

async function avancarParaProfissional({ creds, telefoneTutor, contexto }) {
  const { data: profs } = await supabaseAdmin
    .from('profissionais')
    .select('id, nome, cargo, grade_horarios, usa_empresa')
    .eq('clinic_id', creds.clinic_id)
    .neq('ativo', false)
    .order('nome', { ascending: true })
    .limit(10);

  if (!profs?.length) {
    await salvarSessao(creds.clinic_id, telefoneTutor, 'INICIO', {});
    await enviarTextoMeta({
      phoneNumberId: creds.phone_number_id,
      accessToken: creds.access_token,
      to: telefoneTutor,
      text: 'Nenhum profissional disponível no momento. Por favor, fale com nossa recepção.'
    });
    return;
  }

  if (profs.length === 1) {
    const unico = profs[0];
    const novoCtx = {
      ...contexto,
      profissional_id: unico.id,
      profissional_nome: unico.nome
    };
    await avancarParaData({ creds, telefoneTutor, contexto: novoCtx, profObj: unico });
    return;
  }

  await salvarSessao(creds.clinic_id, telefoneTutor, 'ESCOLHER_PROF', contexto);

  const rows = profs.map(pr => ({
    id: `prof:${pr.id}`,
    title: pr.nome,
    description: pr.cargo || 'Médico(a) Veterinário(a)'
  }));

  await enviarListaMeta({
    phoneNumberId: creds.phone_number_id,
    accessToken: creds.access_token,
    to: telefoneTutor,
    headerText: 'Profissional',
    bodyText: `Serviço: *${contexto.procedimento_nome}*.\nCom qual profissional deseja agendar?`,
    buttonLabel: 'Escolher',
    sectionTitle: 'Equipe Clínica',
    rows
  });
}

async function avancarParaData({ creds, telefoneTutor, contexto, profObj = null }) {
  let prof = profObj;
  if (!prof && contexto.profissional_id) {
    const { data } = await supabaseAdmin
      .from('profissionais')
      .select('id, nome, grade_horarios, usa_empresa')
      .eq('id', contexto.profissional_id)
      .eq('clinic_id', creds.clinic_id)
      .maybeSingle();
    prof = data;
  }

  const cfgHorario = await obterHorarioProfissionalOuClinica(creds.clinic_id, prof);
  const duracao = Number(contexto.duracao_minutos) || 30;

  const datasDisponiveis = [];
  const agora = new Date();
  const baseBr = new Date(agora.getTime() - 3 * 3600 * 1000);

  for (let offset = 0; offset < 21 && datasDisponiveis.length < 7; offset++) {
    const d = new Date(baseBr.getTime() + offset * 86400000);
    const dataISO = d.toISOString().slice(0, 10);

    const { data: agsDia } = await supabaseAdmin
      .from('agendamentos')
      .select('hora, duracao_blocos, status')
      .eq('clinic_id', creds.clinic_id)
      .eq('profissional_id', contexto.profissional_id)
      .eq('data', dataISO)
      .neq('status', 'cancelado');

    const livres = calcularHorariosLivres({
      dataISO,
      duracaoMinutos: duracao,
      cfgHorario,
      agendamentosDoDia: agsDia || [],
      agora
    });

    if (livres.length > 0) {
      datasDisponiveis.push({
        dataISO,
        qtd: livres.length
      });
    }
  }

  if (!datasDisponiveis.length) {
    await salvarSessao(creds.clinic_id, telefoneTutor, 'INICIO', {});
    await enviarTextoMeta({
      phoneNumberId: creds.phone_number_id,
      accessToken: creds.access_token,
      to: telefoneTutor,
      text: `Não encontramos horários livres nos próximos dias para *${contexto.profissional_nome}*. Envie *MENU* para escolher outro profissional ou fale com a recepção.`
    });
    return;
  }

  await salvarSessao(creds.clinic_id, telefoneTutor, 'ESCOLHER_DATA', contexto);

  const rows = datasDisponiveis.map(item => ({
    id: `data:${item.dataISO}`,
    title: formatarDataBR(item.dataISO),
    description: `${item.qtd} horário(s) disponível(is)`
  }));

  await enviarListaMeta({
    phoneNumberId: creds.phone_number_id,
    accessToken: creds.access_token,
    to: telefoneTutor,
    headerText: 'Data da Consulta',
    bodyText: `Profissional: *${contexto.profissional_nome}*.\nSelecione o dia desejado:`,
    buttonLabel: 'Ver datas',
    sectionTitle: 'Datas Disponíveis',
    rows
  });
}

async function avancarParaHorario({ creds, telefoneTutor, contexto }) {
  const { data: prof } = await supabaseAdmin
    .from('profissionais')
    .select('id, nome, grade_horarios, usa_empresa')
    .eq('id', contexto.profissional_id)
    .eq('clinic_id', creds.clinic_id)
    .maybeSingle();

  const cfgHorario = await obterHorarioProfissionalOuClinica(creds.clinic_id, prof);
  const { data: agsDia } = await supabaseAdmin
    .from('agendamentos')
    .select('hora, duracao_blocos, status')
    .eq('clinic_id', creds.clinic_id)
    .eq('profissional_id', contexto.profissional_id)
    .eq('data', contexto.data)
    .neq('status', 'cancelado');

  const livres = calcularHorariosLivres({
    dataISO: contexto.data,
    duracaoMinutos: Number(contexto.duracao_minutos) || 30,
    cfgHorario,
    agendamentosDoDia: agsDia || [],
    agora: new Date()
  });

  if (!livres.length) {
    await enviarTextoMeta({
      phoneNumberId: creds.phone_number_id,
      accessToken: creds.access_token,
      to: telefoneTutor,
      text: 'Ops! Os horários dessa data acabaram de ser preenchidos. Escolha outra data.'
    });
    await avancarParaData({ creds, telefoneTutor, contexto, profObj: prof });
    return;
  }

  await salvarSessao(creds.clinic_id, telefoneTutor, 'ESCOLHER_HORA', contexto);

  const rows = livres.slice(0, 10).map(hh => ({
    id: `hora:${hh}`,
    title: hh,
    description: `Início às ${hh} (${formatarDataBR(contexto.data)})`
  }));

  await enviarListaMeta({
    phoneNumberId: creds.phone_number_id,
    accessToken: creds.access_token,
    to: telefoneTutor,
    headerText: 'Horário Livre',
    bodyText: `Data: *${formatarDataCompletaBR(contexto.data)}*.\nEscolha o melhor horário:`,
    buttonLabel: 'Ver horários',
    sectionTitle: 'Horários Livres',
    rows
  });
}

async function processarFluxoInterativo({ creds, telefoneTutor, entrada }) {
  // 1. Verifica se é resposta rápida (SIM / NAO) para lembrete enviado anteriormente
  if (entrada.tipo === 'text') {
    const statusResp = interpretarConfirmacaoTexto(entrada.texto);
    if (statusResp) {
      const { data: logs } = await supabaseAdmin
        .from('whatsapp_logs')
        .select('id, clinic_id, referencia_id, telefone')
        .eq('clinic_id', creds.clinic_id)
        .eq('tipo_referencia', 'agendamento')
        .in('status', ['enviado', 'confirmado'])
        .order('enviado_em', { ascending: false })
        .limit(20);

      const ultimoLog = (logs || []).find(l => normalizarTelefoneLocal(l.telefone) === telefoneTutor);
      if (ultimoLog) {
        await supabaseAdmin
          .from('agendamentos')
          .update({ status: statusResp })
          .eq('id', ultimoLog.referencia_id)
          .eq('clinic_id', creds.clinic_id)
          .in('status', ['agendado', 'confirmado']);

        await supabaseAdmin
          .from('whatsapp_logs')
          .update({
            status: statusResp,
            resposta_texto: entrada.texto,
            respondido_em: new Date().toISOString()
          })
          .eq('id', ultimoLog.id);

        await enviarTextoMeta({
          phoneNumberId: creds.phone_number_id,
          accessToken: creds.access_token,
          to: telefoneTutor,
          text: statusResp === 'confirmado'
            ? '✅ Presença confirmada! Aguardamos vocês na clínica.'
            : '❌ Agendamento cancelado conforme solicitado. Caso precise remarcar, envie *AGENDAR*.'
        });
        return;
      }
    }
  }

  // 2. Identifica clínica e pacientes vinculados ao telefone do tutor
  const { data: clinica } = await supabaseAdmin
    .from('clinics')
    .select('nome_fantasia, telefone, endereco')
    .eq('id', creds.clinic_id)
    .maybeSingle();
  const nomeClinica = clinica?.nome_fantasia || 'nossa clínica';

  const sufixoTel = telefoneTutor.slice(-8);
  const { data: candidatosPac } = await supabaseAdmin
    .from('pacientes')
    .select('id, nome, tutor_nome, tutor_telefone, obito')
    .eq('clinic_id', creds.clinic_id)
    .eq('obito', false)
    .ilike('tutor_telefone', `%${sufixoTel}%`);

  const meusPets = (candidatosPac || []).filter(
    p => normalizarTelefoneLocal(p.tutor_telefone) === telefoneTutor
  );

  if (!meusPets.length) {
    await enviarTextoMeta({
      phoneNumberId: creds.phone_number_id,
      accessToken: creds.access_token,
      to: telefoneTutor,
      text: `Olá! Bem-vindo(a) à *${nomeClinica}* 🐾\n\nAinda não localizamos um cadastro ativo para este número de WhatsApp.\nPara cadastrar seu pet e liberar o agendamento automático, entre em contato com nossa recepção${clinica?.telefone ? ' pelo telefone ' + clinica.telefone : ''}.`
    });
    return;
  }

  const nomeTutor = meusPets[0].tutor_nome || 'Tutor(a)';

  // 3. Carrega sessão atual (expira após 30 min)
  const { data: sessaoAtual } = await supabaseAdmin
    .from('whatsapp_sessoes')
    .select('*')
    .eq('clinic_id', creds.clinic_id)
    .eq('telefone', telefoneTutor)
    .maybeSingle();

  const expirada = !sessaoAtual || (Date.now() - new Date(sessaoAtual.updated_at).getTime() > SESSAO_TTL_MS);
  const textoNorm = entrada.texto.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const reiniciar = expirada || ['OI', 'OLA', 'MENU', 'INICIO', 'AGENDAR', '0'].includes(textoNorm) || entrada.actionId === 'btn_menu';

  if (reiniciar) {
    await salvarSessao(creds.clinic_id, telefoneTutor, 'INICIO', {});
    await enviarBotoesMeta({
      phoneNumberId: creds.phone_number_id,
      accessToken: creds.access_token,
      to: telefoneTutor,
      bodyText: `Olá, *${nomeTutor}*! 🐾 Bem-vindo(a) ao autoatendimento da *${nomeClinica}*.\nComo podemos ajudar hoje?`,
      buttons: [
        { id: 'btn_agendar', title: 'Agendar Consulta' },
        { id: 'btn_meus_ags', title: 'Meus Agendamentos' }
      ],
      footerText: 'Envie MENU a qualquer momento para reiniciar'
    });
    return;
  }

  const etapa = sessaoAtual.etapa;
  const ctx = sessaoAtual.contexto || {};

  // Ações do Menu Principal
  if (etapa === 'INICIO') {
    if (entrada.actionId === 'btn_meus_ags') {
      const hojeISO = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
      const petIds = meusPets.map(p => p.id);
      const { data: futuros } = await supabaseAdmin
        .from('agendamentos')
        .select('id, data, hora, status, pacientes(nome), procedimentos(nome), profissionais(nome)')
        .eq('clinic_id', creds.clinic_id)
        .in('paciente_id', petIds)
        .gte('data', hojeISO)
        .in('status', ['agendado', 'confirmado'])
        .order('data', { ascending: true })
        .order('hora', { ascending: true })
        .limit(5);

      if (!futuros?.length) {
        await enviarBotoesMeta({
          phoneNumberId: creds.phone_number_id,
          accessToken: creds.access_token,
          to: telefoneTutor,
          bodyText: 'Você não possui consultas futuras agendadas no momento.',
          buttons: [{ id: 'btn_agendar', title: 'Agendar Consulta' }]
        });
        return;
      }

      const linhas = futuros.map(a =>
        `• *${formatarDataCompletaBR(a.data)} às ${a.hora}* — ${a.pacientes?.nome || 'Pet'} (${a.procedimentos?.nome || 'Consulta'})`
      ).join('\n');

      await enviarBotoesMeta({
        phoneNumberId: creds.phone_number_id,
        accessToken: creds.access_token,
        to: telefoneTutor,
        bodyText: `📅 *Seus próximos agendamentos:*\n\n${linhas}`,
        buttons: [
          { id: 'btn_agendar', title: 'Novo Agendamento' },
          { id: 'btn_menu', title: 'Voltar ao Menu' }
        ]
      });
      return;
    }

    if (entrada.actionId === 'btn_agendar') {
      if (meusPets.length === 1) {
        const pet = meusPets[0];
        await avancarParaProcedimento({
          creds,
          telefoneTutor,
          contexto: { paciente_id: pet.id, paciente_nome: pet.nome, tutor_nome: nomeTutor }
        });
        return;
      }

      await salvarSessao(creds.clinic_id, telefoneTutor, 'ESCOLHER_PET', { tutor_nome: nomeTutor });
      await enviarListaMeta({
        phoneNumberId: creds.phone_number_id,
        accessToken: creds.access_token,
        to: telefoneTutor,
        headerText: 'Selecione o Pet',
        bodyText: 'Para qual dos seus pets você gostaria de agendar?',
        buttonLabel: 'Escolher Pet',
        sectionTitle: 'Meus Pets',
        rows: meusPets.map(p => ({
          id: `pet:${p.id}`,
          title: p.nome,
          description: `Tutor: ${nomeTutor}`
        }))
      });
      return;
    }
  }

  // Etapa: ESCOLHER_PET
  if (etapa === 'ESCOLHER_PET' && entrada.actionId?.startsWith('pet:')) {
    const petId = entrada.actionId.slice(4);
    const pet = meusPets.find(p => p.id === petId);
    if (pet) {
      await avancarParaProcedimento({
        creds,
        telefoneTutor,
        contexto: { ...ctx, paciente_id: pet.id, paciente_nome: pet.nome }
      });
      return;
    }
  }

  // Etapa: ESCOLHER_PROC
  if (etapa === 'ESCOLHER_PROC' && entrada.actionId?.startsWith('proc:')) {
    const procId = entrada.actionId.slice(5);
    const { data: proc } = await supabaseAdmin
      .from('procedimentos')
      .select('id, nome, valor, duracao_minutos')
      .eq('id', procId)
      .eq('clinic_id', creds.clinic_id)
      .maybeSingle();

    if (proc) {
      await avancarParaProfissional({
        creds,
        telefoneTutor,
        contexto: {
          ...ctx,
          procedimento_id: proc.id,
          procedimento_nome: proc.nome,
          duracao_minutos: Number(proc.duracao_minutos) || 30,
          valor: Number(proc.valor) || 0
        }
      });
      return;
    }
  }

  // Etapa: ESCOLHER_PROF
  if (etapa === 'ESCOLHER_PROF' && entrada.actionId?.startsWith('prof:')) {
    const profId = entrada.actionId.slice(5);
    const { data: prof } = await supabaseAdmin
      .from('profissionais')
      .select('id, nome, grade_horarios, usa_empresa')
      .eq('id', profId)
      .eq('clinic_id', creds.clinic_id)
      .maybeSingle();

    if (prof) {
      await avancarParaData({
        creds,
        telefoneTutor,
        contexto: { ...ctx, profissional_id: prof.id, profissional_nome: prof.nome },
        profObj: prof
      });
      return;
    }
  }

  // Etapa: ESCOLHER_DATA
  if (etapa === 'ESCOLHER_DATA' && entrada.actionId?.startsWith('data:')) {
    const dataISO = entrada.actionId.slice(5);
    if (/^\d{4}-\d{2}-\d{2}$/.test(dataISO)) {
      await avancarParaHorario({
        creds,
        telefoneTutor,
        contexto: { ...ctx, data: dataISO }
      });
      return;
    }
  }

  // Etapa: ESCOLHER_HORA
  if (etapa === 'ESCOLHER_HORA' && entrada.actionId?.startsWith('hora:')) {
    const hora = entrada.actionId.slice(5);
    if (/^\d{2}:\d{2}$/.test(hora)) {
      const novoCtx = { ...ctx, hora };
      await salvarSessao(creds.clinic_id, telefoneTutor, 'CONFIRMAR', novoCtx);

      const valorFmt = Number(novoCtx.valor || 0).toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL'
      });

      await enviarBotoesMeta({
        phoneNumberId: creds.phone_number_id,
        accessToken: creds.access_token,
        to: telefoneTutor,
        bodyText:
          `📋 *Resumo do Agendamento:*\n\n` +
          `🐾 *Pet:* ${novoCtx.paciente_nome}\n` +
          `🩺 *Serviço:* ${novoCtx.procedimento_nome}\n` +
          `👩‍⚕️ *Profissional:* ${novoCtx.profissional_nome}\n` +
          `📅 *Data:* ${formatarDataCompletaBR(novoCtx.data)} às *${novoCtx.hora}*\n` +
          `💰 *Valor estimado:* ${valorFmt}\n\n` +
          `Deseja confirmar este horário?`,
        buttons: [
          { id: 'btn_confirmar_ag', title: 'Confirmar' },
          { id: 'btn_cancelar_fluxo', title: 'Cancelar' }
        ]
      });
      return;
    }
  }

  // Etapa: CONFIRMAR
  if (etapa === 'CONFIRMAR') {
    if (entrada.actionId === 'btn_cancelar_fluxo') {
      await salvarSessao(creds.clinic_id, telefoneTutor, 'INICIO', {});
      await enviarTextoMeta({
        phoneNumberId: creds.phone_number_id,
        accessToken: creds.access_token,
        to: telefoneTutor,
        text: 'Agendamento cancelado. Quando quiser iniciar novamente, envie *AGENDAR*.'
      });
      return;
    }

    if (entrada.actionId === 'btn_confirmar_ag') {
      // Revalida disponibilidade antes de gravar para impedir colisão simultânea
      const { data: prof } = await supabaseAdmin
        .from('profissionais')
        .select('id, nome, grade_horarios, usa_empresa')
        .eq('id', ctx.profissional_id)
        .eq('clinic_id', creds.clinic_id)
        .maybeSingle();

      const cfgHorario = await obterHorarioProfissionalOuClinica(creds.clinic_id, prof);
      const { data: agsDia } = await supabaseAdmin
        .from('agendamentos')
        .select('hora, duracao_blocos, status')
        .eq('clinic_id', creds.clinic_id)
        .eq('profissional_id', ctx.profissional_id)
        .eq('data', ctx.data)
        .neq('status', 'cancelado');

      const livres = calcularHorariosLivres({
        dataISO: ctx.data,
        duracaoMinutos: Number(ctx.duracao_minutos) || 30,
        cfgHorario,
        agendamentosDoDia: agsDia || [],
        agora: new Date()
      });

      if (!livres.includes(ctx.hora)) {
        await enviarTextoMeta({
          phoneNumberId: creds.phone_number_id,
          accessToken: creds.access_token,
          to: telefoneTutor,
          text: '⚠️ Esse horário acabou de ser ocupado por outro atendimento. Vamos escolher um novo horário!'
        });
        await avancarParaHorario({ creds, telefoneTutor, contexto: ctx });
        return;
      }

      const blocos = nSlots(Number(ctx.duracao_minutos) || 30);
      const { data: novoAg, error: insErr } = await supabaseAdmin
        .from('agendamentos')
        .insert({
          clinic_id: creds.clinic_id,
          paciente_id: ctx.paciente_id,
          profissional_id: ctx.profissional_id,
          procedimento_id: ctx.procedimento_id,
          data: ctx.data,
          hora: ctx.hora,
          duracao_blocos: blocos,
          status: 'confirmado',
          observacoes: 'Agendado via WhatsApp (Autoatendimento)'
        })
        .select('id')
        .single();

      if (insErr) {
        await enviarTextoMeta({
          phoneNumberId: creds.phone_number_id,
          accessToken: creds.access_token,
          to: telefoneTutor,
          text: 'Não foi possível concluir o agendamento no momento. Por favor, tente novamente ou fale com a recepção.'
        });
        return;
      }

      if (novoAg?.id) {
        await supabaseAdmin.from('whatsapp_logs').insert({
          clinic_id: creds.clinic_id,
          referencia_id: novoAg.id,
          tipo_referencia: 'agendamento',
          telefone: telefoneTutor,
          mensagem_enviada: `Agendamento confirmado via WhatsApp: ${ctx.paciente_nome} em ${formatarDataCompletaBR(ctx.data)} às ${ctx.hora}`,
          status: 'confirmado',
          respondido_em: new Date().toISOString(),
          resposta_texto: 'Confirmar'
        });
      }

      await salvarSessao(creds.clinic_id, telefoneTutor, 'INICIO', {});
      await enviarTextoMeta({
        phoneNumberId: creds.phone_number_id,
        accessToken: creds.access_token,
        to: telefoneTutor,
        text:
          `✅ *Agendamento Confirmado!*\n\n` +
          `🐾 *Pet:* ${ctx.paciente_nome}\n` +
          `🩺 *Serviço:* ${ctx.procedimento_nome}\n` +
          `👩‍⚕️ *Profissional:* ${ctx.profissional_nome}\n` +
          `📅 *Data:* ${formatarDataCompletaBR(ctx.data)} às *${ctx.hora}*\n` +
          `🏥 *Local:* ${nomeClinica}${clinica?.endereco ? ' — ' + clinica.endereco : ''}\n\n` +
          `Aguardamos vocês! Para voltar ao menu, envie *MENU*.`
      });
      return;
    }
  }

  // Fallback se o usuário digitou algo fora das opções esperadas na etapa atual
  await enviarBotoesMeta({
    phoneNumberId: creds.phone_number_id,
    accessToken: creds.access_token,
    to: telefoneTutor,
    bodyText: 'Por favor, utilize os botões ou a lista da mensagem anterior para continuar, ou toque abaixo para voltar ao início.',
    buttons: [{ id: 'btn_menu', title: 'Voltar ao Menu' }]
  });
}

export default async function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method === 'GET') {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    if (mode === 'subscribe' && token && VERIFY_TOKEN && token === VERIFY_TOKEN) {
      return res.status(200).send(challenge);
    }
    return res.status(403).end();
  }

  if (req.method === 'POST') {
    try {
      const entries = Array.isArray(req.body?.entry) ? req.body.entry : [];

      for (const entry of entries) {
        for (const change of entry.changes || []) {
          const phoneNumberId = change.value?.metadata?.phone_number_id;
          const creds = await obterCredenciaisMetaPorPhoneNumberId(supabaseAdmin, phoneNumberId);
          if (!creds) continue;

          if (!verificarAssinaturaMeta(req, creds.app_secret)) {
            return res.status(401).json({ error: 'Assinatura inválida' });
          }

          const messages = change.value?.messages || [];
          for (const msg of messages) {
            const telefoneTutor = normalizarTelefoneLocal(msg.from);
            if (telefoneTutor.length < 10) continue;

            const entrada = extrairEntradaUsuario(msg);
            if (!entrada) continue;

            await processarFluxoInterativo({ creds, telefoneTutor, entrada });
          }
        }
      }

      return res.status(200).json({ received: true });
    } catch (err) {
      console.error('[whatsapp-webhook] erro ao processar evento:', err?.message || err);
      return res.status(200).json({ received: true });
    }
  }

  return res.status(405).end();
}
