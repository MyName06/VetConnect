# VetConnect v7 — Gestão Clínica Veterinária + WhatsApp Cloud API Multi-Tenant e Agendamento Interativo

Versão **v7** do **VetConnect**, integrando:

1. **Multi-Tenancy Isolado por Clínica na API Oficial da Meta (`clinic_integracoes_meta`)**:
   - Cada clínica cadastra seu próprio `Phone Number ID`, `Access Token` permanente e `App Secret` diretamente em **Configurações e preferências → Mensagens e WhatsApp**.
   - Os tokens são criptografados no servidor via AES-256-GCM (`APP_ENCRYPTION_KEY`) pelo endpoint `api/whatsapp-config.js`.
   - O webhook único (`api/whatsapp-webhook.js`) identifica automaticamente a clínica de destino através do `metadata.phone_number_id` enviado pela Meta.

2. **Agendamento de Consultas via Mensagens Interativas no WhatsApp (`api/whatsapp-webhook.js` + `api/_lib/disponibilidade.js`)**:
   - Máquina de estados persistida em `whatsapp_sessoes` (com expiração automática de 30 minutos).
   - Fluxo guiado por **botões** e **listas interativas** nativas da Meta: identificação automática do tutor pelo número de telefone → escolha do Pet → escolha do Procedimento → escolha do Profissional → escolha da Data livre → escolha do Horário livre (em blocos de 30 minutos respeitando turnos e exceções) → resumo e confirmação com gravação direta na tabela `agendamentos`.
   - Mantém também a confirmação/cancelamento rápido (`SIM` / `NÃO`) para lembretes enviados.

3. **Disparo Automático (Cron) e Manual Multi-Clínica (`api/whatsapp-dispatch.js` & `api/whatsapp-send-manual.js`)**:
   - Cada clínica dispara lembretes de consultas e reforços de vacina usando seu próprio número e token Meta.

## Variáveis de Ambiente Necessárias (Servidor / Vercel)
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `APP_ENCRYPTION_KEY` (chave secreta para criptografar os tokens Meta das clínicas)
- `WHATSAPP_WEBHOOK_VERIFY_TOKEN` (token de verificação cadastrado no painel Webhooks da Meta)
- `CRON_SECRET` (chave de autorização para o disparo automático `/api/whatsapp-dispatch`)
