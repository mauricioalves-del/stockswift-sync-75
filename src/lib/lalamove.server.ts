// Cliente da API da Lalamove v3 (servidor). Segredos no Lovable:
//   LALAMOVE_API_KEY e LALAMOVE_API_SECRET (obrigatórios) — chaves da conta empresarial (portal de desenvolvedores)
//   LALAMOVE_AMBIENTE (opcional) — "sandbox" ou "producao" (padrão: producao). No sandbox os preços são fictícios.
import { createHmac, randomUUID } from "node:crypto";

export function configLalamove() {
  const key = (process.env["LALAMOVE_API_KEY"] ?? "").trim();
  const secret = (process.env["LALAMOVE_API_SECRET"] ?? "").trim();
  const sandbox = (process.env["LALAMOVE_AMBIENTE"] ?? "").trim().toLowerCase() === "sandbox";
  return { key, secret, sandbox, base: sandbox ? "https://rest.sandbox.lalamove.com" : "https://rest.lalamove.com", ok: key.length > 5 && secret.length > 5 };
}

export async function chamarLalamove<T = any>(metodo: "GET" | "POST", caminho: string, corpo?: unknown): Promise<T> {
  const c = configLalamove();
  if (!c.ok) throw new Error("Lalamove não configurada: cadastre LALAMOVE_API_KEY e LALAMOVE_API_SECRET nos segredos do Lovable.");
  const body = corpo != null ? JSON.stringify(corpo) : "";
  const ts = Date.now().toString();
  const assinatura = createHmac("sha256", c.secret).update(`${ts}\r\n${metodo}\r\n${caminho}\r\n\r\n${body}`).digest("hex");
  const r = await fetch(`${c.base}${caminho}`, {
    method: metodo,
    headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: `hmac ${c.key}:${ts}:${assinatura}`, Market: "BR", "Request-ID": randomUUID() },
    body: metodo === "POST" ? body : undefined,
  });
  const t = await r.text(); let j: any = null; try { j = t ? JSON.parse(t) : null; } catch { j = { message: t.slice(0, 200) }; }
  if (r.status === 401) throw new Error("Lalamove recusou as chaves (não autenticado). Confira LALAMOVE_API_KEY e LALAMOVE_API_SECRET.");
  if (!r.ok) { const e = j?.errors?.[0]; throw new Error(`Lalamove ${r.status}: ${e?.message ?? e?.id ?? j?.message ?? "erro"}`); }
  return j as T;
}

let servicosCache: { em: number; lista: { key: string; descricao: string }[] } | null = null;
/** Serviços (veículos) da Lalamove em São Paulo, pela API de cidades (cache de 6 h). */
export async function servicosSaoPaulo(): Promise<{ key: string; descricao: string }[]> {
  if (servicosCache && Date.now() - servicosCache.em < 6 * 3600_000) return servicosCache.lista;
  const r: any = await chamarLalamove("GET", "/v3/cities");
  const cidades: any[] = r?.data ?? [];
  const sp = cidades.find((c) => /s[aã]o paulo/i.test(String(c?.name ?? ""))) ?? cidades[0];
  const lista = ((sp?.services ?? []) as any[]).map((s) => ({ key: String(s.key), descricao: String(s.description ?? s.key) }));
  servicosCache = { em: Date.now(), lista };
  return lista;
}
