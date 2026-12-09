// Melhor Envio: cotação real para uma solicitação de transporte e importação do histórico de fretes (etiquetas)
// para o controle logístico, com conciliação dos lançamentos da planilha de fechamento.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const cep = (s: any) => String(s ?? "").replace(/\D/g, "").slice(0, 8);
const num = (v: any) => { const n = Number(String(v ?? "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };

export type OpcaoMelhorEnvio = { id: number; servico: string; transportadora: string; preco: number | null; prazo: number | null; erro: string | null };

async function cepOrigem(): Promise<string> {
  const { chamarMelhorEnvio } = await import("./melhor-envio.server");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const cfg = (await supabaseAdmin.from("app_config").select("valor").eq("chave", "log_origem").maybeSingle()).data?.valor as any;
  if (cep(cfg?.cep).length === 8) return cep(cfg.cep);
  const ends: any = await chamarMelhorEnvio("/api/v2/me/addresses");
  const lista = Array.isArray(ends) ? ends : ends?.data ?? [];
  const e = lista.find((x: any) => x?.default) ?? lista[0];
  if (cep(e?.postal_code).length !== 8) throw new Error("Informe o CEP da fábrica em Cadastros › Origem (ou cadastre um endereço padrão no Melhor Envio).");
  return cep(e.postal_code);
}

export const statusMelhorEnvio = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async () => {
  const { configMelhorEnvio, chamarMelhorEnvio } = await import("./melhor-envio.server");
  const c = configMelhorEnvio();
  if (!c.ok) return { configurado: false, ambiente: c.sandbox ? "sandbox" : "producao", conta: null as string | null, erro: null as string | null };
  try { const me: any = await chamarMelhorEnvio("/api/v2/me"); return { configurado: true, ambiente: c.sandbox ? "sandbox" : "producao", conta: [me?.firstname, me?.lastname].filter(Boolean).join(" ") || me?.email || "conectado", erro: null }; }
  catch (e: any) { return { configurado: true, ambiente: c.sandbox ? "sandbox" : "producao", conta: null, erro: String(e?.message ?? e) }; }
});

export const cotarMelhorEnvio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { solicitacaoId: string; altura?: number; largura?: number; comprimento?: number }) => {
    if (!d || !/^[0-9a-f-]{36}$/i.test(String(d.solicitacaoId))) throw new Error("Solicitação inválida.");
    return d;
  })
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    const { data: s } = await sb.from("log_solicitacoes").select("*").eq("id", data.solicitacaoId).maybeSingle();
    if (!s) throw new Error("Solicitação não encontrada ou sem acesso.");
    const destino = cep(s.destino_cep); if (destino.length !== 8) throw new Error("Informe o CEP de destino na solicitação.");
    const volumes = Math.max(1, Math.round(num(s.volumes) || 1)); const peso = Math.max(0.1, num(s.peso_kg) || 1);
    const [h, w, l] = [num(data.altura) || 30, num(data.largura) || 30, num(data.comprimento) || 40];
    const { chamarMelhorEnvio } = await import("./melhor-envio.server");
    const origem = await cepOrigem();
    const products = Array.from({ length: volumes }, (_, i) => ({ id: `vol-${i + 1}`, width: w, height: h, length: l, weight: Math.round((peso / volumes) * 1000) / 1000, insurance_value: Math.round((num(s.valor_pedido) / volumes) * 100) / 100, quantity: 1 }));
    const r: any = await chamarMelhorEnvio("/api/v2/me/shipment/calculate", { method: "POST", body: { from: { postal_code: origem }, to: { postal_code: destino }, products, options: { receipt: false, own_hand: false } } });
    const lista: any[] = Array.isArray(r) ? r : r?.data ?? [];
    const opcoes: OpcaoMelhorEnvio[] = lista.map((o) => ({ id: Number(o.id), servico: String(o.name ?? ""), transportadora: String(o.company?.name ?? ""), preco: o.error ? null : num(o.price) || num(o.custom_price), prazo: o.error ? null : num(o.delivery_time) || num(o.custom_delivery_time) || null, erro: o.error ? String(o.error) : null }))
      .sort((a, b) => (a.preco ?? 1e12) - (b.preco ?? 1e12));
    return { origem, destino, volumes, peso, dimensoes: { altura: h, largura: w, comprimento: l }, opcoes };
  });

type Pedido = { id: string; status: string; price: any; created_at?: string; paid_at?: string; posted_at?: string; delivered_at?: string; service?: any; to?: any; from?: any; tracking?: string; protocol?: string };

export const importarHistoricoMelhorEnvio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { de: string; ate: string }) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d?.de) || !/^\d{4}-\d{2}-\d{2}$/.test(d?.ate)) throw new Error("Período inválido.");
    return d;
  })
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    const { data: gestor } = await sb.rpc("is_gestor", { _user_id: context.userId });
    if (gestor !== true) throw new Error("Somente a gestão importa o histórico de fretes.");
    const { chamarMelhorEnvio } = await import("./melhor-envio.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const pedidos: Pedido[] = [];
    for (const status of ["released", "posted", "delivered", "undelivered"]) {
      for (let page = 1; page <= 40; page++) {
        const r: any = await chamarMelhorEnvio(`/api/v2/me/orders?status=${status}&page=${page}`);
        const lote: Pedido[] = r?.data ?? (Array.isArray(r) ? r : []);
        pedidos.push(...lote);
        if (!lote.length || !r?.last_page || page >= r.last_page) break;
      }
    }
    const dia = (p: Pedido) => String(p.posted_at || p.paid_at || p.created_at || "").slice(0, 10);
    const noPeriodo = [...new Map(pedidos.map((p) => [String(p.id), p])).values()].filter((p) => dia(p) >= data.de && dia(p) <= data.ate && num(p.price) > 0);
    // Conciliação com a planilha: mesmo valor e data até 3 dias de diferença
    const { data: plan } = await supabaseAdmin.from("log_envios").select("*").eq("modal", "MELHOR ENVIOS").gte("data", addDias(data.de, -3)).lte("data", addDias(data.ate, 3)).not("chave", "like", "melhorenvio:%");
    const livres = [...(plan ?? [])]; const usados: any[] = [];
    const linhas = noPeriodo.map((p) => {
      const d = dia(p), v = num(p.price);
      const i = livres.findIndex((x: any) => Math.abs(num(x.frete) - v) < 0.011 && Math.abs((Date.parse(x.data) - Date.parse(d)) / 86400000) <= 3);
      const pl = i >= 0 ? livres.splice(i, 1)[0] : null; if (pl) usados.push(pl);
      const to = p.to ?? {};
      return {
        data: d, modal: "MELHOR ENVIOS", frete: v, cobrado: pl?.cobrado ?? 0, natureza: pl?.natureza ?? "venda", operacao: pl?.operacao ?? "Venda",
        cliente: pl?.cliente ?? (to.name || null), cc: pl?.cc ?? null, pedido: pl?.pedido ?? null, valor_pedido: pl?.valor_pedido ?? null, km: pl?.km ?? null,
        uf: to.state_abbr || null, fora_sp: !!to.state_abbr && to.state_abbr !== "SP", cidade: to.city || null, cep: cep(to.postal_code) || null,
        origem_destino: [p.from?.city || "São Paulo", [[to.address, to.number].filter(Boolean).join(", "), to.complement, to.district].filter(Boolean).join(" - ") || [to.city, to.state_abbr].filter(Boolean).join("/")].join(" > "),
        observacao: [p.service?.company?.name, p.service?.name, p.tracking ? `rastreio ${p.tracking}` : null, p.protocol, pl ? null : "cliente/CC a revisar"].filter(Boolean).join(" · "),
        fonte: `Melhor Envio (API) · ${data.de} a ${data.ate}`, chave: `melhorenvio:${p.id}`,
      };
    });
    if (usados.length) {
      await (supabaseAdmin as any).from("log_envios_backup_lalamove").insert(usados as any);
      const del = await supabaseAdmin.from("log_envios").delete().in("id", usados.map((u: any) => u.id)); if (del.error) throw new Error(del.error.message);
    }
    let inseridos = 0;
    for (let i = 0; i < linhas.length; i += 300) {
      const r = await supabaseAdmin.from("log_envios").upsert(linhas.slice(i, i + 300) as any, { onConflict: "chave", ignoreDuplicates: true }).select("id");
      if (r.error) throw new Error(r.error.message); inseridos += r.data?.length ?? 0;
    }
    // Completa endereço de entrega (rua, CEP, cidade) dos envios já importados antes
    let atualizados = 0;
    for (const l of linhas) {
      const u = await supabaseAdmin.from("log_envios").update({ origem_destino: l.origem_destino, cidade: l.cidade, cep: l.cep, uf: l.uf } as any).eq("chave", l.chave).is("cep", null).select("id");
      atualizados += u.data?.length ?? 0;
    }
    return { atualizados, encontrados: noPeriodo.length, inseridos, conciliados: usados.length, total: Math.round(linhas.reduce((s, l) => s + l.frete, 0) * 100) / 100, planilhaSemPar: livres.filter((x: any) => x.data >= data.de && x.data <= data.ate).length };
  });

function addDias(d: string, n: number) { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
