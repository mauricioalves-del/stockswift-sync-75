// Rota própria na Grande SP (servidor): localiza cada entrega no mapa e monta as rotas do período —
// agrupamento por região e jornada (regras em rota-propria.ts) e ordem/km/tempo reais pelo OSRM, saindo e voltando à fábrica.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { haversineKm, lerConfigRota, planejar, somaHora, type PontoRota } from "./rota-propria";

const OSRM = "https://router.project-osrm.org";
const UA = { "User-Agent": "Magio-Logistica/1.0 (rota-propria)" };
const uuid = (v: unknown) => /^[0-9a-f-]{36}$/i.test(String(v ?? ""));
const hojeSP = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);

async function exigirGestor(context: any) {
  const { data } = await (context.supabase as any).rpc("is_gestor", { _user_id: context.userId });
  if (data !== true) throw new Error("Somente a gestão planeja rotas do lote.");
}
async function origemFabrica() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const cfg = (await (supabaseAdmin as any).from("app_config").select("valor").eq("chave", "log_origem").maybeSingle()).data?.valor as any;
  if (!cfg?.lat || !cfg?.lng) throw new Error("Origem da fábrica não cadastrada (Cadastros de transporte › Origem).");
  return { nome: String(cfg.nome ?? "Fábrica"), lat: +cfg.lat, lng: +cfg.lng };
}

/** Localiza uma entrega no mapa. Resultado a mais de 100 km da fábrica é descartado (rua homônima em outra cidade) e cai no CEP. */
export const geocodificarItemLote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { itemId: string; forcar?: boolean }) => { if (!d || !uuid(d.itemId)) throw new Error("Item inválido."); return { itemId: d.itemId, forcar: !!d.forcar }; })
  .handler(async ({ data, context }) => {
    await exigirGestor(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const adm = supabaseAdmin as any;
    const { data: it } = await adm.from("log_lote_itens").select("id, endereco, numero, bairro, cidade, uf, cep, lat, lng").eq("id", data.itemId).maybeSingle();
    if (!it) throw new Error("Entrega não encontrada.");
    if (it.lat != null && it.lng != null && !data.forcar) return { ok: true, lat: it.lat, lng: it.lng };
    const origem = await origemFabrica();
    const { geocodificar } = await import("./roteirizacao.functions");
    let g = await geocodificar({ endereco: it.endereco, numero: it.numero, bairro: it.bairro, cep: it.cep, cidade: it.cidade ?? "São Paulo", uf: it.uf ?? "SP" });
    if (g && haversineKm(origem, g) > 100) g = null;
    if (!g) {
      const cep = String(it.cep ?? "").replace(/\D/g, "");
      try { const r = await fetch(`https://brasilapi.com.br/api/cep/v2/${cep}`); if (r.ok) { const j: any = await r.json(); const c = j?.location?.coordinates; if (c?.latitude && c?.longitude) g = { lat: +c.latitude, lng: +c.longitude }; } } catch { /* segue */ }
      if (g && haversineKm(origem, g) > 100) g = null;
    }
    if (!g) { await adm.from("log_lote_itens").update({ geo_erro: "Endereço não localizado no mapa — revise rua, número e CEP" }).eq("id", it.id); return { ok: false }; }
    await adm.from("log_lote_itens").update({ lat: g.lat, lng: g.lng, geo_erro: null }).eq("id", it.id);
    return { ok: true, lat: g.lat, lng: g.lng };
  });

/** Monta as rotas próprias do lote no período: apaga o plano anterior e grava rotas + sequência/horário de cada entrega. */
export const planejarRotasLote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { loteId: string; config: Record<string, unknown> }) => { if (!d || !uuid(d.loteId)) throw new Error("Lote inválido."); return { loteId: d.loteId, config: d.config ?? {} }; })
  .handler(async ({ data, context }) => {
    await exigirGestor(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const adm = supabaseAdmin as any;
    const cfg = lerConfigRota(data.config as any, hojeSP());
    if (cfg.fim < cfg.inicio) throw new Error("A data final do período é anterior à inicial.");
    const origem = await origemFabrica();
    const { data: lote } = await adm.from("log_lotes_cotacao").select("id, parametros").eq("id", data.loteId).maybeSingle();
    if (!lote) throw new Error("Lote não encontrado.");
    const { data: itens } = await adm.from("log_lote_itens").select("id, lat, lng").eq("lote_id", data.loteId).eq("modo", "ROTA_PROPRIA").limit(2000);
    const pts: PontoRota[] = (itens ?? []).filter((i: any) => i.lat != null && i.lng != null).map((i: any) => ({ id: i.id, lat: +i.lat, lng: +i.lng }));
    const semMapa = (itens ?? []).length - pts.length;
    if (!pts.length) throw new Error("Nenhuma entrega de rota própria localizada no mapa. Localize os endereços primeiro.");

    const plano = planejar(pts, origem, cfg);
    // limpa o plano anterior
    await adm.from("log_lote_itens").update({ rota_id: null, rota_seq: null, rota_eta: null }).eq("lote_id", data.loteId);
    await adm.from("log_lote_rotas").delete().eq("lote_id", data.loteId);

    const fator = 1 + cfg.folga_transito_pct / 100; const lim = cfg.jornada_h * 60;
    const rotas: any[] = [];
    for (const r of plano.rotas) {
      let ordenados = r.pontos, legsMin: number[] = [], km: number | null = null, dirMin: number | null = null, geometria: any = null;
      try {
        const coords = [origem, ...r.pontos].map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(";");
        const resp = await fetch(`${OSRM}/trip/v1/driving/${coords}?source=first&roundtrip=true&overview=simplified&geometries=geojson&steps=false`, { headers: UA });
        const j: any = resp.ok ? await resp.json() : null;
        if (j?.code === "Ok" && j.trips?.[0]) {
          const trip = j.trips[0];
          ordenados = r.pontos.map((p, i) => ({ p, pos: j.waypoints[i + 1].waypoint_index })).sort((a, b) => a.pos - b.pos).map((x) => x.p);
          legsMin = (trip.legs ?? []).map((l: any) => (l.duration / 60) * fator);
          km = Math.round(trip.distance / 100) / 10; dirMin = (trip.duration / 60) * fator; geometria = trip.geometry;
        }
      } catch { /* sem OSRM: mantém a ordem angular e a estimativa */ }
      if (dirMin == null) { legsMin = []; }
      const duracao = Math.round(dirMin != null ? dirMin + ordenados.length * cfg.parada_min : r.estimativa_min);
      // horário previsto em cada entrega: saída + trechos + paradas anteriores
      let t = 0; const etas = ordenados.map((_, i) => { t += legsMin[i] ?? 0; const eta = somaHora(cfg.saida, t); t += cfg.parada_min; return eta; });
      const ins = await adm.from("log_lote_rotas").insert({
        lote_id: data.loteId, ordem: r.ordem, dia: r.dia, veiculo: r.veiculo, paradas: ordenados.length, km_total: km, duracao_min: duracao,
        saida: cfg.saida, retorno: somaHora(cfg.saida, duracao), acima_jornada: duracao > lim, geometria,
      }).select("id").single();
      if (ins.error) throw new Error(ins.error.message);
      await Promise.all(ordenados.map((p, i) => adm.from("log_lote_itens").update({ rota_id: ins.data.id, rota_seq: i + 1, rota_eta: etas[i] }).eq("id", p.id)));
      rotas.push({ ordem: r.ordem, dia: r.dia, paradas: ordenados.length, km, duracao_min: duracao });
    }
    await adm.from("log_lotes_cotacao").update({ parametros: { ...(lote.parametros ?? {}), rota: cfg } }).eq("id", data.loteId);
    return { rotas: rotas.length, dias_usados: new Set(rotas.map((r) => r.dia).filter(Boolean)).size, dias_periodo: plano.dias.length, sem_dia: rotas.filter((r) => !r.dia).length, sem_mapa: semMapa, km_total: Math.round(rotas.reduce((s, r) => s + (r.km ?? 0), 0) * 10) / 10 };
  });
