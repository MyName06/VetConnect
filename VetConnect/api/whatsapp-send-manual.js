import { createClient } from '@supabase/supabase-js';

const supabaseAdmin = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const TIPOS_PERMITIDOS = new Set(['agendamento', 'vacina']);

export default async function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido' });

  const authHeader = String(req.headers.authorization || '');
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) return res.status(401).json({ error: 'Token ausente' });

  const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);
  if (authError || !user) {
    return res.status(401).json({ error: 'Sessão inválida' });
  }

  const { template_id, referencia_id, tipo_referencia, telefone, mensagem } = req.body || {};

  if (!TIPOS_PERMITIDOS.has(tipo_referencia)) {
    return res.status(400).json({ error: 'Tipo de referência inválido' });
  }
  const refIdLimpo = String(referencia_id || '').trim();
  if (!refIdLimpo || refIdLimpo.length > 100) {
    return res.status(400).json({ error: 'Identificador de referência inválido' });
  }

  const digitosTel = String(telefone || '').replace(/\D/g, '');
  if (digitosTel.length < 10 || digitosTel.length > 13) {
    return res.status(400).json({ error: 'Telefone inválido' });
  }
  const numeroLimpo = digitosTel.startsWith('55') && digitosTel.length >= 12 ? digitosTel : '55' + digitosTel;

  const textoMsg = String(mensagem || '').trim();
  if (!textoMsg || textoMsg.length > 1500) {
    return res.status(400).json({ error: 'Mensagem vazia ou excede o limite de 1500 caracteres' });
  }

  const wppResp = await fetch(
    `https://graph.facebook.com/v20.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.WHATSAPP_CLOUD_TOKEN}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: numeroLimpo,
        type: 'text',
        text: { body: textoMsg }
      })
    }
  );

  if (!wppResp.ok) {
    return res.status(502).json({ error: 'Falha ao comunicar com a API do WhatsApp' });
  }

  const tplValido = template_id && /^[0-9a-f-]{36}$/i.test(String(template_id)) ? String(template_id) : null;

  await supabaseAdmin.from('whatsapp_logs').upsert(
    {
      clinic_id: user.id,
      template_id: tplValido,
      referencia_id: refIdLimpo,
      tipo_referencia,
      telefone: numeroLimpo,
      mensagem_enviada: textoMsg,
      status: 'enviado',
      enviado_em: new Date().toISOString()
    },
    { onConflict: 'referencia_id,tipo_referencia,template_id' }
  );

  return res.status(200).json({ ok: true });
}
