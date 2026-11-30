-- Modelos de mensagens padrões por clínica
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

-- Histórico de envios e respostas (webhook)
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

-- Habilitar Row Level Security (RLS)
ALTER TABLE whatsapp_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Acesso por clinica templates" ON whatsapp_templates
  FOR ALL USING (clinic_id = auth.uid());

CREATE POLICY "Acesso por clinica logs" ON whatsapp_logs
  FOR ALL USING (clinic_id = auth.uid());
