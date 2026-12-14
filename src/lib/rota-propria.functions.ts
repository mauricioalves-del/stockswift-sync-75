// Rota própria na Grande SP (servidor): localiza cada entrega no mapa e monta as rotas do período —
// agrupamento por região e jornada (regras em rota-propria.ts) e ordem/km/tempo reais pelo OSRM, saindo e voltando à fábrica.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { agruparParadas, chaveLocal, haversineKm, lerConfigRota, planejar, somaHora, type PontoRota, type Regiao } from "./rota-propria";
import { chaveOpcao, estadoSP, grandeSP, type Cotacao } from "./cotacao-lote";
import { auditarEndereco, cidadeIgual, semelhancaRua, type DadosCep } from "./endereco";
import { caixaDe, pracasDoOverpass, pracasNaRota, type Praca } from "./pedagios";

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

/** Consulta o CEP (ViaCEP; BrasilAPI de reserva, que às vezes traz a posição). */
async function dadosCep(cep: string): Promise<(DadosCep & { pos: { lat: number; lng: number } | null }) | null> {
  if (cep.length !== 8) return null;
  let d: (DadosCep & { pos: { lat: number; lng: number } | null }) | null = null;
  try { const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`); if (r.ok) { const j: any = await r.json(); if (!j?.erro) d = { logradouro: j.logradouro || null, bairro: j.bairro || null, cidade: j.localidade || null, uf: j.uf || null, pos: null }; } } catch { /* segue */ }
  try {
    const r = await fetch(`https://brasilapi.com.br/api/cep/v2/${cep}`);
    if (r.ok) { const j: any = await r.json(); const c = j?.location?.coordinates; const pos = c?.latitude && c?.longitude ? { lat: +c.latitude, lng: +c.longitude } : null;
      d = d ? { ...d, pos } : { logradouro: j.street || null, bairro: j.neighborhood || null, cidade: j.city || null, uf: j.state || null, pos }; }
  } catch { /* segue */ }
  return d;
}
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Nominatim: rua + número na cidade do CEP; só aceita resultado na mesma rua e na mesma cidade (prefere o trecho do CEP). */
async function localizarRua(rua: string, numero: string | null, cidade: string, uf: string, cep: string, perto: { lat: number; lng: number } | null = null) {
  const tenta = async (qs: string) => {
    await espera(1100); // política de uso do Nominatim: 1 consulta por segundo
    try { const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=8&countrycodes=br&${qs}`, { headers: UA }); return r.ok ? ((await r.json()) as any[]) : []; } catch { return []; }
  };
  const escolhe = (rs: any[]) => {
    const ok = rs.filter((x) => { const a = x.address ?? {}; const via = a.road ?? a.pedestrian ?? a.footway ?? x.name; const cid = a.city ?? a.town ?? a.village ?? a.municipality;
      return semelhancaRua(rua, via) >= 0.6 && (!cid || cidadeIgual(cid, cidade)); });
    const c5 = cep.slice(0, 5); const fmt = `${cep.slice(0, 5)}-${cep.slice(5)}`;
    // mesma rua em vários trechos/bairros: o trecho do CEP; senão o do mesmo começo de CEP; senão o mais perto do ponto do CEP
    const porCep = ok.find((x) => x.address?.postcode === fmt) ?? ok.find((x) => String(x.address?.postcode ?? "").replace(/\D/g, "").startsWith(c5));
    if (porCep) return porCep;
    if (perto && ok.length > 1) return [...ok].sort((a, b) => haversineKm(perto, { lat: +a.lat, lng: +a.lon }) - haversineKm(perto, { lat: +b.lat, lng: +b.lon }))[0];
    return ok[0] ?? null;
  };
  let r = escolhe(await tenta(`street=${encodeURIComponent([numero, rua].filter(Boolean).join(" "))}&city=${encodeURIComponent(cidade)}&state=${encodeURIComponent(uf)}`));
  if (!r) r = escolhe(await tenta(`q=${encodeURIComponent([rua, cidade, uf].filter(Boolean).join(", "))}`));
  return r ? { lat: +r.lat, lng: +r.lon, exato: r.addresstype === "building" || r.type === "house" || !!r.address?.house_number } : null;
}

/** Sem achar a rua: a área do CEP no mapa (Nominatim, mesma cidade); por último a posição da BrasilAPI (que muitas
 *  vezes é o centro da cidade). */
async function pontoDoCep(cep: string, cidade: string | null | undefined, dc?: { pos: { lat: number; lng: number } | null } | null) {
  if (cep.length !== 8) return null;
  await espera(1100);
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=3&countrycodes=br&postalcode=${cep.slice(0, 5)}-${cep.slice(5)}`, { headers: UA });
    const rs: any[] = r.ok ? await r.json() : [];
    const x = rs.find((y) => { const ad = y.address ?? {}; const cid = ad.city ?? ad.town ?? ad.village ?? ad.municipality; return !cid || !cidade || cidadeIgual(cid, cidade); });
    if (x) return { lat: +x.lat, lng: +x.lon };
  } catch { /* segue */ }
  const d = dc === undefined ? await dadosCep(cep) : dc;
  return d?.pos ?? null;
}

/** Audita e localiza uma entrega: confere rua × CEP (o CEP é a referência), localiza pelo nome oficial da rua na cidade
 *  do CEP e, sem achar a rua, usa a posição do CEP. Grava o resultado da auditoria na entrega. */
export const geocodificarItemLote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { itemId: string; forcar?: boolean }) => { if (!d || !uuid(d.itemId)) throw new Error("Item inválido."); return { itemId: d.itemId, forcar: !!d.forcar }; })
  .handler(async ({ data, context }) => {
    await exigirGestor(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const adm = supabaseAdmin as any;
    const { data: it } = await adm.from("log_lote_itens").select("id, endereco, numero, bairro, cidade, uf, cep, lat, lng, geo_status").eq("id", data.itemId).maybeSingle();
    if (!it) throw new Error("Entrega não encontrada.");
    if (it.lat != null && it.lng != null && it.geo_status && !data.forcar) return { ok: true, status: it.geo_status };
    const cep = String(it.cep ?? "").replace(/\D/g, "").padStart(8, "0");
    const dc = await dadosCep(cep);
    const a = auditarEndereco(it, dc);
    const num = String(it.numero ?? "").match(/\d+/)?.[0] ?? null;
    let g: { lat: number; lng: number; exato?: boolean } | null = a.rua ? await localizarRua(a.rua, num, a.cidade || it.cidade || "São Paulo", a.uf || it.uf || "SP", cep, dc?.pos ?? null) : null;
    // rua divergente: tenta também a rua do CEP (o CEP costuma estar certo quando a rua veio errada/abreviada demais)
    if (!g && a.status === "DIVERGENTE" && dc?.logradouro) g = await localizarRua(dc.logradouro, num, a.cidade, a.uf, cep, dc?.pos ?? null);
    let fonte = g ? (g.exato ? "número" : "rua") : null;
    if (!g) { g = await pontoDoCep(cep, a.cidade || it.cidade, dc); if (g) fonte = "CEP"; }
    const extra = { geo_status: a.status, geo_obs: a.obs, geo_fonte: fonte, cep_logradouro: dc?.logradouro ?? null, cep_bairro: dc?.bairro ?? null, cep_cidade: dc?.cidade ?? null };
    if (!g) { await adm.from("log_lote_itens").update({ ...extra, lat: null, lng: null, geo_erro: "Endereço não localizado no mapa — revise rua, número e CEP" }).eq("id", it.id); return { ok: false, status: a.status }; }
    await adm.from("log_lote_itens").update({ ...extra, lat: g.lat, lng: g.lng, geo_erro: null }).eq("id", it.id);
    return { ok: true, status: a.status, fonte };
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
    // entrega que o motorista já deu baixa como entregue não entra num novo planejamento
    const { data: itens } = await adm.from("log_lote_itens").select("id, lat, lng, cep").eq("lote_id", data.loteId).eq("modo", "ROTA_PROPRIA").or("entrega_status.is.null,entrega_status.neq.ENTREGUE").limit(2000);
    const pts: PontoRota[] = (itens ?? []).filter((i: any) => i.lat != null && i.lng != null).map((i: any) => ({ id: i.id, lat: +i.lat, lng: +i.lng, cep: i.cep, regiao: (grandeSP(i.cep) ? "GRANDE_SP" : "INTERIOR") as Regiao }));
    const semMapa = (itens ?? []).length - pts.length;
    if (!pts.length) throw new Error("Nenhuma entrega de rota própria localizada no mapa. Localize os endereços primeiro.");

    const plano = planejar(pts, origem, cfg);
    // limpa o plano anterior
    await adm.from("log_lote_itens").update({ rota_id: null, rota_seq: null, rota_eta: null }).eq("lote_id", data.loteId);
    await adm.from("log_lote_rotas").delete().eq("lote_id", data.loteId);

    const fator = 1 + cfg.folga_transito_pct / 100; const lim = cfg.jornada_h * 60;
    const rotas: any[] = [];
    for (const r of plano.rotas) {
      let kmVolta: number | null = null, fracVolta: number | null = null;
      // pedidos no mesmo endereço viram uma parada só: o mapa ordena as paradas e cada parada leva todos os seus pedidos
      const grupos = agruparParadas(r.pontos);
      let ordenados = r.pontos, legsMin: number[] = [], km: number | null = null, dirMin: number | null = null, geometria: any = null, completa: [number, number][] | null = null;
      try {
        const coords = [origem, ...grupos].map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(";");
        const resp = await fetch(`${OSRM}/trip/v1/driving/${coords}?source=first&roundtrip=true&overview=full&geometries=geojson&steps=false`, { headers: UA });
        const j: any = resp.ok ? await resp.json() : null;
        if (j?.code === "Ok" && j.trips?.[0]) {
          const trip = j.trips[0];
          ordenados = grupos.map((g, i) => ({ g, pos: j.waypoints[i + 1].waypoint_index })).sort((a, b) => a.pos - b.pos).flatMap((x) => x.g.itens);
          legsMin = (trip.legs ?? []).map((l: any) => (l.duration / 60) * fator);
          // volta à fábrica: último trecho do circuito (última entrega → origem)
          const ult = (trip.legs ?? []).at(-1); kmVolta = ult ? Math.round(ult.distance / 100) / 10 : null; fracVolta = ult && trip.distance ? 1 - ult.distance / trip.distance : null;
          km = Math.round(trip.distance / 100) / 10; dirMin = (trip.duration / 60) * fator; geometria = trip.geometry;
          completa = trip.geometry?.coordinates ?? null; // traçado completo só para achar pedágios; no banco vai o reduzido
          if (completa && completa.length > 1500) { const passo = Math.ceil(completa.length / 1500); geometria = { ...trip.geometry, coordinates: completa.filter((_: any, k: number) => k % passo === 0 || k === completa!.length - 1) }; }
        }
      } catch { /* sem OSRM: mantém a ordem angular e a estimativa */ }
      if (dirMin == null) { legsMin = []; }
      const nParadas = agruparParadas(ordenados).length;
      const duracao = Math.round(dirMin != null ? dirMin + nParadas * cfg.parada_min : r.estimativa_min);
      // horário previsto em cada entrega: saída + trechos + paradas anteriores (pedidos da mesma parada têm o mesmo horário)
      let t = 0, k = -1, eta = cfg.saida; const etas = ordenados.map((p, i) => {
        if (i === 0 || chaveLocal(p) !== chaveLocal(ordenados[i - 1])) { if (k >= 0) t += cfg.parada_min; k++; t += legsMin[k] ?? 0; eta = somaHora(cfg.saida, t); }
        return eta; });
      const ins = await adm.from("log_lote_rotas").insert({
        lote_id: data.loteId, ordem: r.ordem, regiao: r.regiao, setor: r.setor, dia: r.dia, veiculo: r.veiculo, paradas: ordenados.length, km_total: km, km_volta: kmVolta, duracao_min: duracao,
        saida: cfg.saida, retorno: somaHora(cfg.saida, duracao), acima_jornada: duracao > lim, geometria,
      }).select("id").single();
      if (ins.error) throw new Error(ins.error.message);
      await Promise.all(ordenados.map((p, i) => adm.from("log_lote_itens").update({ rota_id: ins.data.id, rota_seq: i + 1, rota_eta: etas[i] }).eq("id", p.id)));
      rotas.push({ id: ins.data.id, ordem: r.ordem, dia: r.dia, paradas: ordenados.length, km, duracao_min: duracao, coords: completa, fracVolta });
    }
    const ped = await pedagiosDasRotas(adm, rotas);
    await adm.from("log_lotes_cotacao").update({ parametros: { ...(lote.parametros ?? {}), rota: cfg } }).eq("id", data.loteId);
    return { rotas: rotas.length, dias_usados: new Set(rotas.map((r) => r.dia).filter(Boolean)).size, dias_periodo: plano.dias.length, sem_dia: rotas.filter((r) => !r.dia).length, sem_mapa: semMapa, pedagio_fonte: ped.fonte, pracas: ped.pracas, km_total: Math.round(rotas.reduce((s, r) => s + (r.km ?? 0), 0) * 10) / 10 };
  });

/** Pedágios das rotas: busca as praças no traçado (OpenStreetMap/Overpass; novas entram na tabela sem mexer em valores
 *  já editados) e grava, em cada rota, as praças cruzadas. Sem Overpass, usa as praças já cadastradas. */
async function pedagiosDasRotas(adm: any, rotas: { id: string; coords: [number, number][] | null; fracVolta?: number | null }[]) {
  const todas = rotas.flatMap((r) => r.coords ?? []);
  if (!todas.length) return { fonte: "sem traçado", pracas: 0 };
  const bb = caixaDe(todas, 0.01);
  let fonte = "tabela";
  try {
    const q = `[out:json][timeout:25];(node["barrier"="toll_booth"](${bb.s},${bb.w},${bb.n},${bb.e});node["highway"="toll_gantry"](${bb.s},${bb.w},${bb.n},${bb.e}););out;`;
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 20000);
    const r = await fetch("https://overpass-api.de/api/interpreter", { method: "POST", signal: ctl.signal, headers: { ...UA, "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: "data=" + encodeURIComponent(q) });
    clearTimeout(tm);
    if (r.ok) {
      const novas = pracasDoOverpass(((await r.json()) as any)?.elements ?? []);
      // praças novas entram na tabela; as já cadastradas mantêm os valores (editáveis) e ganham o sentido da cabine
      if (novas.length) await adm.from("log_pedagios").upsert(novas.map((p) => ({ ...p, fonte: "OpenStreetMap" })), { onConflict: "osm_id", ignoreDuplicates: true });
      const semSentido = novas.filter((p) => p.sentido);
      if (semSentido.length) { const { data: ex } = await adm.from("log_pedagios").select("osm_id").is("sentido", null).in("osm_id", semSentido.map((p) => p.osm_id));
        await Promise.all(((ex ?? []) as any[]).map((x) => adm.from("log_pedagios").update({ sentido: semSentido.find((p) => p.osm_id === x.osm_id)!.sentido }).eq("osm_id", x.osm_id))); }
      fonte = "OpenStreetMap";
    }
  } catch { /* Overpass fora: segue com a tabela */ }
  const { data: tab } = await adm.from("log_pedagios").select("osm_id, nome, operador, lat, lng, valor_carro, valor_moto, ativo, sentido")
    .gte("lat", bb.s).lte("lat", bb.n).gte("lng", bb.w).lte("lng", bb.e).limit(5000);
  const pracas: Praca[] = ((tab ?? []) as any[]).map((p) => ({ ...p, lat: +p.lat, lng: +p.lng }));
  let n = 0;
  for (const r of rotas) {
    if (!r.coords?.length) continue;
    // praça depois da última entrega = pedágio da volta à fábrica (entra no custo como as demais)
    const lista = pracasNaRota(r.coords, pracas).map((x) => ({ ...x, volta: r.fracVolta != null && (x.frac ?? 0) >= r.fracVolta - 0.002 })); n += lista.length;
    await adm.from("log_lote_rotas").update({ pedagios: lista, pedagios_em: new Date().toISOString() }).eq("id", r.id);
  }
  return { fonte, pracas: n };
}

/** Pedágios automáticos: rotas ainda sem cálculo (planejadas antes, ou com o traçado alterado) ganham o traçado completo
 *  pelo OSRM, na ordem das entregas (fábrica → entregas → fábrica), e as praças cruzadas. Também marca a região da rota. */
export const calcularPedagiosLote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { loteId: string; todas?: boolean }) => { if (!d || !uuid(d.loteId)) throw new Error("Lote inválido."); return { loteId: d.loteId, todas: !!d.todas }; })
  .handler(async ({ data, context }) => {
    await exigirGestor(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const adm = supabaseAdmin as any;
    const origem = await origemFabrica();
    const { data: lote } = await adm.from("log_lotes_cotacao").select("parametros").eq("id", data.loteId).maybeSingle();
    const cfg = lerConfigRota((lote as any)?.parametros?.rota ?? {}, hojeSP()); const fator = 1 + cfg.folga_transito_pct / 100;
    let q = adm.from("log_lote_rotas").select("id, km_total, saida").eq("lote_id", data.loteId);
    if (!data.todas) q = q.or("pedagios_em.is.null,km_total.is.null,km_volta.is.null");
    const { data: rs } = await q.limit(200);
    if (!rs?.length) return { rotas: 0, pracas: 0 };
    const rotas: { id: string; coords: [number, number][] | null; fracVolta?: number | null }[] = [];
    for (const r of rs as any[]) {
      const { data: its } = await adm.from("log_lote_itens").select("id, lat, lng, cep").eq("rota_id", r.id).order("rota_seq");
      const ps = ((its ?? []) as any[]).filter((i) => i.lat != null && i.lng != null);
      const regiao: Regiao = ps.filter((i) => grandeSP(i.cep)).length >= ps.length / 2 ? "GRANDE_SP" : "INTERIOR";
      let coords: [number, number][] | null = null; let extra: Record<string, unknown> = {}; let fracVolta: number | null = null;
      if (ps.length) {
        try {
          const grupos = agruparParadas(ps); // mesmo endereço = uma parada
          const pts = [origem, ...grupos, origem].map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(";");
          const resp = await fetch(`${OSRM}/route/v1/driving/${pts}?overview=full&geometries=geojson&steps=false`, { headers: UA });
          const j: any = resp.ok ? await resp.json() : null;
          if (j?.code === "Ok") {
            const rt = j.routes?.[0]; coords = rt?.geometry?.coordinates ?? null;
            const ult = (rt?.legs ?? []).at(-1); if (ult) { extra.km_volta = Math.round(ult.distance / 100) / 10; fracVolta = rt.distance ? 1 - ult.distance / rt.distance : null; }
            // rota que ficou sem km/tempo no planejamento (mapa fora do ar na hora): completa agora pelo mesmo traçado
            if (r.km_total == null && rt) {
              const dur = Math.round((rt.duration / 60) * fator + grupos.length * cfg.parada_min);
              let t = 0; const legs = (rt.legs ?? []).map((l: any) => (l.duration / 60) * fator);
              const etaGrupo = grupos.map((_, k) => { t += legs[k] ?? 0; const e = somaHora(r.saida ?? cfg.saida, t); t += cfg.parada_min; return e; });
              const etaDe = new Map(grupos.flatMap((g, k) => g.itens.map((i: any) => [i.id, etaGrupo[k]] as const)));
              const etas = ps.map((i) => etaDe.get(i.id));
              const geo = coords && coords.length > 1500 ? { ...rt.geometry, coordinates: coords.filter((_: any, k: number) => k % Math.ceil(coords!.length / 1500) === 0 || k === coords!.length - 1) } : rt.geometry;
              extra = { ...extra, km_total: Math.round(rt.distance / 100) / 10, duracao_min: dur, retorno: somaHora(r.saida ?? cfg.saida, dur), acima_jornada: dur > cfg.jornada_h * 60, geometria: geo };
              await Promise.all(ps.map((i, k) => adm.from("log_lote_itens").update({ rota_eta: etas[k] }).eq("id", i.id)));
            }
          }
        } catch { /* sem OSRM agora: tenta de novo na próxima abertura */ }
      }
      await adm.from("log_lote_rotas").update({ regiao, ...extra }).eq("id", r.id);
      if (coords) rotas.push({ id: r.id, coords, fracVolta });
    }
    const ped = await pedagiosDasRotas(adm, rotas);
    return { rotas: rotas.length, pracas: ped.pracas };
  });

/** Confirma os dados de entregas apontadas na auditoria (endereço × CEP): ficam como conferidas pela gestão e entram
 *  no planejamento. Sem posição no mapa, usa o ponto do CEP. Entrega do estado de SP vai para a rota própria (se não
 *  tem pedido ativo no Melhor Envio) e, se o lote já tem rotas, é encaixada na rota da mesma região em que o desvio é
 *  menor — a rota fica marcada para recalcular km, horários e pedágios. */
export const confirmarEnderecosLote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { loteId: string; ids: string[] }) => {
    if (!d || !uuid(d.loteId) || !Array.isArray(d.ids) || !d.ids.length || !d.ids.every(uuid)) throw new Error("Selecione as entregas a confirmar.");
    return { loteId: d.loteId, ids: d.ids.slice(0, 500) };
  })
  .handler(async ({ data, context }) => {
    await exigirGestor(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const adm = supabaseAdmin as any;
    const origem = await origemFabrica();
    const { data: its } = await adm.from("log_lote_itens").select("id, lat, lng, cep, uf, cidade, modo, me_status, rota_id").eq("lote_id", data.loteId).in("id", data.ids);
    const { data: rotas } = await adm.from("log_lote_rotas").select("id, regiao, paradas").eq("lote_id", data.loteId);
    let confirmados = 0, incluidos = 0; const semMapa: string[] = [];
    for (const it of (its ?? []) as any[]) {
      let pos = it.lat != null && it.lng != null ? { lat: +it.lat, lng: +it.lng } : null;
      const upd: Record<string, unknown> = { geo_confirmado_em: new Date().toISOString(), geo_confirmado_por: context.userId };
      if (!pos) { pos = await pontoDoCep(String(it.cep ?? "").replace(/\D/g, "").padStart(8, "0"), it.cidade); if (pos) Object.assign(upd, { lat: pos.lat, lng: pos.lng, geo_fonte: "CEP", geo_erro: null }); else semMapa.push(it.id); }
      const pedidoAtivo = !!it.me_status && it.me_status !== "CANCELADA";
      const modo = it.modo !== "ROTA_PROPRIA" && estadoSP(it) && !pedidoAtivo ? "ROTA_PROPRIA" : it.modo;
      if (modo !== it.modo) upd.modo = modo;
      const r = await adm.from("log_lote_itens").update(upd).eq("id", it.id);
      if (r.error) throw new Error(r.error.message);
      confirmados++;
      if (it.rota_id || !pos || modo !== "ROTA_PROPRIA" || !rotas?.length) continue;
      // encaixa na rota da mesma região (Grande SP / Interior) onde o desvio é menor
      const reg = grandeSP(it.cep) ? "GRANDE_SP" : "INTERIOR";
      const cand = (rotas as any[]).filter((x) => (x.regiao ?? "GRANDE_SP") === reg); const lista = cand.length ? cand : (rotas as any[]);
      let melhor: { rota: any; seq: any[]; pos: number; d: number } | null = null;
      for (const rt of lista) {
        const { data: ps } = await adm.from("log_lote_itens").select("id, lat, lng, rota_seq").eq("rota_id", rt.id).order("rota_seq");
        const seq = ((ps ?? []) as any[]).filter((x) => x.lat != null); const cs = [origem, ...seq.map((x) => ({ lat: +x.lat, lng: +x.lng })), origem];
        for (let k = 0; k < cs.length - 1; k++) { const d = haversineKm(cs[k], pos) + haversineKm(pos, cs[k + 1]) - haversineKm(cs[k], cs[k + 1]); if (!melhor || d < melhor.d) melhor = { rota: rt, seq: (ps ?? []) as any[], pos: k, d }; }
      }
      if (!melhor) continue;
      const depois = melhor.seq.filter((_, k) => k >= melhor!.pos);
      await Promise.all(depois.map((x) => adm.from("log_lote_itens").update({ rota_seq: Number(x.rota_seq) + 1 }).eq("id", x.id)));
      await adm.from("log_lote_itens").update({ rota_id: melhor.rota.id, rota_seq: melhor.pos + 1 }).eq("id", it.id);
      melhor.rota.paradas = Number(melhor.rota.paradas ?? 0) + 1;
      await adm.from("log_lote_rotas").update({ paradas: melhor.rota.paradas, km_total: null, km_volta: null, pedagios_em: null }).eq("id", melhor.rota.id);
      incluidos++;
    }
    return { confirmados, incluidos, sem_mapa: semMapa.length };
  });

/** SEDEX dos Correios entre as cotações do Melhor Envio da entrega (o SEDEX comum, não o 10/12/Hoje). */
export function sedexDe(cs: readonly Cotacao[] | null | undefined) {
  const ok = (cs ?? []).filter((c) => c.fonte === "MELHOR_ENVIO" && c.preco != null && !c.erro && /correios/i.test(c.transportadora));
  return ok.find((c) => /^sedex$/i.test(c.servico.trim())) ?? ok.find((c) => /^sedex\b(?!\s*(10|12|hoje))/i.test(c.servico.trim())) ?? null;
}

/** Tira entregas da rota própria e manda para o Melhor Envio com SEDEX (ex.: paradas fora de mão). A entrega fica marcada
 *  (fora_rota_motivo) para o replanejamento não trazê-la de volta; a rota é renumerada e marcada para recalcular km,
 *  horários e pedágios — rota que fica vazia é apagada. Não gera pedido no Melhor Envio. */
export const tirarDaRotaParaCorreios = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { loteId: string; ids: string[]; motivo?: string }) => {
    if (!d || !uuid(d.loteId) || !Array.isArray(d.ids) || !d.ids.length || !d.ids.every(uuid)) throw new Error("Selecione as entregas.");
    return { loteId: d.loteId, ids: d.ids.slice(0, 200), motivo: String(d.motivo ?? "").trim().slice(0, 200) || "Fora de mão: enviar pelos Correios (SEDEX)" };
  })
  .handler(async ({ data, context }) => {
    await exigirGestor(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const adm = supabaseAdmin as any;
    const { data: its, error } = await adm.from("log_lote_itens").select("id, rota_id, cotacoes, escolha_servico").eq("lote_id", data.loteId).in("id", data.ids);
    if (error) throw new Error(error.message);
    let sedex = 0; const semSedex: string[] = []; const rotas = new Set<string>();
    for (const it of (its ?? []) as any[]) {
      const c = sedexDe(it.cotacoes);
      const upd: Record<string, unknown> = { modo: "COTAR", fora_rota_motivo: data.motivo, rota_id: null, rota_seq: null, rota_eta: null };
      if (c) { Object.assign(upd, { escolha_fonte: c.fonte, escolha_servico: chaveOpcao(c), escolha_preco: c.preco, escolha_prazo: c.prazo, escolha_manual: true, status: "COTADO" }); sedex++; }
      else semSedex.push(it.id);
      const u = await adm.from("log_lote_itens").update(upd).eq("id", it.id);
      if (u.error) throw new Error(u.error.message);
      if (it.rota_id) rotas.add(it.rota_id);
    }
    // rotas afetadas: renumera as paradas que ficaram; sem entregas, a rota sai
    for (const rid of rotas) {
      const { data: ps } = await adm.from("log_lote_itens").select("id").eq("rota_id", rid).order("rota_seq");
      const lista = (ps ?? []) as any[];
      if (!lista.length) { await adm.from("log_lote_rotas").delete().eq("id", rid); continue; }
      await Promise.all(lista.map((x, k) => adm.from("log_lote_itens").update({ rota_seq: k + 1 }).eq("id", x.id)));
      await adm.from("log_lote_rotas").update({ paradas: lista.length, km_total: null, km_volta: null, pedagios_em: null }).eq("id", rid);
    }
    return { movidos: (its ?? []).length, sedex, sem_sedex: semSedex.length, rotas: rotas.size };
  });
