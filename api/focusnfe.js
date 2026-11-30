/* Rota Serverless (Vercel / Edge / Node) — Proxy seguro para FocusNFE v2 (NFS-e)
 * Mantém FOCUSNFE_TOKEN isolado nas variáveis de ambiente do servidor.
 * Suporta envio via HTML Form (application/x-www-form-urlencoded) e JSON.
 */
export default async function handler(req, res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "no-store");

  const token = process.env.FOCUSNFE_TOKEN;
  if (!token) {
    return res.status(500).json({ erro: "Variável FOCUSNFE_TOKEN não configurada no servidor." });
  }

  const ambiente = String(req.headers["x-focusnfe-ambiente"] || req.query?.ambiente || "homologacao");
  const baseUrl = ambiente === "producao"
    ? "https://api.focusnfe.com.br"
    : "https://homologacao.focusnfe.com.br";
  const authHeader = "Basic " + Buffer.from(`${token}:`).toString("base64");

  // Consulta de status da NFS-e
  if (req.method === "GET") {
    const ref = String(req.query?.ref || "").trim();
    if (!ref || !/^[a-zA-Z0-9_-]{3,80}$/.test(ref)) {
      return res.status(400).json({ erro: "Parâmetro ref inválido." });
    }
    try {
      const r = await fetch(`${baseUrl}/v2/nfse/${encodeURIComponent(ref)}`, {
        method: "GET",
        headers: { Authorization: authHeader }
      });
      const data = await r.json();
      return res.status(r.status).json(data);
    } catch (error) {
      return res.status(502).json({ erro: "Falha ao consultar FocusNFE.", detalhe: error.message });
    }
  }

  // Cancelamento de NFS-e
  if (req.method === "DELETE") {
    const ref = String(req.query?.ref || "").trim();
    if (!ref || !/^[a-zA-Z0-9_-]{3,80}$/.test(ref)) {
      return res.status(400).json({ erro: "Parâmetro ref inválido." });
    }
    try {
      const r = await fetch(`${baseUrl}/v2/nfse/${encodeURIComponent(ref)}`, {
        method: "DELETE",
        headers: {
          Authorization: authHeader,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ justificativa: "Cancelamento solicitado pelo prestador de serviços." })
      });
      const data = await r.json();
      return res.status(r.status).json(data);
    } catch (error) {
      return res.status(502).json({ erro: "Falha ao cancelar NFS-e na FocusNFE.", detalhe: error.message });
    }
  }

  // Emissão de NFS-e (POST via HTML Form URL-Encoded ou JSON)
  if (req.method === "POST") {
    const ref = String(req.headers["x-focusnfe-ref"] || ("nfse_" + Date.now())).trim();
    if (!/^[a-zA-Z0-9_-]{3,80}$/.test(ref)) {
      return res.status(400).json({ erro: "Referência fiscal inválida." });
    }

    const payload = parseNestedBody(req.body);
    delete payload.ref;
    delete payload.ambiente;

    if (!payload.prestador?.cnpj || !payload.prestador?.inscricao_municipal) {
      return res.status(400).json({
        erro: "Dados de faturamento incompletos: preencha o CNPJ e a Inscrição Municipal da clínica nas Configurações."
      });
    }

    try {
      const focusResp = await fetch(`${baseUrl}/v2/nfse?ref=${encodeURIComponent(ref)}`, {
        method: "POST",
        headers: {
          Authorization: authHeader,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });

      const data = await focusResp.json();
      return res.status(focusResp.status).json(data);
    } catch (error) {
      return res.status(502).json({ erro: "Falha de comunicação com a API FocusNFE.", detalhe: error.message });
    }
  }

  return res.status(405).json({ erro: "Método não permitido." });
}

/* Reconstrói objetos aninhados vindos de application/x-www-form-urlencoded (protocolo HTML) */
function parseNestedBody(body) {
  if (!body || typeof body !== "object") return {};
  const result = {};
  for (const [rawKey, value] of Object.entries(body)) {
    const keys = rawKey.replace(/\]/g, "").split("[");
    let cur = result;
    for (let i = 0; i < keys.length - 1; i++) {
      if (keys[i] === "__proto__" || keys[i] === "constructor" || keys[i] === "prototype") return {};
      if (!cur[keys[i]] || typeof cur[keys[i]] !== "object") cur[keys[i]] = {};
      cur = cur[keys[i]];
    }
    const last = keys[keys.length - 1];
    if (last === "__proto__" || last === "constructor" || last === "prototype") return {};
    cur[last] = value;
  }
  return result;
}
