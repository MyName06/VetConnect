import { createClient } from '@supabase/supabase-js';

const supabaseAdmin = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const WHATSAPP_TOKEN = process.env.WHATSAPP_CLOUD_TOKEN;
const WHATSAPP_PHONE_ID = process.env.WHATSAPP_PHONE_NUMBER_ID;

function preencherVariaveis(texto, dados) {
  return texto
    .replaceAll('{tutor}', dados.tutor || '')
    .replaceAll('{paciente}', dados.paciente || '')
    .replaceAll('{data}', dados.data || '')
    .replaceAll('{hora}', dados.hora || '')
    .replaceAll('{profissional}', dados.profissional || '')
    .replaceAll('{vacina}', dados.vacina || '')
    .replaceAll('{clinica}', dados.clinica || '');
}

async function enviarWhatsappCloud(telefoneDestino, mensagem) {
  const numeroLimpo = '55' + telefoneDestino.replace(/\D/g, '');
  const resp = await fetch(`https://graph.facebook.com/v20.0/${WHATSAPP_PHONE_ID}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${WHATSAPP_TOKEN}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: numeroLimpo,
      type: 'text',
      text: { body: mensagem }
    })
  });
  return resp.ok;
}

import crypto from 'node:crypto';

function cronAutorizado(authHeader, secret) {
  if (!authHeader || !secret) return false;
  const esperado = `Bearer ${secret}`;
  const a = Buffer.from(String(authHeader));
  const b = Buffer.from(esperado);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export default async function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!cronAutorizado(req.headers.authorization, process.env.CRON_SECRET)) {
    return res.status(401).json({ error: 'Não autorizado' });
  }

  const { data: templates } = await supabaseAdmin
    .from('whatsapp_templates')
    .select('*, clinics(nome_fantasia)')
    .eq('ativo', true);

  let enviados = 0;

  for (const tpl of templates || []) {
    const alvoData = new Date();
    alvoData.setDate(alvoData.getDate() + tpl.dias_antecedencia);
    const dataISO = alvoData.toISOString().split('T')[0];

    if (tpl.categoria === 'confirmacao_consulta') {
      const { data: consultas } = await supabaseAdmin
        .from('agendamentos')
        .select('id, data, hora, pacientes(nome, tutor_nome, tutor_telefone), profissionais(nome)')
        .eq('clinic_id', tpl.clinic_id)
        .eq('data', dataISO)
        .eq('status', 'agendado');

      for (const c of consultas || []) {
        const msg = preencherVariaveis(tpl.texto, {
          tutor: c.pacientes?.tutor_nome,
          paciente: c.pacientes?.nome,
          data: c.data.split('-').reverse().join('/'),
          hora: c.hora,
          profissional: c.profissionais?.nome,
          clinica: tpl.clinics?.nome_fantasia
        });

        const { error: dupError } = await supabaseAdmin.from('whatsapp_logs').insert({
          clinic_id: tpl.clinic_id,
          template_id: tpl.id,
          referencia_id: c.id,
          tipo_referencia: 'agendamento',
          telefone: c.pacientes?.tutor_telefone,
          mensagem_enviada: msg
        });

        if (!dupError && c.pacientes?.tutor_telefone) {
          const ok = await enviarWhatsappCloud(c.pacientes.tutor_telefone, msg);
          if (ok) enviados++;
        }
      }
    }

    if (tpl.categoria === 'reforco_vacina') {
      const { data: vacinas } = await supabaseAdmin
        .from('vacinas')
        .select('id, nome_vacina, data_reforco, pacientes(nome, tutor_nome, tutor_telefone)')
        .eq('clinic_id', tpl.clinic_id)
        .eq('data_reforco', dataISO);

      for (const v of vacinas || []) {
        const msg = preencherVariaveis(tpl.texto, {
          tutor: v.pacientes?.tutor_nome,
          paciente: v.pacientes?.nome,
          data: v.data_reforco.split('-').reverse().join('/'),
          vacina: v.nome_vacina,
          clinica: tpl.clinics?.nome_fantasia
        });

        const { error: dupError } = await supabaseAdmin.from('whatsapp_logs').insert({
          clinic_id: tpl.clinic_id,
          template_id: tpl.id,
          referencia_id: v.id,
          tipo_referencia: 'vacina',
          telefone: v.pacientes?.tutor_telefone,
          mensagem_enviada: msg
        });

        if (!dupError && v.pacientes?.tutor_telefone) {
          const ok = await enviarWhatsappCloud(v.pacientes.tutor_telefone, msg);
          if (ok) enviados++;
        }
      }
    }
  }

  return res.status(200).json({ ok: true, total_enviados: enviados });
}
