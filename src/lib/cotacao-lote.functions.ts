// Cotação em lote (servidor): cada endereço do lote é cotado no Melhor Envio (todas as UFs) e, em SP, na Lalamove.
// Grava as cotações e sugere a mais barata; o gestor pode trocar a escolha na tela.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { cotaLalamove, melhorOpcao, PARAMETROS_PADRAO, type Cotacao, type ParametrosLote } from "./cotacao-lote";

const cep8 = (s: any) => String(s ?? "").replace(/\D/g, "").slice(0, 8);
const num = (v: any) => { const n = Number(String(v ?? "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };

export const statusCotacaoLote = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async () => {
  const { configMelhorEnvio } = await import("./melhor-envio.server");
  const { configLalamove } = await import("./lalamove.server");
  const me = configMelhorEnvio(), ll = configLalamove();
  return { melhorEnvio: me.ok, lalamove: ll.ok, lalamoveSandbox: ll.sandbox };
});

async function cotarMelhorEnvio(origem: string, destino: string, p: ParametrosLote, item: any): Promise<Cotacao[]> {
  const { chamarMelhorEnvio } = await import("./melhor-envio.server");
  const volumes = Math.max(1, Math.round(num(item.volumes) || p.volumes || 1));
  const peso = Math.max(0.1, num(item.peso_kg) || p.peso_kg * volumes);
  const valor = num(item.valor) || p.valor_declarado; // valor da mercadoria da entrega (planilha ou média do lote), rateado nos volumes
  const products = Array.from({ length: volumes }, (_, i) => ({ id: `vol-${i + 1}`, width: p.largura, height: p.altura, length: p.comprimento, weight: Math.round((peso / volumes) * 1000) / 1000, insurance_value: Math.round((valor / volumes) * 100) / 100, quantity: 1 }));
  const r: any = await chamarMelhorEnvio("/api/v2/me/shipment/calculate", { method: "POST", body: { from: { postal_code: origem }, to: { postal_code: destino }, products, options: { receipt: false, own_hand: false } } });
  const lista: any[] = Array.isArray(r) ? r : r?.data ?? [];
  return lista.map((o) => ({
    fonte: "MELHOR_ENVIO" as const, servico: String(o.name ?? ""), transportadora: String(o.company?.name ?? ""),
    preco: o.error ? null : num(o.custom_price ?? o.price) || null, prazo: o.error ? null : num(o.custom_delivery_time ?? o.delivery_time) || null, erro: o.error ? String(o.error) : null,
  }));
}

/** Até três veículos: moto, carro e utilitário (o que a cidade oferecer). */
function escolherServicos(lista: { key: string; descricao: string }[]) {
  const pega = (re: RegExp) => lista.find((s) => re.test(s.key) || re.test(s.descricao));
  const sel = [pega(/MOTO|LALAGO|BIKE/i), pega(/^CAR$|SEDAN|HATCH|CARRO/i), pega(/UV|FIORINO|VAN|UTILIT/i)].filter(Boolean) as { key: string; descricao: string }[];
  return (sel.length ? sel : lista.slice(0, 3)).filter((s, i, a) => a.findIndex((x) => x.key === s.key) === i);
}

async function cotarLalamove(origem: { lat: number; lng: number; endereco: string }, destino: { lat: number; lng: number; endereco: string }): Promise<Cotacao[]> {
  const { chamarLalamove, servicosSaoPaulo } = await import("./lalamove.server");
  const servicos = escolherServicos(await servicosSaoPaulo());
  const out: Cotacao[] = [];
  for (const s of servicos) {
    try {
      const r: any = await chamarLalamove("POST", "/v3/quotations", { data: { serviceType: s.key, language: "pt_BR", stops: [
        { coordinates: { lat: String(origem.lat), lng: String(origem.lng) }, address: origem.endereco },
        { coordinates: { lat: String(destino.lat), lng: String(destino.lng) }, address: destino.endereco },
      ] } });
      const d = r?.data ?? {};
      const dist = d?.distance?.value != null ? (String(d.distance.unit ?? "m") === "m" ? num(d.distance.value) / 1000 : num(d.distance.value)) : null;
      out.push({ fonte: "LALAMOVE", servico: s.descricao, transportadora: "Lalamove", preco: num(d?.priceBreakdown?.total) || null, prazo: 0, distancia_km: dist != null ? Math.round(dist * 10) / 10 : null, erro: null });
    } catch (e: any) { out.push({ fonte: "LALAMOVE", servico: s.descricao, transportadora: "Lalamove", preco: null, prazo: null, erro: String(e?.message ?? e).slice(0, 200) }); }
  }
  return out;
}

export const cotarItemLote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { itemId: string }) => {
    if (!d || !/^[0-9a-f-]{36}$/i.test(String(d.itemId))) throw new Error("Item inválido.");
    return d;
  })
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    const { data: gestor } = await sb.rpc("is_gestor", { _user_id: context.userId });
    if (gestor !== true) throw new Error("Somente a gestão cota lotes de entrega.");
    const { data: it } = await sb.from("log_lote_itens").select("*, lote:log_lotes_cotacao(parametros)").eq("id", data.itemId).maybeSingle();
    if (!it) throw new Error("Endereço não encontrado.");
    const p: ParametrosLote = { ...PARAMETROS_PADRAO, ...(it.lote?.parametros ?? {}) };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const adm = supabaseAdmin as any;
    const cfg = (await adm.from("app_config").select("valor").eq("chave", "log_origem").maybeSingle()).data?.valor as any;
    const origemCep = cep8(cfg?.cep);
    const destino = cep8(it.cep);
    const upd: any = { cotado_em: new Date().toISOString() };

    // Cidade/UF pelo CEP quando a planilha não traz.
    if (!it.cidade || !it.uf) {
      const { buscarCep } = await import("./cep");
      const e = await buscarCep(destino).catch(() => null);
      if (e) { upd.cidade = it.cidade || e.cidade; upd.uf = it.uf || e.uf; upd.bairro = it.bairro || e.bairro || null; it.cidade = upd.cidade; it.uf = upd.uf; }
    }
    const cotacoes: Cotacao[] = []; const erros: string[] = [];
    try {
      if (origemCep.length !== 8) throw new Error("CEP da fábrica não cadastrado em Cadastros › Origem.");
      cotacoes.push(...await cotarMelhorEnvio(origemCep, destino, p, it));
    } catch (e: any) { erros.push(`Melhor Envio: ${e?.message ?? e}`); }

    if (cotaLalamove(it.uf)) {
      const { configLalamove } = await import("./lalamove.server");
      if (!configLalamove().ok) erros.push("Lalamove: chaves não cadastradas");
      else {
        try {
          let lat = it.lat, lng = it.lng;
          if (lat == null || lng == null) {
            const { geocodificar } = await import("./roteirizacao.functions");
            const g = await geocodificar({ endereco: it.endereco, numero: it.numero, bairro: it.bairro, cep: destino, cidade: it.cidade, uf: it.uf });
            if (!g) throw new Error("endereço não localizado no mapa");
            lat = g.lat; lng = g.lng; upd.lat = lat; upd.lng = lng;
          }
          if (!cfg?.lat || !cfg?.lng) throw new Error("coordenadas da fábrica não cadastradas");
          const endDest = [[it.endereco, it.numero].filter(Boolean).join(", "), it.bairro, `${it.cidade ?? ""} - ${it.uf ?? ""}`, destino].filter(Boolean).join(", ");
          cotacoes.push(...await cotarLalamove({ lat: +cfg.lat, lng: +cfg.lng, endereco: cfg.endereco ?? cfg.nome ?? "Fábrica" }, { lat, lng, endereco: endDest }));
        } catch (e: any) { erros.push(`Lalamove: ${e?.message ?? e}`); }
      }
    }

    upd.cotacoes = cotacoes;
    const m = melhorOpcao(cotacoes);
    // Escolha manual: mantém a mesma transportadora/serviço com o preço novo; se ela sumiu, volta para a mais barata.
    const mesma = it.escolha_manual ? cotacoes.find((c) => !c.erro && c.preco && c.fonte === it.escolha_fonte && `${c.transportadora} · ${c.servico}` === it.escolha_servico) : null;
    const alvo = mesma ?? m;
    upd.escolha_fonte = alvo?.fonte ?? null; upd.escolha_servico = alvo ? `${alvo.transportadora} · ${alvo.servico}` : null;
    upd.escolha_preco = alvo?.preco ?? null; upd.escolha_prazo = alvo?.prazo ?? null; upd.escolha_manual = !!mesma;
    upd.status = m ? "COTADO" : "ERRO";
    upd.erro = erros.length ? erros.join(" · ").slice(0, 500) : (m ? null : "Nenhuma opção de frete disponível para este CEP");
    const u = await adm.from("log_lote_itens").update(upd).eq("id", it.id);
    if (u.error) throw new Error(u.error.message);
    return { status: upd.status as string, melhor: m, opcoes: cotacoes.length, erro: upd.erro as string | null };
  });
