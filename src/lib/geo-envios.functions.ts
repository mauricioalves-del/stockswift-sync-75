// Geocodifica os envios do histórico (lat/lng) a partir do endereço de entrega, para o Mapa de entregas.
// Nominatim (OpenStreetMap, 1 consulta/s) e, sem resultado, o CEP pela BrasilAPI. Processa em lotes curtos.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const UA = { "User-Agent": "Magio-Logistica/1.0 (mapa-entregas)" };
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Trecho de rua do destino ("origem > destino"): prefere o segmento com logradouro. */
export function ruaDoDestino(od: string | null | undefined): string {
  const s = String(od ?? ""); const d = (s.includes(">") ? s.slice(s.lastIndexOf(">") + 1) : s).trim();
  const partes = d.split(/\s+-\s+|\s*·\s*/).map((x) => x.replace(/\s*,\s*$/, "").trim()).filter(Boolean);
  const rua = partes.find((p) => /\b(rua|r\.|av\.?|avenida|alameda|al\.|travessa|tv\.|pra[çc]a|estrada|rodovia|largo)\b/i.test(p)) ?? partes[0] ?? "";
  return rua.replace(/\s*,\s*conjun.*$/i, "").replace(/\s+,/g, ",").trim();
}

/** CEP pelo logradouro (ViaCEP): escolhe a faixa de numeração que contém o número, quando houver. */
export function escolherFaixa(lista: any[], numero: number | null): any | null {
  if (!lista.length) return null;
  if (numero == null) return lista[0];
  for (const x of lista) {
    const c = String(x.complemento ?? "").toLowerCase(); const ns = (c.match(/\d+/g) ?? []).map(Number);
    const impar = /ímpar|impar/.test(c), par = /lado par/.test(c);
    if ((impar && numero % 2 === 0) || (par && numero % 2 === 1)) continue;
    if (/até/.test(c) && ns.length && numero <= ns[0]) return x;
    if (/ao fim/.test(c) && ns.length && numero >= ns[0]) return x;
    if (/^de \d+/.test(c) && ns.length >= 2 && !/ao fim/.test(c) && numero >= ns[0] && numero <= ns[ns.length - 1]) return x;
    if (!ns.length && !impar && !par) return x;
  }
  return lista[0];
}
async function cepPorEndereco(rua: string, cidade: string, uf: string): Promise<{ cep: string; cidade: string } | null> {
  const m = rua.match(/^(.*?)(?:[,\s]+(?:n[ºo°]?\s*)?(\d+)\b.*)?$/i); if (!m) return null;
  const abrev: [RegExp, string][] = [[/\bbrig\.?\s/i, "Brigadeiro "], [/\bdes\.?\s/i, "Desembargador "], [/\bprof\.?\s/i, "Professor "], [/\bdr\.?\s/i, "Doutor "], [/\bcel\.?\s/i, "Coronel "], [/\bpres\.?\s/i, "Presidente "], [/\beng\.?\s/i, "Engenheiro "]];
  let base = m[1].replace(/^(rua|r\.|avenida|av\.?|alameda|al\.|travessa|tv\.|pra[çc]a|estrada|largo)\s+/i, "");
  for (const [re, t] of abrev) base = base.replace(re, t);
  const nome = base.replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim();
  if (nome.length < 3) return null;
  try {
    const r = await fetch(`https://viacep.com.br/ws/${encodeURIComponent(uf)}/${encodeURIComponent(cidade)}/${encodeURIComponent(nome)}/json/`);
    if (!r.ok) return null; const j: any = await r.json(); if (!Array.isArray(j) || !j.length) return null;
    const alvo = j.filter((x: any) => String(x.logradouro ?? "").toLowerCase().includes(nome.toLowerCase().split(" ").pop()!));
    const x = escolherFaixa(alvo.length ? alvo : j, m[2] ? Number(m[2]) : null);
    return x?.cep ? { cep: String(x.cep).replace(/\D/g, ""), cidade: x.localidade } : null;
  } catch { return null; }
}

async function nominatim(q: string) {
  try { const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(q)}`, { headers: UA }); if (r.ok) { const j: any = await r.json(); if (j?.[0]) return { lat: +j[0].lat, lng: +j[0].lon }; } } catch { /* segue */ }
  return null;
}

export const geocodificarEnvios = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { de?: string; ate?: string; chave?: string; lote?: number; pular?: number }) => d ?? {})
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    const { data: gestor } = await sb.rpc("is_gestor", { _user_id: context.userId });
    if (gestor !== true) throw new Error("Somente a gestão atualiza o mapa de entregas.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let q = supabaseAdmin.from("log_envios").select("id, chave, origem_destino, cidade, uf, cep, modal, lat").or("lat.is.null,cep.is.null").not("origem_destino", "is", null);
    if (data.chave) q = q.eq("chave", data.chave);
    else { if (data.de) q = q.gte("data", data.de); if (data.ate) q = q.lte("data", data.ate); }
    const n = Math.min(25, data.lote ?? 15), de = Math.max(0, data.pular ?? 0);
    const { data: pend } = await q.order("data", { ascending: false }).order("id").range(de, de + n - 1);
    const lote = (pend ?? []) as any[];
    let ok = 0; const falhas: string[] = [];
    for (const e of lote) {
      const rua = ruaDoDestino(e.origem_destino);
      const cidade = e.cidade || (e.uf === "SP" || !e.uf ? "São Paulo" : null);
      let cep = String(e.cep ?? "").replace(/\D/g, "");
      const destinoFabrica = /(^|>)\s*MAGIO\s*$/i.test(String(e.origem_destino ?? ""));
      // CEP pelo logradouro (ViaCEP) quando ainda não houver
      if (cep.length !== 8 && rua && cidade && !destinoFabrica) {
        const c = await cepPorEndereco(rua, cidade, e.uf || "SP");
        if (c) { cep = c.cep; await supabaseAdmin.from("log_envios").update({ cep: c.cep, cidade: c.cidade || cidade } as any).eq("id", e.id); }
      }
      if (e.lat != null) { if (cep.length === 8 || destinoFabrica) ok++; else falhas.push(rua || e.origem_destino); await espera(300); continue; }
      let g = rua ? await nominatim([rua, cidade, e.uf].filter(Boolean).join(", ")) : null;
      if (!g && cep.length === 8) {
        try { const r = await fetch(`https://brasilapi.com.br/api/cep/v2/${cep}`); if (r.ok) { const j: any = await r.json(); const c = j?.location?.coordinates; if (c?.latitude && c?.longitude) g = { lat: +c.latitude, lng: +c.longitude }; else if (j?.street) { await espera(1100); g = await nominatim([j.street, j.city, j.state].filter(Boolean).join(", ")); } } } catch { /* segue */ }
      }
      if (!g && cidade) { await espera(1100); g = await nominatim([cidade, e.uf, "Brasil"].filter(Boolean).join(", ")); }
      if (g) { await supabaseAdmin.from("log_envios").update({ lat: g.lat, lng: g.lng, cidade: e.cidade ?? cidade } as any).eq("id", e.id); ok++; } else falhas.push(rua || e.origem_destino);
      await espera(1100);
    }
    return { processados: lote.length, localizados: ok, falhas: falhas.slice(0, 5) };
  });
