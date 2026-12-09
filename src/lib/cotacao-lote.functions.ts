// Cotação em lote (servidor): cada endereço do lote é cotado no Melhor Envio (todas as UFs) e, em SP, na Lalamove.
// Grava as cotações e sugere a mais barata; o gestor pode trocar a escolha na tela.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { cargaEntrega, catalogoDoLote, cotaLalamove, escolherCotacao, lerTermico, modoDoLote, type Cotacao, type ItemCatalogo, type Termico } from "./cotacao-lote";

const cep8 = (s: any) => String(s ?? "").replace(/\D/g, "").slice(0, 8);
const num = (v: any) => { const n = Number(String(v ?? "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };

export const statusCotacaoLote = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async () => {
  const { configMelhorEnvio } = await import("./melhor-envio.server");
  const { configLalamove } = await import("./lalamove.server");
  const me = configMelhorEnvio(), ll = configLalamove();
  // conta e ambiente do token — para conferir que as cotações vêm da mesma conta usada no painel
  let conta: string | null = null;
  if (me.ok) { try { const { chamarMelhorEnvio } = await import("./melhor-envio.server"); const u: any = await chamarMelhorEnvio("/api/v2/me"); conta = [[u?.firstname, u?.lastname].filter(Boolean).join(" "), u?.email].filter(Boolean).join(" · ") || null; } catch { conta = null; } }
  return { melhorEnvio: me.ok, melhorEnvioSandbox: me.sandbox, melhorEnvioConta: conta, lalamove: ll.ok, lalamoveSandbox: ll.sandbox };
});

async function cotarMelhorEnvio(origem: string, destino: string, cat: ItemCatalogo[], term: Termico, entrega: any): Promise<Cotacao[]> {
  const { chamarMelhorEnvio } = await import("./melhor-envio.server");
  // item do catálogo × quantidade: medidas do item, peso e valor da mercadoria rateados por volume (seguro da cotação)
  const c = cargaEntrega(entrega, cat, term); // isopor/Gelo-X já somados em peso e medidas
  const products = [{ id: c.item.id, width: c.largura, height: c.altura, length: c.comprimento, weight: Math.round((c.peso / c.volumes) * 1000) / 1000, insurance_value: Math.round((c.valor / c.volumes) * 100) / 100, quantity: c.volumes }];
  const r: any = await chamarMelhorEnvio("/api/v2/me/shipment/calculate", { method: "POST", body: { from: { postal_code: origem }, to: { postal_code: destino }, products, options: { receipt: false, own_hand: false } } });
  const lista: any[] = Array.isArray(r) ? r : r?.data ?? [];
  return lista.map((o) => ({
    fonte: "MELHOR_ENVIO" as const, servico: String(o.name ?? ""), transportadora: String(o.company?.name ?? ""), servico_id: Number(o.id) || null,
    // Preço e prazo reais do serviço (os mesmos do painel do Melhor Envio). custom_* são os valores ajustados para
    // exibir a clientes de loja integrada (acréscimos/dias extras da conta) — guardados só para conferência.
    preco: o.error ? null : num(o.price) || num(o.custom_price) || null, prazo: o.error ? null : num(o.delivery_time) || num(o.custom_delivery_time) || null, prazo_min: o.error ? null : num(o.delivery_range?.min) || null, erro: o.error ? String(o.error) : null,
    api: o.error ? null : { price: num(o.price), custom_price: num(o.custom_price), discount: num(o.discount), delivery_time: num(o.delivery_time), custom_delivery_time: num(o.custom_delivery_time) },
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
    const cat = catalogoDoLote(it.lote?.parametros); const term = lerTermico(it.lote?.parametros?.termico);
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
      cotacoes.push(...await cotarMelhorEnvio(origemCep, destino, cat, term, it));
    } catch (e: any) { erros.push(`Melhor Envio: ${e?.message ?? e}`); }

    const modo = modoDoLote(it.lote?.parametros);
    if (modo === "GERAL" && cotaLalamove(it.uf)) { // Lalamove só entra na cotação geral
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
    // Modo do lote: Correios (padrão) ou geral pelo melhor valor. Guarda todas as cotações do Melhor Envio,
    // então trocar o modo depois não exige recotar. Escolha manual ainda válida é mantida com o preço novo.
    const e = escolherCotacao(cotacoes, modo, it);
    Object.assign(upd, e.campos);
    upd.status = e.status;
    upd.erro = erros.length ? [e.semOpcao, ...erros].filter(Boolean).join(" · ").slice(0, 500) : e.semOpcao;
    const m = e.alvo;
    const u = await adm.from("log_lote_itens").update(upd).eq("id", it.id);
    if (u.error) throw new Error(u.error.message);
    return { status: upd.status as string, melhor: m, opcoes: cotacoes.length, erro: upd.erro as string | null };
  });

/** Diagnóstico (gestão): mesma remessa cotada de formas diferentes, para conferir com o painel do Melhor Envio. */
export const diagnosticoCotacaoMe = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { cep: string; peso: number; altura: number; largura: number; comprimento: number; valor: number }) => d)
  .handler(async ({ data, context }) => {
    const { data: g } = await (context.supabase as any).rpc("is_gestor", { _user_id: context.userId });
    if (g !== true) throw new Error("Somente a gestão.");
    const { chamarMelhorEnvio } = await import("./melhor-envio.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const origem = String(((await (supabaseAdmin as any).from("app_config").select("valor").eq("chave", "log_origem").maybeSingle()).data?.valor as any)?.cep ?? "").replace(/\D/g, "");
    const to = { postal_code: String(data.cep).replace(/\D/g, "") }; const from = { postal_code: origem };
    const pk = { height: data.altura, width: data.largura, length: data.comprimento, weight: data.peso };
    const variantes: [string, any][] = [
      ["products + seguro", { from, to, products: [{ id: "x", ...pk, insurance_value: data.valor, quantity: 1 }], options: { receipt: false, own_hand: false } }],
      ["package + seguro", { from, to, package: pk, options: { insurance_value: data.valor, receipt: false, own_hand: false } }],
      ["package sem seguro", { from, to, package: pk, options: { receipt: false, own_hand: false } }],
      ["products sem seguro", { from, to, products: [{ id: "x", ...pk, insurance_value: 0, quantity: 1 }], options: { receipt: false, own_hand: false } }],
      ["package + seguro + AR", { from, to, package: pk, options: { insurance_value: data.valor, receipt: true, own_hand: false } }],
    ];
    const out: any[] = [];
    for (const [nome, body] of variantes) {
      try {
        const r: any = await chamarMelhorEnvio("/api/v2/me/shipment/calculate", { method: "POST", body });
        const l: any[] = Array.isArray(r) ? r : r?.data ?? [];
        const s = l.filter((o) => /correios/i.test(o.company?.name ?? "") && !o.error).map((o) => `${o.name} R$${o.price} (custom ${o.custom_price}) ${o.delivery_time}d/${o.custom_delivery_time}d faixa ${JSON.stringify(o.delivery_range ?? null)} custom ${JSON.stringify(o.custom_delivery_range ?? null)}`);
        out.push({ nome, origem, correios: s.join(" | ") });
      } catch (e: any) { out.push({ nome, erro: String(e?.message ?? e) }); }
    }
    return out;
  });
