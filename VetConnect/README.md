# VetConnect v3 — Gestão Clínica Veterinária Completa + WhatsApp

Versão v3 do **VetConnect**, integrando toda a aplicação modular (Agenda, Pacientes, Exames, Cartão de Vacinação, Prontuário Clínico 4 páginas A4, Financeiro e Relatórios) com:

1. **Fundo do Modo Claro (`assets/bg-light.jpg`)**: Aplicado no tema claro com camada translúcida para garantir legibilidade e contraste em todos os cartões.
2. **Aba `Mensagens e WhatsApp` em Configurações e preferências**: Criação, edição, ativação/desativação e exclusão de modelos padrões com variáveis dinâmicas (`{tutor}`, `{paciente}`, `{data}`, `{hora}`, `{profissional}`, `{vacina}`, `{clinica}`) e pré-visualização ao vivo.
3. **Disparo Manual com Confirmação e Selos de Status**: Botões `Enviar WhatsApp` / `Reenviar WhatsApp` nos detalhes do agendamento e no Cartão de Vacinação, abrindo modal de confirmação antes do disparo e exibindo o selo `✓ WhatsApp enviado em DD/MM`.
4. **Automação Cron e Webhook (Cloud API)**: Funções serverless prontas na pasta `api/` (`whatsapp-dispatch.js`, `whatsapp-send-manual.js`, `whatsapp-webhook.js`) e schema SQL (`sql/supabase_whatsapp.sql`) para envio automático e atualização de confirmação/cancelamento quando o tutor responder.
