import { decryptSecret } from './crypto.js';

export function formatarTelefoneE164BR(telefone) {
  const digitos = String(telefone || '').replace(/\D/g, '');
  if (digitos.length < 10) return '';
  return digitos.startsWith('55') && digitos.length >= 12 ? digitos : '55' + digitos;
}

export function normalizarTelefoneLocal(waId) {
  const digitos = String(waId || '').replace(/\D/g, '');
  return digitos.startsWith('55') && digitos.length >= 12 ? digitos.slice(2) : digitos;
}

export async function obterCredenciaisMetaPorClinica(supabaseAdmin, clinicId) {
  if (clinicId) {
    const { data } = await supabaseAdmin
      .from('clinic_integracoes_meta')
      .select('clinic_id, phone_number_id, waba_id, access_token_enc, app_secret_enc, numero_exibicao, ativo')
      .eq('clinic_id', clinicId)
      .eq('ativo', true)
      .maybeSingle();

    if (data && data.phone_number_id && data.access_token_enc) {
      return {
        clinic_id: data.clinic_id,
        phone_number_id: data.phone_number_id,
        waba_id: data.waba_id || null,
        access_token: decryptSecret(data.access_token_enc),
        app_secret: data.app_secret_enc ? decryptSecret(data.app_secret_enc) : (process.env.WHATSAPP_APP_SECRET || null),
        numero_exibicao: data.numero_exibicao || null
      };
    }
  }

  // Fallback opcional para ambiente single-tenant via variáveis de ambiente
  if (process.env.WHATSAPP_CLOUD_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID) {
    return {
      clinic_id: clinicId || null,
      phone_number_id: process.env.WHATSAPP_PHONE_NUMBER_ID,
      waba_id: null,
      access_token: process.env.WHATSAPP_CLOUD_TOKEN,
      app_secret: process.env.WHATSAPP_APP_SECRET || null,
      numero_exibicao: null
    };
  }

  return null;
}

export async function obterCredenciaisMetaPorPhoneNumberId(supabaseAdmin, phoneNumberId) {
  const pid = String(phoneNumberId || '').trim();
  if (!pid) return null;

  const { data } = await supabaseAdmin
    .from('clinic_integracoes_meta')
    .select('clinic_id, phone_number_id, waba_id, access_token_enc, app_secret_enc, numero_exibicao, ativo')
    .eq('phone_number_id', pid)
    .eq('ativo', true)
    .maybeSingle();

  if (data && data.access_token_enc) {
    return {
      clinic_id: data.clinic_id,
      phone_number_id: data.phone_number_id,
      waba_id: data.waba_id || null,
      access_token: decryptSecret(data.access_token_enc),
      app_secret: data.app_secret_enc ? decryptSecret(data.app_secret_enc) : (process.env.WHATSAPP_APP_SECRET || null),
      numero_exibicao: data.numero_exibicao || null
    };
  }

  // Fallback single-tenant: vincula ao único registro da tabela clinics se o phone_number_id bater com a env var
  if (
    process.env.WHATSAPP_PHONE_NUMBER_ID === pid &&
    process.env.WHATSAPP_CLOUD_TOKEN
  ) {
    const { data: firstClinic } = await supabaseAdmin
      .from('clinics')
      .select('id')
      .limit(1)
      .maybeSingle();

    if (firstClinic?.id) {
      return {
        clinic_id: firstClinic.id,
        phone_number_id: pid,
        waba_id: null,
        access_token: process.env.WHATSAPP_CLOUD_TOKEN,
        app_secret: process.env.WHATSAPP_APP_SECRET || null,
        numero_exibicao: null
      };
    }
  }

  return null;
}

async function postGraphMessages(phoneNumberId, accessToken, bodyPayload) {
  const resp = await fetch(`https://graph.facebook.com/v20.0/${encodeURIComponent(phoneNumberId)}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      ...bodyPayload
    })
  });
  return resp.ok;
}

export async function enviarTextoMeta({ phoneNumberId, accessToken, to, text }) {
  const numero = formatarTelefoneE164BR(to);
  if (!numero || !phoneNumberId || !accessToken) return false;
  return postGraphMessages(phoneNumberId, accessToken, {
    to: numero,
    type: 'text',
    text: { body: String(text || '').slice(0, 4096) }
  });
}

export async function enviarBotoesMeta({ phoneNumberId, accessToken, to, bodyText, buttons, footerText }) {
  const numero = formatarTelefoneE164BR(to);
  if (!numero || !phoneNumberId || !accessToken) return false;

  const botoesValidados = (buttons || []).slice(0, 3).map(b => ({
    type: 'reply',
    reply: {
      id: String(b.id).slice(0, 256),
      title: String(b.title).slice(0, 20)
    }
  }));

  const interactive = {
    type: 'button',
    body: { text: String(bodyText || '').slice(0, 1024) },
    action: { buttons: botoesValidados }
  };
  if (footerText) {
    interactive.footer = { text: String(footerText).slice(0, 60) };
  }

  return postGraphMessages(phoneNumberId, accessToken, {
    to: numero,
    type: 'interactive',
    interactive
  });
}

export async function enviarListaMeta({ phoneNumberId, accessToken, to, headerText, bodyText, buttonLabel, sectionTitle, rows, footerText }) {
  const numero = formatarTelefoneE164BR(to);
  if (!numero || !phoneNumberId || !accessToken) return false;

  const linhasValidadas = (rows || []).slice(0, 10).map(r => {
    const item = {
      id: String(r.id).slice(0, 200),
      title: String(r.title).slice(0, 24)
    };
    if (r.description) {
      item.description = String(r.description).slice(0, 72);
    }
    return item;
  });

  const interactive = {
    type: 'list',
    body: { text: String(bodyText || '').slice(0, 1024) },
    action: {
      button: String(buttonLabel || 'Selecionar').slice(0, 20),
      sections: [
        {
          title: String(sectionTitle || 'Opções').slice(0, 24),
          rows: linhasValidadas
        }
      ]
    }
  };

  if (headerText) {
    interactive.header = { type: 'text', text: String(headerText).slice(0, 60) };
  }
  if (footerText) {
    interactive.footer = { text: String(footerText).slice(0, 60) };
  }

  return postGraphMessages(phoneNumberId, accessToken, {
    to: numero,
    type: 'interactive',
    interactive
  });
}
