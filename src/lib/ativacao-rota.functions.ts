// Rota do evento de ativação: mesma regra da roteirização do prestador (CEP → endereço → coordenadas → OSRM saindo
// da fábrica). Conta ida e volta e as duas viagens (abastecimento e retirada do equipamento) e grava o km no evento
// e nos itinerários do prestador ainda planejados. Só o servidor grava km.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { metrosParaKm, urlViagem, type Parada, type Ponto } from "./roteirizacao";
import { geocodificar } from "./roteirizacao.functions";
import { kmPrevistoEvento } from "./ativacao-logistica";

const OSRM = "https://router.project-osrm.org";
const UA = { "User-Agent": "Magio-Logistica/1.0 (ativacao)" };

export const calcularRotaEvento = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => {
    if (!d || typeof d.id !== "string" || !/^[0-9a-f-]{36}$/i.test(d.id)) throw new Error("Evento inválido.");
    return { id: d.id };
  })
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    const { data: papeis } = await sb.rpc("ativ_meus_papeis");
    if (!papeis?.operar && !papeis?.gestor && !papeis?.comercial) throw new Error("Sem permissão para calcular a rota do evento.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const adm = supabaseAdmin as any;
    const { data: e, error } = await adm.from("ativ_eventos").select("*").eq("id", data.id).maybeSingle();
    if (error || !e) throw new Error("Evento não encontrado.");
    if (!e.entrega_cep || !e.entrega_endereco) throw new Error("Cadastre o local de entrega do evento.");
    const [{ data: cfgO }, { data: cfgA }] = await Promise.all([
      adm.from("app_config").select("valor").eq("chave", "log_origem").maybeSingle(),
      adm.from("app_config").select("valor").eq("chave", "ativ_logistica").maybeSingle(),
    ]);
    const o = cfgO?.valor as any; const cfg = (cfgA?.valor ?? {}) as any;
    if (!o?.lat || !o?.lng) throw new Error("Origem da fábrica não cadastrada (Cadastros de transporte › Origem).");
    const origem: Ponto = { nome: o.nome ?? "Fábrica", lat: +o.lat, lng: +o.lng };
    const parada: Parada = { endereco: e.entrega_endereco, numero: e.entrega_numero, bairro: e.entrega_bairro, cep: e.entrega_cep, cidade: e.entrega_cidade, uf: e.entrega_uf, cliente: e.local };
    const falha = async (msg: string) => { await adm.from("ativ_eventos").update({ rota_erro: msg }).eq("id", e.id); throw new Error(msg); };

    const g = e.entrega_lat != null && e.entrega_lng != null ? { lat: +e.entrega_lat, lng: +e.entrega_lng } : await geocodificar(parada);
    if (!g) return falha("Endereço de entrega não localizado no mapa. Revise rua, número, cidade e CEP.");
    const r = await fetch(urlViagem(OSRM, origem, [g], true), { headers: UA });
    if (!r.ok) return falha(`Roteirizador indisponível [${r.status}]. Tente de novo em instantes.`);
    const j: any = await r.json();
    if (j.code !== "Ok" || !j.trips?.[0]) return falha(`Não foi possível traçar a rota (${j.code ?? "erro"}).`);
    const trip = j.trips[0];
    const ida = metrosParaKm(trip.legs?.[0]?.distance ?? trip.distance / 2), volta = metrosParaKm(trip.legs?.[1]?.distance ?? trip.distance / 2);
    const prev = kmPrevistoEvento(ida, volta, Number(cfg.valor_km) || 0);
    const min = Math.round(trip.duration / 60);
    const u = await adm.from("ativ_eventos").update({
      entrega_lat: g.lat, entrega_lng: g.lng, km_ida: ida, km_volta: volta, km_previsto: prev.km, duracao_min: min,
      valor_km: prev.valorKm, valor_estimado: prev.valor, rota_calculada_em: new Date().toISOString(), rota_erro: null,
    }).eq("id", e.id);
    if (u.error) throw new Error(u.error.message);

    // Itinerários do prestador ainda planejados recebem a rota (o prestador confirma o km ao finalizar a corrida).
    const { data: its } = await adm.from("log_itinerarios").select("id, paradas, status").eq("ativ_evento_id", e.id).eq("status", "planejado");
    for (const it of its ?? []) {
      const ps = (Array.isArray(it.paradas) && it.paradas.length ? it.paradas : [parada]).map((p: Parada) => ({ ...p, lat: g.lat, lng: g.lng, sequencia: 1, km_trecho: ida }));
      await adm.from("log_itinerarios").update({ paradas: ps, km_total: metrosParaKm(trip.distance), duracao_min: min, geometria: trip.geometry, origem }).eq("id", it.id).eq("status", "planejado");
    }
    return { km_ida: ida, km_volta: volta, km_previsto: prev.km, valor_estimado: prev.valor, duracao_min: min };
  });
