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

async function nominatim(q: string) {
  try { const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(q)}`, { headers: UA }); if (r.ok) { const j: any = await r.json(); if (j?.[0]) return { lat: +j[0].lat, lng: +j[0].lon }; } } catch { /* segue */ }
  return null;
}

export const geocodificarEnvios = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { de?: string; ate?: string; chave?: string; lote?: number }) => d ?? {})
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    const { data: gestor } = await sb.rpc("is_gestor", { _user_id: context.userId });
    if (gestor !== true) throw new Error("Somente a gestão atualiza o mapa de entregas.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let q = supabaseAdmin.from("log_envios").select("id, chave, origem_destino, cidade, uf, cep, modal").is("lat", null).not("origem_destino", "is", null);
    if (data.chave) q = q.eq("chave", data.chave);
    else { if (data.de) q = q.gte("data", data.de); if (data.ate) q = q.lte("data", data.ate); }
    const { data: pend } = await q.order("data", { ascending: false }).limit(200);
    const todos = (pend ?? []) as any[]; const lote = todos.slice(0, Math.min(25, data.lote ?? 15));
    let ok = 0; const falhas: string[] = [];
    for (const e of lote) {
      const rua = ruaDoDestino(e.origem_destino);
      const cidade = e.cidade || (e.uf === "SP" || !e.uf ? "São Paulo" : null);
      const cep = String(e.cep ?? "").replace(/\D/g, "");
      let g = rua ? await nominatim([rua, cidade, e.uf].filter(Boolean).join(", ")) : null;
      if (!g && cep.length === 8) {
        try { const r = await fetch(`https://brasilapi.com.br/api/cep/v2/${cep}`); if (r.ok) { const j: any = await r.json(); const c = j?.location?.coordinates; if (c?.latitude && c?.longitude) g = { lat: +c.latitude, lng: +c.longitude }; else if (j?.street) { await espera(1100); g = await nominatim([j.street, j.city, j.state].filter(Boolean).join(", ")); } } } catch { /* segue */ }
      }
      if (!g && cidade) { await espera(1100); g = await nominatim([cidade, e.uf, "Brasil"].filter(Boolean).join(", ")); }
      if (g) { await supabaseAdmin.from("log_envios").update({ lat: g.lat, lng: g.lng, cidade: e.cidade ?? cidade } as any).eq("id", e.id); ok++; } else falhas.push(rua || e.origem_destino);
      await espera(1100);
    }
    return { processados: lote.length, localizados: ok, restantes: Math.max(0, todos.length - lote.length) + (lote.length - ok), falhas: falhas.slice(0, 5) };
  });
