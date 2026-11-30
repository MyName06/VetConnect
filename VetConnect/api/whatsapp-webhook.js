import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const supabaseAdmin = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const VERIFY_TOKEN = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
const APP_SECRET = process.env.WHATSAPP_APP_SECRET;

function verificarAssinaturaMeta(req) {
  if (!APP_SECRET) return true;
  const sigHeader = String(req.headers['x-hub-signature-256'] || '');
  if (!sigHeader.startsWith('sha256=')) return false;
  const rawBody = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
  const esperado = 'sha256=' + crypto.createHmac('sha256', APP_SECRET).update(rawBody).digest('hex');
  const a = Buffer.from(sigHeader);
  const b = Buffer.from(esperado);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function normalizarTelefone(waId) {
  const digitos = String(waId || '').replace(/\D/g, '');
  return digitos.startsWith('55') && digitos.length >= 12 ? digitos.slice(2) : digitos;
}

function interpretarResposta(texto) {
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
    if (!verificarAssinaturaMeta(req)) {
      return res.status(401).json({ error: 'Assinatura inválida' });
    }

    try {
      const entries = Array.isArray(req.body?.entry) ? req.body.entry : [];

      for (const entry of entries) {
        for (const change of entry.changes || []) {
          const messages = change.value?.messages || [];

          for (const msg of messages) {
            if (msg.type !== 'text') continue;

            const telefoneTutor = normalizarTelefone(msg.from);
            if (telefoneTutor.length < 10) continue;

            const textoRecebido = String(msg.text?.body || '').slice(0, 500);
            const novoStatus = interpretarResposta(textoRecebido);
            if (!novoStatus) continue;

            const { data: logs, error: logErr } = await supabaseAdmin
              .from('whatsapp_logs')
              .select('id, clinic_id, referencia_id, telefone')
              .eq('tipo_referencia', 'agendamento')
              .in('status', ['enviado', 'confirmado'])
              .order('enviado_em', { ascending: false })
              .limit(25);

            if (logErr || !logs?.length) continue;

            const ultimoLog = logs.find(l => normalizarTelefone(l.telefone) === telefoneTutor);
            if (!ultimoLog) continue;

            await supabaseAdmin
              .from('agendamentos')
              .update({ status: novoStatus })
              .eq('id', ultimoLog.referencia_id)
              .eq('clinic_id', ultimoLog.clinic_id)
              .in('status', ['agendado', 'confirmado']);

            await supabaseAdmin
              .from('whatsapp_logs')
              .update({
                status: novoStatus,
                resposta_texto: textoRecebido,
                respondido_em: new Date().toISOString()
              })
              .eq('id', ultimoLog.id);
          }
        }
      }

      return res.status(200).json({ received: true });
    } catch (err) {
      console.error('[whatsapp-webhook] erro ao processar evento:', err?.message || err);
      return res.status(500).json({ error: 'Erro interno no webhook' });
    }
  }

  return res.status(405).end();
}
