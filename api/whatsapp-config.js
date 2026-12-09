import { createClient } from '@supabase/supabase-js';
import { encryptSecret, decryptSecret } from './_lib/crypto.js';

const supabaseAdmin = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

async function autenticarClinica(req) {
  const authHeader = String(req.headers.authorization || '');
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) return null;
  const { data: { user }, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !user) return null;
  return user;
}

export default async function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');

  const user = await autenticarClinica(req);
  if (!user) {
    return res.status(401).json({ error: 'Sessão inválida ou expirada.' });
  }

  if (req.method === 'GET') {
    const { data, error } = await supabaseAdmin
      .from('clinic_integracoes_meta')
      .select('phone_number_id, waba_id, numero_exibicao, app_secret_enc, ativo, updated_at')
      .eq('clinic_id', user.id)
      .maybeSingle();

    if (error) {
      return res.status(500).json({ error: 'Erro ao consultar configuração Meta.' });
    }

    return res.status(200).json({
      conectado: !!(data && data.ativo && data.phone_number_id),
      phone_number_id: data?.phone_number_id || '',
      waba_id: data?.waba_id || '',
      numero_exibicao: data?.numero_exibicao || '',
      tem_app_secret: !!data?.app_secret_enc,
      ativo: data?.ativo ?? false,
      updated_at: data?.updated_at || null
    });
  }

  if (req.method === 'POST') {
    const {
      phone_number_id,
      waba_id,
      access_token,
      app_secret,
      numero_exibicao
    } = req.body || {};

    const pid = String(phone_number_id || '').trim();
    if (!/^\d{8,30}$/.test(pid)) {
      return res.status(400).json({ error: 'Phone Number ID inválido. Informe apenas os dígitos fornecidos pela Meta.' });
    }

    const { data: existente } = await supabaseAdmin
      .from('clinic_integracoes_meta')
      .select('access_token_enc, app_secret_enc, numero_exibicao')
      .eq('clinic_id', user.id)
      .maybeSingle();

    const tokenBruto = String(access_token || '').trim();
    let tokenParaValidar = tokenBruto;
    let tokenCriptografado = existente?.access_token_enc || null;

    if (tokenBruto) {
      try {
        tokenCriptografado = encryptSecret(tokenBruto);
      } catch (e) {
        return res.status(500).json({ error: e.message });
      }
    } else if (tokenCriptografado) {
      tokenParaValidar = decryptSecret(tokenCriptografado);
    }

    if (!tokenParaValidar || !tokenCriptografado) {
      return res.status(400).json({ error: 'Informe o Token Permanente (Access Token) da WhatsApp Cloud API.' });
    }

    // Valida credenciais diretamente na Graph API da Meta antes de salvar
    let numeroDetectado = String(numero_exibicao || '').trim();
    try {
      const graphResp = await fetch(
        `https://graph.facebook.com/v20.0/${encodeURIComponent(pid)}?fields=display_phone_number,verified_name`,
        {
          headers: { Authorization: `Bearer ${tokenParaValidar}` }
        }
      );
      if (!graphResp.ok) {
        return res.status(400).json({
          error: 'A Meta recusou o Phone Number ID ou o Access Token informado. Verifique as permissões no painel Meta for Developers.'
        });
      }
      const metaInfo = await graphResp.json();
      if (!numeroDetectado && metaInfo?.display_phone_number) {
        numeroDetectado = metaInfo.display_phone_number;
      }
    } catch (netErr) {
      return res.status(502).json({ error: 'Não foi possível validar as credenciais junto aos servidores da Meta.' });
    }

    const secretBruto = String(app_secret || '').trim();
    const secretCriptografado = secretBruto
      ? encryptSecret(secretBruto)
      : (existente?.app_secret_enc || null);

    const { error: upsertErr } = await supabaseAdmin
      .from('clinic_integracoes_meta')
      .upsert(
        {
          clinic_id: user.id,
          phone_number_id: pid,
          waba_id: String(waba_id || '').trim() || null,
          access_token_enc: tokenCriptografado,
          app_secret_enc: secretCriptografado,
          numero_exibicao: numeroDetectado || existente?.numero_exibicao || null,
          ativo: true,
          updated_at: new Date().toISOString()
        },
        { onConflict: 'clinic_id' }
      );

    if (upsertErr) {
      if (upsertErr.code === '23505') {
        return res.status(409).json({ error: 'Este Phone Number ID já está conectado a outra clínica no sistema.' });
      }
      return res.status(500).json({ error: 'Erro ao salvar integração Meta no banco de dados.' });
    }

    return res.status(200).json({
      ok: true,
      conectado: true,
      phone_number_id: pid,
      numero_exibicao: numeroDetectado
    });
  }

  if (req.method === 'DELETE') {
    await supabaseAdmin
      .from('clinic_integracoes_meta')
      .delete()
      .eq('clinic_id', user.id);

    return res.status(200).json({ ok: true, conectado: false });
  }

  return res.status(405).json({ error: 'Método não permitido' });
}
