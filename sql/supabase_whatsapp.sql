-- ============================================================================
-- VetConnect v7 — Schema Multi-Tenant WhatsApp Cloud API (Meta) + Agendamento
-- ============================================================================

-- 1. Credenciais isoladas da Meta Cloud API por clínica (evita conflito entre empresas)
CREATE TABLE IF NOT EXISTS clinic_integracoes_meta (
  clinic_id UUID PRIMARY KEY REFERENCES clinics(id) ON DELETE CASCADE,
  phone_number_id TEXT NOT NULL UNIQUE,
  waba_id TEXT,
  access_token_enc TEXT NOT NULL,
  app_secret_enc TEXT,
  numero_exibicao TEXT,
  ativo BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE clinic_integracoes_meta ENABLE ROW LEVEL SECURITY;

-- Bloqueia acesso direto pelo navegador; leitura/gravação apenas via /api/whatsapp-config
DROP POLICY IF EXISTS "Negar acesso direto cliente meta" ON clinic_integracoes_meta;
CREATE POLICY "Negar acesso direto cliente meta" ON clinic_integracoes_meta
  FOR ALL USING (false);

-- 2. Sessões de conversa interativa (máquina de estados para agendamento pelo WhatsApp)
CREATE TABLE IF NOT EXISTS whatsapp_sessoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  telefone TEXT NOT NULL,
  etapa TEXT NOT NULL DEFAULT 'INICIO',
  contexto JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (clinic_id, telefone)
);

CREATE INDEX IF NOT EXISTS idx_wpp_sessoes_lookup
  ON whatsapp_sessoes (clinic_id, telefone);

ALTER TABLE whatsapp_sessoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Acesso por clinica sessoes wpp" ON whatsapp_sessoes;
CREATE POLICY "Acesso por clinica sessoes wpp" ON whatsapp_sessoes
  FOR ALL USING (clinic_id = auth.uid());

-- 3. Modelos de mensagens padrões por clínica
CREATE TABLE IF NOT EXISTS whatsapp_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  nome TEXT NOT NULL,
  categoria TEXT NOT NULL CHECK (categoria IN ('confirmacao_consulta', 'reforco_vacina', 'personalizada')),
  ativo BOOLEAN NOT NULL DEFAULT true,
  dias_antecedencia INTEGER NOT NULL DEFAULT 1,
  texto TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 4. Histórico de envios e respostas (webhook)
CREATE TABLE IF NOT EXISTS whatsapp_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  template_id UUID REFERENCES whatsapp_templates(id) ON DELETE SET NULL,
  referencia_id UUID NOT NULL,
  tipo_referencia TEXT NOT NULL,
  telefone TEXT NOT NULL,
  mensagem_enviada TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'enviado',
  enviado_em TIMESTAMPTZ DEFAULT now(),
  respondido_em TIMESTAMPTZ,
  resposta_texto TEXT,
  UNIQUE (referencia_id, tipo_referencia, template_id)
);

CREATE INDEX IF NOT EXISTS idx_wpp_logs_lookup
  ON whatsapp_logs (clinic_id, tipo_referencia, referencia_id);

-- Habilitar Row Level Security (RLS)
ALTER TABLE whatsapp_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Acesso por clinica templates" ON whatsapp_templates;
CREATE POLICY "Acesso por clinica templates" ON whatsapp_templates
  FOR ALL USING (clinic_id = auth.uid());

DROP POLICY IF EXISTS "Acesso por clinica logs" ON whatsapp_logs;
CREATE POLICY "Acesso por clinica logs" ON whatsapp_logs
  FOR ALL USING (clinic_id = auth.uid());

-- 5. Ativar atualização em tempo real (Realtime) na grade de agendamentos
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE agendamentos;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END $$;
