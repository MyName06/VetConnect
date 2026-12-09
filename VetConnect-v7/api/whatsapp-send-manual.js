import { createClient } from '@supabase/supabase-js';
import {
  obterCredenciaisMetaPorClinica,
  enviarTextoMeta,
  formatarTelefoneE164BR
} from './_lib/meta-client.js';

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

  const credenciais = await obterCredenciaisMetaPorClinica(supabaseAdmin, user.id);
  if (!credenciais) {
    return res.status(400).json({
      error: 'API Oficial do WhatsApp não configurada para esta clínica. Configure em Configurações > Mensagens e WhatsApp.'
    });
  }

  const { template_id, referencia_id, tipo_referencia, telefone, mensagem } = req.body || {};

  if (!TIPOS_PERMITIDOS.has(tipo_referencia)) {
    return res.status(400).json({ error: 'Tipo de referência inválido' });
  }
  const refIdLimpo = String(referencia_id || '').trim();
  if (!refIdLimpo || refIdLimpo.length > 100) {
    return res.status(400).json({ error: 'Identificador de referência inválido' });
  }

  const numeroLimpo = formatarTelefoneE164BR(telefone);
  if (!numeroLimpo || numeroLimpo.length < 12 || numeroLimpo.length > 13) {
    return res.status(400).json({ error: 'Telefone inválido' });
  }

  const textoMsg = String(mensagem || '').trim();
  if (!textoMsg || textoMsg.length > 1500) {
    return res.status(400).json({ error: 'Mensagem vazia ou excede o limite de 1500 caracteres' });
  }

  const ok = await enviarTextoMeta({
    phoneNumberId: credenciais.phone_number_id,
    accessToken: credenciais.access_token,
    to: numeroLimpo,
    text: textoMsg
  });

  if (!ok) {
    return res.status(502).json({ error: 'Falha ao comunicar com a API do WhatsApp da Meta' });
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
