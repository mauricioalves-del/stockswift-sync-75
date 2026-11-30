// Cliente da API do Melhor Envio (servidor). Segredos no Lovable:
//   MELHOR_ENVIO_TOKEN (obrigatório) — token de acesso da conta (Área Dev / Permissões de acesso)
//   MELHOR_ENVIO_AMBIENTE (opcional) — "sandbox" ou "producao" (padrão: producao)
//   MELHOR_ENVIO_EMAIL (opcional) — e-mail técnico enviado no User-Agent, exigido pelo Melhor Envio
export function configMelhorEnvio() {
  const token = (process.env["MELHOR_ENVIO_TOKEN"] ?? "").trim();
  const sandbox = (process.env["MELHOR_ENVIO_AMBIENTE"] ?? "").trim().toLowerCase() === "sandbox";
  const base = sandbox ? "https://sandbox.melhorenvio.com.br" : "https://melhorenvio.com.br";
  const email = (process.env["MELHOR_ENVIO_EMAIL"] ?? "logistica@magiochocolates.com.br").trim();
  return { token, sandbox, base, email, ok: token.length > 20 };
}

export async function chamarMelhorEnvio<T = any>(caminho: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const c = configMelhorEnvio();
  if (!c.ok) throw new Error("Integração com o Melhor Envio não configurada: cadastre o segredo MELHOR_ENVIO_TOKEN no Lovable.");
  const r = await fetch(`${c.base}${caminho}`, {
    method: init.method ?? "GET",
    headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${c.token}`, "User-Agent": `Stock Savvy Magio (${c.email})` },
    body: init.body != null ? JSON.stringify(init.body) : undefined,
  });
  const txt = await r.text(); let j: any = null; try { j = txt ? JSON.parse(txt) : null; } catch { j = { message: txt.slice(0, 200) }; }
  if (r.status === 401) throw new Error("Melhor Envio recusou o token (não autenticado). Gere um novo token e atualize o segredo MELHOR_ENVIO_TOKEN.");
  if (!r.ok) throw new Error(`Melhor Envio respondeu ${r.status}: ${j?.message ?? JSON.stringify(j?.errors ?? j).slice(0, 200)}`);
  return j as T;
}
