// Cotação em lote: importa a planilha de endereços (fluxo recorrente), cota cada entrega no Melhor Envio (SP e fora)
// e na Lalamove (SP), sugere a opção mais barata e exporta o resultado. Histórico por lote.
// Cada lote tem um catálogo de itens (valor e medidas por item) e cada entrega usa o seu item × quantidade.
// Entregas do estado de SP (Grande SP e interior) vão por rota própria (Nelson ou motoristas terceiros), planejada por dia
// dentro do período de entrega; fora do estado segue nos Correios (Melhor Envio).
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import * as XLSX from "xlsx";
import { AlertTriangle, Car, FileCode, PackageCheck, Printer, CheckCircle2, Download, FileSpreadsheet, Loader2, Pencil, Play, Trash2, RefreshCw, Search, Truck, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Secao } from "@/components/abast-dash/comum";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { brl, CardKpi, Campo, Hero, inputCls, nf, sb } from "@/components/logistica/ui";
import { cotarItemLote, diagnosticoCotacaoMe, statusCotacaoLote } from "@/lib/cotacao-lote.functions";
import { ratearRota, type MetodoRateio } from "@/lib/rateio-rota";
import { ROT_FONTE, ROT_GRUPO, ROT_MODO, grupoEntrega, regiaoDasRotas, prazoRot, visaoExecutiva, cargaEntrega, chaveOpcao, escolherCotacao, modoDoLote, opcoesDoModo, type ModoCotacao, catalogoDoLote, lerTermico, cotaLalamove, grandeSP, estadoSP, lerParametros, novoItem, precoCobrar, prepararLote, resumoLote, type Cotacao, type LinhaLote } from "@/lib/cotacao-lote";
import { CatalogoItens, EditorTermico, daEdicao, paraEdicao, termicoParaEdicao, type ItemEdit, type TermicoEdit } from "@/components/logistica/lotes/CatalogoItens";
import { RotaPropria } from "@/components/logistica/lotes/RotaPropria";
import { VisaoExecutiva } from "@/components/logistica/lotes/VisaoExecutiva";
import { custoPorGrupo, useCustoOperador } from "@/components/logistica/lotes/useOperador";
import { lerRpaLote, paramsDoRpa, rpaDoLiquido } from "@/lib/rpa";
import { gerarHtmlLote, type FiltrosRelatorio, type LinhaRelatorio } from "@/lib/relatorio-lote-html";
import { DestinatarioDialog, RemetentePainel, StatusPedidoMe, useRemetente } from "@/components/logistica/lotes/PedidoMe";
import { atualizarPedidosMe, comprarEtiquetasMe, gerarPedidoMe, imprimirEtiquetasMe, removerDoCarrinhoMe } from "@/lib/pedido-me.functions";
import { ROT_STATUS_ME, pendenciasPedido, servicoIdDe } from "@/lib/pedido-me";

export const Route = createFileRoute("/_authenticated/logistica/lotes")({
  component: CotacaoLote,
  head: () => ({ meta: [{ title: "Cotação em lote — Controle Logístico" }, { name: "description", content: "Planilha de endereços cotada no Melhor Envio e na Lalamove, com a opção mais barata sugerida por entrega." }] }),
});
const dh = (s: string) => new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const opRot = (c: Cotacao) => `${ROT_FONTE[c.fonte]} · ${c.fonte === "LALAMOVE" ? c.servico : `${c.transportadora} ${c.servico}`}`;

function CotacaoLote() {
  const qc = useQueryClient();
  const cotar = useServerFn(cotarItemLote);
  const statusFn = useServerFn(statusCotacaoLote);
  const diagFn = useServerFn(diagnosticoCotacaoMe);
  useEffect(() => { (window as any).__diagCotacaoMe = (d: any) => diagFn({ data: d }); }, [diagFn]); // conferência com o painel (gestão)
  const gerarPed = useServerFn(gerarPedidoMe); const comprarEt = useServerFn(comprarEtiquetasMe); const imprimirEt = useServerFn(imprimirEtiquetasMe);
  const atualizarPed = useServerFn(atualizarPedidosMe); const removerCar = useServerFn(removerDoCarrinhoMe);
  const remQ = useRemetente();
  const [edDest, setEdDest] = useState<any | null>(null);
  const [pedProg, setPedProg] = useState<string | null>(null);
  const [confCompra, setConfCompra] = useState(false);
  const integ = useQuery({ queryKey: ["lote-integracoes"], queryFn: () => statusFn(), staleTime: 300000 });
  const [previa, setPrevia] = useState<{ arquivo: string; linhas: LinhaLote[] } | null>(null);
  const [nome, setNome] = useState("");
  const [catPrev, setCatPrev] = useState<ItemEdit[]>([]);
  const [margemPrev, setMargemPrev] = useState({ margem_pct: "0", arredondar: "0" });
  const [gspRota, setGspRota] = useState(true);
  const [modoPrev, setModoPrev] = useState<ModoCotacao>("CORREIOS");
  const [trocandoModo, setTrocandoModo] = useState(false);
  const [termPrev, setTermPrev] = useState<TermicoEdit>(termicoParaEdicao(lerTermico({})));
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [lote_item, setLoteItem] = useState(""); const [loteQtd, setLoteQtd] = useState("");
  const [loteId, setLoteId] = useState<string | null>(null);
  const [prog, setProg] = useState<{ feito: number; total: number } | null>(null);
  const [busca, setBusca] = useState(""); const [filtro, setFiltro] = useState<"todos" | "transp" | "propria" | "sp" | "fora" | "erros">("todos");
  const [edEnd, setEdEnd] = useState<Record<string, string> | null>(null);
  const [salvandoEnd, setSalvandoEnd] = useState(false);
  const parar = useRef(false); const arq = useRef<HTMLInputElement>(null);
  const [edCat, setEdCat] = useState<{ itens: ItemEdit[]; margem_pct: string; arredondar: string; termico: TermicoEdit } | null>(null);

  const lotesQ = useQuery({ queryKey: ["log-lotes"], queryFn: async () => ((await sb.from("log_lotes_cotacao").select("*").order("criado_em", { ascending: false }).limit(50)).data ?? []) as any[] });
  const atual = loteId ?? lotesQ.data?.[0]?.id ?? null;
  const itensQ = useQuery({
    queryKey: ["log-lote-itens", atual], enabled: !!atual,
    queryFn: async () => ((await sb.from("log_lote_itens").select("*").eq("lote_id", atual).order("linha").limit(5000)).data ?? []) as any[],
  });
  const itens = itensQ.data ?? [];
  const lote = lotesQ.data?.find((l) => l.id === atual);
  const res = useMemo(() => resumoLote(itens), [itens]);
  const parLote = lerParametros(lote?.parametros ?? {});
  const cat = catalogoDoLote(lote?.parametros);
  const itemDe = (i: any) => cat.find((c) => c.id === i.item_id) ?? cat[0];
  const usoItens = useMemo(() => { const u: Record<string, number> = {}; for (const i of itens) { const k = (cat.find((c) => c.id === i.item_id) ?? cat[0]).id; u[k] = (u[k] ?? 0) + 1; } return u; }, [itens, lote]);
  const term = lerTermico(lote?.parametros?.termico);
  const modo = modoDoLote(lote?.parametros);
  const carga = (i: any) => cargaEntrega(i, cat, term);
  const propria = (i: any) => i.modo === "ROTA_PROPRIA";
  /** Entregas de rota própria sempre levam a "Caixa relevo" (regra garantida também no banco). */
  const caixaRelevo = cat.find((c) => c.nome.trim().toLowerCase() === "caixa relevo") ?? null;
  const termo = busca.trim().toLowerCase();
  const visiveis = itens.filter((i) => (!termo || `${i.cliente ?? ""} ${i.endereco} ${i.bairro ?? ""} ${i.cidade ?? ""} ${i.cep}`.toLowerCase().includes(termo))
    && (filtro === "todos" || (filtro === "transp" ? !propria(i) : filtro === "propria" ? propria(i) : filtro === "sp" ? cotaLalamove(i.uf) : filtro === "fora" ? !cotaLalamove(i.uf) : i.status === "ERRO" && !propria(i))));
  const rotasXls = useQuery({ queryKey: ["log-lote-rotas", atual], enabled: !!atual, queryFn: async () => ((await sb.from("log_lote_rotas").select("*").eq("lote_id", atual).order("ordem")).data ?? []) as any[] });
  const opCusto = useCustoOperador(lote, rotasXls.data ?? []);
  // Cotação real da rota própria: o custo de cada rota (frete fechado/RPA, se houver) rateado pelas entregas dela
  // (mesmo método do rateio do painel da rota) — é o frete real da entrega de rota própria.
  const origemQ = useQuery({ queryKey: ["log-origem-fabrica"], queryFn: async () => ((await sb.rpc("log_origem_fabrica")).data ?? null) as any });
  const freteRota = useMemo(() => {
    const m = new Map<string, number>(); const o = origemQ.data; const origem = o?.lat ? { lat: +o.lat, lng: +o.lng } : null;
    let metodo: MetodoRateio = "DISTANCIA"; try { if (localStorage.getItem("rota-rateio") === "IGUAL") metodo = "IGUAL"; } catch { /* sem storage */ }
    for (const r of rotasXls.data ?? []) {
      const ps = itens.filter((i) => i.rota_id === r.id && i.modo === "ROTA_PROPRIA").sort((a, b) => a.rota_seq - b.rota_seq);
      for (const x of ratearRota(ps, origem, [{ chave: "frete", rotulo: "Frete", valor: opCusto.porRota[r.id]?.total ?? 0 }], metodo)) m.set(x.id, x.total);
    }
    return m;
  }, [itens, rotasXls.data, opCusto, origemQ.data]);
  /** Frete real da entrega: transportadora escolhida ou a parte da rota própria. */
  const freteReal = (i: any): number | null => (i.modo === "ROTA_PROPRIA" ? freteRota.get(i.id) ?? null : i.escolha_preco ?? null);
  const cobrar = (i: any) => precoCobrar(freteReal(i), parLote, term.repassar ? carga(i).custoTermico : 0);
  const totalCobrar = Math.round(itens.reduce((s, i) => s + (cobrar(i) ?? 0), 0) * 100) / 100;
  const recarregar = () => qc.invalidateQueries({ queryKey: ["log-lote-itens", atual] });

  async function ler(f: File) {
    try {
      const w = XLSX.read(await f.arrayBuffer(), { type: "array" });
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(w.Sheets[w.SheetNames[0]], { defval: "", raw: true });
      if (!rows.length || rows.length > 2000) throw new Error("A planilha deve ter entre 1 e 2000 endereços.");
      const linhas = prepararLote(rows);
      const nomes = [...new Set(linhas.map((l) => l.item).filter(Boolean) as string[])].slice(0, 30);
      const base = catalogoDoLote(lote?.parametros)[0];
      const novos = nomes.length ? nomes.reduce<any[]>((a, n) => [...a, { ...novoItem(n, {}, a.map((x) => x.id)), valor: base.valor, peso_kg: base.peso_kg, volumes: base.volumes, altura: base.altura, largura: base.largura, comprimento: base.comprimento }], []) : [{ ...base, id: "padrao", nome: "Padrão" }];
      setCatPrev(paraEdicao(novos)); setTermPrev(termicoParaEdicao(lerTermico(lote?.parametros?.termico))); setModoPrev(modoDoLote(lote?.parametros)); setMargemPrev({ margem_pct: String(parLote.margem_pct), arredondar: String(parLote.arredondar) });
      setPrevia({ arquivo: f.name, linhas });
      setNome(`${f.name.replace(/\.(xlsx|xls|csv)$/i, "")}`);
    } catch (e: any) { toast.error(e?.message ?? "Não consegui ler a planilha"); }
  }

  async function processar(id: string, ids: string[]) {
    parar.current = false; setProg({ feito: 0, total: ids.length });
    let feito = 0, i = 0;
    const trabalhador = async () => {
      while (!parar.current && i < ids.length) {
        const meu = ids[i++];
        try { await cotar({ data: { itemId: meu } }); } catch (e: any) { await sb.from("log_lote_itens").update({ status: "ERRO", erro: String(e?.message ?? e).slice(0, 300) }).eq("id", meu); }
        feito++; setProg({ feito, total: ids.length });
        if (feito % 8 === 0) void qc.invalidateQueries({ queryKey: ["log-lote-itens", id] });
      }
    };
    await Promise.all([trabalhador(), trabalhador()]);
    setProg(null); await qc.invalidateQueries({ queryKey: ["log-lote-itens", id] });
    toast.success(parar.current ? "Cotação interrompida." : "Cotação do lote concluída.");
  }

  async function criarLote() {
    if (!previa) return;
    const validas = previa.linhas.filter((l) => !l.erros.length);
    if (!validas.length) { toast.error("Nenhum endereço válido na planilha."); return; }
    const itensCat = daEdicao(catPrev);
    const p0 = itensCat[0];
    const parametros = { ...lerParametros({ ...margemPrev, valor_declarado: p0.valor, peso_kg: p0.peso_kg, volumes: p0.volumes, altura: p0.altura, largura: p0.largura, comprimento: p0.comprimento }), itens: itensCat, termico: lerTermico(termPrev), modo_cotacao: modoPrev };
    const idDoNome = (n: string | null) => { const k = String(n ?? "").trim().toLowerCase(); return (itensCat.find((c) => c.nome.trim().toLowerCase() === k) ?? p0).id; };
    const { data: u } = await sb.auth.getUser();
    const { data: l, error } = await sb.from("log_lotes_cotacao").insert({ nome: nome.trim() || previa.arquivo, arquivo: previa.arquivo, parametros, criado_por_nome: u.user?.email ?? null }).select("id").single();
    if (error) { toast.error(error.message); return; }
    const linhas = validas.map((x) => ({ lote_id: l.id, linha: x.linha, cliente: x.cliente, pedido: x.pedido, endereco: x.endereco, numero: x.numero, complemento: x.complemento, bairro: x.bairro, cidade: x.cidade, uf: x.uf, cep: x.cep, peso_kg: x.peso_kg, volumes: x.volumes, valor: x.valor,
      item_id: idDoNome(x.item), qtd: x.qtd ?? 1, telefone: x.telefone, email: x.email, documento: x.documento, nf_chave: x.nf_chave, modo: gspRota && estadoSP(x) ? "ROTA_PROPRIA" : "COTAR" }));
    for (let k = 0; k < linhas.length; k += 500) { const r = await sb.from("log_lote_itens").insert(linhas.slice(k, k + 500)); if (r.error) { toast.error(r.error.message); return; } }
    const { data: ids } = await sb.from("log_lote_itens").select("id").eq("lote_id", l.id).eq("modo", "COTAR").order("linha");
    setPrevia(null); setLoteId(l.id); await qc.invalidateQueries({ queryKey: ["log-lotes"] });
    const nProp = linhas.filter((x) => x.modo === "ROTA_PROPRIA").length;
    toast.success(`Lote criado com ${linhas.length} endereço(s)${nProp ? ` (${nProp} do estado de SP em rota própria)` : ""}. Cotando…`);
    await processar(l.id, (ids ?? []).map((x: any) => x.id));
  }

  async function escolher(item: any, c: Cotacao) {
    const r = await sb.from("log_lote_itens").update({ escolha_fonte: c.fonte, escolha_servico: chaveOpcao(c), escolha_preco: c.preco, escolha_prazo: c.prazo, escolha_manual: true }).eq("id", item.id);
    if (r.error) toast.error(r.error.message); else void qc.invalidateQueries({ queryKey: ["log-lote-itens", atual] });
  }

  async function salvarCatalogo(recotar: boolean) {
    if (!lote || !edCat) return;
    const itensCat = daEdicao(edCat.itens); const p0 = itensCat[0];
    const marg = lerParametros({ margem_pct: edCat.margem_pct, arredondar: edCat.arredondar });
    const novo = recotar
      ? { ...(lote.parametros ?? {}), valor_declarado: p0.valor, peso_kg: p0.peso_kg, volumes: p0.volumes, altura: p0.altura, largura: p0.largura, comprimento: p0.comprimento, margem_pct: marg.margem_pct, arredondar: marg.arredondar, itens: itensCat, termico: lerTermico(edCat.termico) }
      : { ...(lote.parametros ?? {}), margem_pct: marg.margem_pct, arredondar: marg.arredondar, termico: { ...lerTermico(lote.parametros?.termico), repassar: Number(edCat.termico.repassar) ? 1 : 0 } };
    const r = await sb.from("log_lotes_cotacao").update({ parametros: novo }).eq("id", lote.id);
    if (r.error) { toast.error(r.error.message); return; }
    if (recotar) { // entregas de itens removidos passam para o primeiro item
      const orfas = itens.filter((i) => i.item_id && !itensCat.some((c) => c.id === i.item_id)).map((i) => i.id);
      if (orfas.length) await sb.from("log_lote_itens").update({ item_id: p0.id }).in("id", orfas);
    }
    setEdCat(null); await qc.invalidateQueries({ queryKey: ["log-lotes"] });
    if (recotar) { const alvo = itens.filter((i) => !propria(i) || i.cotado_em).map((i) => i.id); toast.success("Itens salvos. Recotando no Melhor Envio…"); await processar(lote.id, alvo); }
    else toast.success("Margem atualizada.");
  }

  /** Correios (padrão) × geral pelo melhor valor: grava no lote e refaz a escolha de cada entrega com as cotações já
   *  guardadas (não precisa recotar). Escolha manual que continua válida é mantida. */
  async function trocarModo(novo: ModoCotacao) {
    if (!lote || novo === modo) return;
    setTrocandoModo(true);
    try {
      const r = await sb.from("log_lotes_cotacao").update({ parametros: { ...(lote.parametros ?? {}), modo_cotacao: novo } }).eq("id", lote.id);
      if (r.error) throw r.error;
      const alvo = itens.filter((i) => Array.isArray(i.cotacoes) && i.cotacoes.length);
      for (let k = 0; k < alvo.length; k += 10) {
        await Promise.all(alvo.slice(k, k + 10).map((i) => { const e = escolherCotacao(i.cotacoes, novo, i);
          return sb.from("log_lote_itens").update({ ...e.campos, status: e.status, erro: e.semOpcao }).eq("id", i.id); }));
      }
      await qc.invalidateQueries({ queryKey: ["log-lotes"] }); await recarregar();
      toast.success(`Cotação ${ROT_MODO[novo]}: ${alvo.length} entrega(s) recalculadas com as cotações já feitas.${novo === "GERAL" ? " Para incluir a Lalamove (SP), use Recotar transportadoras." : ""}`);
    } catch (e: any) { toast.error(e?.message ?? "Não consegui trocar o modo de cotação."); }
    finally { setTrocandoModo(false); }
  }

  /** Corrige o endereço de uma entrega e recota só ela (cotações antigas deixam de valer). */
  async function salvarEndereco() {
    if (!edEnd || !atual) return;
    const cep = edEnd.cep.replace(/\D/g, "");
    if (cep.length !== 8) { toast.error("CEP deve ter 8 dígitos."); return; }
    if (!edEnd.endereco.trim() || !edEnd.cidade.trim() || edEnd.uf.trim().length !== 2) { toast.error("Preencha endereço, cidade e UF."); return; }
    setSalvandoEnd(true);
    const c = (k: string) => edEnd[k].trim() || null;
    const r = await sb.from("log_lote_itens").update({ cliente: c("cliente"), endereco: edEnd.endereco.trim(), numero: c("numero"), complemento: c("complemento"), bairro: c("bairro"), cidade: edEnd.cidade.trim(), uf: edEnd.uf.trim().toUpperCase(), cep,
      status: "PENDENTE", erro: null, cotacoes: [], escolha_fonte: null, escolha_servico: null, escolha_preco: null, escolha_prazo: null, escolha_manual: false, lat: null, lng: null, cotado_em: null }).eq("id", edEnd.id);
    setSalvandoEnd(false);
    if (r.error) { toast.error(r.error.message); return; }
    const id = edEnd.id, pr = edEnd.modo === "ROTA_PROPRIA"; setEdEnd(null); await recarregar();
    if (!pr) { toast.success("Endereço atualizado. Recotando…"); await processar(atual, [id]); } else toast.success("Endereço atualizado.");
  }

  async function removerEntrega(i: any) {
    if (!window.confirm(`Remover a entrega #${i.linha} (${[i.endereco, i.numero].filter(Boolean).join(", ")}) da lista?`)) return;
    const r = await sb.from("log_lote_itens").delete().eq("id", i.id);
    if (r.error) { toast.error(r.error.message); return; }
    setSel((s) => { const n = new Set(s); n.delete(i.id); return n; });
    await recarregar(); toast.success("Entrega removida da lista.");
  }

  /** Pedidos no Melhor Envio: entra no carrinho (sem pagar), uma entrega por vez. */
  async function gerarPedidos(alvo: any[]) {
    if (!alvo.length) return;
    let ok = 0, falha = 0, valor = 0;
    try {
      for (let k = 0; k < alvo.length; k++) {
        setPedProg(`Gerando pedidos ${k + 1}/${alvo.length}…`);
        try { const r: any = await gerarPed({ data: { itemId: alvo[k].id } }); if (r.ok) { ok++; valor += r.valor ?? 0; } else falha++; } catch { falha++; }
      }
    } finally { setPedProg(null); await recarregar(); await remQ.refetch(); }
    if (ok) toast.success(`${ok} entrega(s) no carrinho do Melhor Envio (${brl(valor)}).${falha ? ` ${falha} com pendência — veja a coluna Pedido.` : ""}`);
    else toast.error(`Nenhum pedido gerado: ${falha} com pendência — veja a coluna Pedido.`);
  }
  async function acaoPedidos(tipo: "comprar" | "imprimir" | "atualizar" | "remover", alvoIds: string[]) {
    if (!alvoIds.length) return;
    setPedProg(tipo === "comprar" ? "Comprando etiquetas…" : tipo === "imprimir" ? "Gerando PDF…" : tipo === "atualizar" ? "Atualizando…" : "Removendo…");
    try {
      if (tipo === "comprar") { const r: any = await comprarEt({ data: { itemIds: alvoIds } }); (r.aviso ? toast.warning : toast.success)(r.aviso ?? `${r.entregas} entrega(s) com etiqueta ${r.status === "GERADA" ? "gerada" : "paga"}${r.total ? ` · ${brl(r.total)}` : ""}.`); }
      if (tipo === "imprimir") { const r: any = await imprimirEt({ data: { itemIds: alvoIds } }); window.open(r.url, "_blank", "noopener"); toast.success(`${r.etiquetas} etiqueta(s) abertas para impressão.`); }
      if (tipo === "atualizar") { const r: any = await atualizarPed({ data: { itemIds: alvoIds } }); toast.success(`${r.atualizadas} entrega(s) atualizadas.`); }
      if (tipo === "remover") { const r: any = await removerCar({ data: { itemIds: alvoIds } }); toast.success(`${r.removidas} entrega(s) retiradas do carrinho.`); }
    } catch (e: any) { toast.error(e?.message ?? "O Melhor Envio recusou a operação."); }
    finally { setPedProg(null); setConfCompra(false); await recarregar(); await remQ.refetch(); }
  }

  /** Item, quantidade ou modo (transportadora × rota própria) de uma ou mais entregas. */
  async function alterar(ids: string[], campos: Record<string, unknown>) {
    if (!ids.length) return;
    const muda = "item_id" in campos || "qtd" in campos;
    const upd: Record<string, unknown> = { ...campos };
    if (campos.modo === "COTAR") { upd.rota_id = null; upd.rota_seq = null; upd.rota_eta = null; }
    if (campos.modo === "ROTA_PROPRIA") upd.fora_rota_motivo = null; // voltou para a rota própria por escolha da gestão
    for (let k = 0; k < ids.length; k += 200) {
      const bloco = ids.slice(k, k + 200);
      const r = await sb.from("log_lote_itens").update(upd).in("id", bloco);
      if (r.error) { toast.error(r.error.message); return; }
      if (muda) await sb.from("log_lote_itens").update({ status: "PENDENTE" }).in("id", bloco).eq("modo", "COTAR");
    }
    await recarregar();
    if (campos.modo === "COTAR") { const pend = itens.filter((i) => ids.includes(i.id) && i.status !== "COTADO").map((i) => i.id); if (pend.length && atual) { toast.success("Passou para transportadora. Cotando…"); await processar(atual, pend); } }
  }

  /** HTML do lote (arquivo único) com filtros funcionando, já com os filtros ativos na tela. */
  function baixarHtml() {
    if (!lote) return;
    const rotas = rotasXls.data ?? []; const porId = Object.fromEntries(rotas.map((r: any) => [r.id, r])); const reg = regiaoDasRotas(rotas);
    const linhas: LinhaRelatorio[] = itens.map((i) => {
      const pr = propria(i); const r = i.rota_id ? porId[i.rota_id] : null;
      return {
        linha: i.linha, cliente: i.cliente ?? "", pedido: i.pedido ?? "", endereco: [i.endereco, i.numero, i.complemento].filter(Boolean).join(", "), bairro: i.bairro ?? "",
        cidade: i.cidade ?? "", uf: (i.uf ?? "").toUpperCase(), cep: i.cep ?? "", grupo: ROT_GRUPO[grupoEntrega(i, reg)], entrega: pr ? "Rota própria" : "Transportadora",
        item: itemDe(i).nome, qtd: Number(i.qtd ?? 1), peso: carga(i).peso,
        servico: pr ? "" : String(i.escolha_servico ?? "").replace(/^Correios · /, ""), frete: freteReal(i), cobrar: cobrar(i),
        prazo: !pr && i.escolha_prazo ? `${i.escolha_prazo} d` : "",
        situacao: pr ? "Rota própria" : i.status === "COTADO" ? "Cotado" : i.status === "ERRO" ? "Com erro" : "Pendente",
        pedidoMe: pr ? "—" : i.me_status ? ROT_STATUS_ME[i.me_status] ?? i.me_status : "Sem pedido", rastreio: i.me_rastreio ?? "",
        rota: r ? `${r.dia ? r.dia.split("-").reverse().slice(0, 2).join("/") : "sem dia"} · rota ${r.ordem} · parada ${i.rota_seq}${i.rota_eta ? ` · ${i.rota_eta}` : ""}` : "",
      };
    });
    const f: FiltrosRelatorio = { busca: busca.trim() || undefined };
    if (filtro === "transp") f.entrega = "Transportadora"; else if (filtro === "propria") f.entrega = "Rota própria";
    else if (filtro === "sp") f.uf = "SP"; else if (filtro === "fora") f.grupo = ROT_GRUPO.FORA_SP; else if (filtro === "erros") f.situacao = "Com erro";
    const km = rotas.reduce((s2: number, r: any) => s2 + Number(r.km_total ?? 0), 0);
    const refGsp = Math.round(itens.filter((i) => i.modo === "ROTA_PROPRIA" && i.escolha_preco != null).reduce((s2, i) => s2 + Number(i.escolha_preco), 0) * 100) / 100;
    const html = gerarHtmlLote({
      titulo: `Cotação em lote #${lote.numero} · ${lote.nome}`,
      subtitulo: `${lote.arquivo ?? ""} · cotação ${ROT_MODO[modo]} · ${cat.map((c) => `${c.nome} ${c.peso_kg} kg ${c.altura}×${c.largura}×${c.comprimento} cm`).join(" · ")}`,
      geradoEm: new Date().toLocaleString("pt-BR"), linhas, filtros: f,
      nelson: { km, custo: opCusto.total, rotas: rotas.length, tarifa: opCusto.tarifaNelson, nome: opCusto.rotulo, correios: refGsp || null, pedagio: opCusto.pedagioTotal,
        grupos: Object.fromEntries((["GRANDE_SP", "INTERIOR_SP"] as const).map((g) => { const c = custoPorGrupo(rotas, opCusto.porRota, itens)[g]; const ref = Math.round(itens.filter((i) => i.modo === "ROTA_PROPRIA" && grupoEntrega(i, reg) === g && i.escolha_preco != null).reduce((s2, i) => s2 + Number(i.escolha_preco), 0) * 100) / 100; return [ROT_GRUPO[g], { ...c, correios: ref || null }]; })) },
      notas: ["Preços reais do Melhor Envio (conta da Mágio) no momento da cotação; frete real = valor da etiqueta, a cobrar = com margem/arredondamento do lote.",
        `Estado de SP (Grande SP e interior) vai por rota própria (${opCusto.rotulo}); fora do estado, Correios. Pedágios das praças no traçado de cada rota entram no custo. ${opCusto.terceiro ? `Custo do terceiro = combustível (km ÷ consumo × preço do litro) + desgaste por km + motorista (horas × R$/h, com mínimo por rota) + extras.` : `Custo do Nelson = km das rotas planejadas × ${opCusto.tarifaNelson.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}/km.`}`],
    });
    const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `cotacao-lote-${lote.numero}-${new Date().toISOString().slice(0, 10)}.html`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast.success(`HTML baixado com ${linhas.length} entrega(s)${Object.values(f).some(Boolean) ? " e os filtros da tela já aplicados" : ""}.`);
  }

  const [exportando, setExportando] = useState(false);
  /** Relatório gerencial: custo de cada entrega (frete da transportadora ou rateio da rota própria + isopor + Gelo-X). */
  async function exportar() {
    setExportando(true);
    try {
    const linhas = itens.map((i) => {
      const cs = (i.cotacoes ?? []) as Cotacao[];
      const ok = opcoesDoModo(cs, modo);
      const me = ok.find((c) => c.fonte === "MELHOR_ENVIO");
      const ll = ok.find((c) => c.fonte === "LALAMOVE");
      return { Linha: i.linha, Cliente: i.cliente ?? "", Pedido: i.pedido ?? "", Item: itemDe(i).nome, Qtd: i.qtd ?? 1, "Peso cotado (kg)": carga(i).peso, Isopor: itemDe(i).isopor ? "sim" : "", "Gelo-X/vol.": itemDe(i).gelox || "", "Custo isopor/Gelo-X R$": carga(i).custoTermico || "", Entrega: propria(i) ? "Rota própria" : "Transportadora", Endereço: [i.endereco, i.numero].filter(Boolean).join(", "), Bairro: i.bairro ?? "", Cidade: i.cidade ?? "", UF: i.uf ?? "", CEP: i.cep,
        [modo === "GERAL" ? "Melhor Envio (mais barato)" : "Correios (escolha do modo)"]: me ? `${me.transportadora} ${me.servico}` : "", "Melhor Envio R$": me?.preco ?? "", "Melhor Envio prazo (dias)": me?.prazo ?? "",
        "Lalamove (mais barato)": ll?.servico ?? "", "Lalamove R$": ll?.preco ?? "", "Escolhido": i.escolha_fonte ? `${ROT_FONTE[i.escolha_fonte]} · ${i.escolha_servico}` : "", "Frete real R$": propria(i) ? "" : i.escolha_preco ?? "", "Frete a cobrar do cliente R$": propria(i) ? "" : cobrar(i) ?? "", "Cotação de referência R$ (rota própria)": propria(i) ? i.escolha_preco ?? "" : "", "Rota própria (seq · previsto)": i.rota_seq ? `${i.rota_seq} · ${i.rota_eta ?? ""}` : "", Situação: i.status === "COTADO" ? "Cotado" : i.status === "ERRO" ? "Erro" : "Pendente", "Pedido Melhor Envio": i.me_status ?? "", "Protocolo": (i.me_pedidos ?? []).map((p: any) => p.protocolo).filter(Boolean).join(", "), "Rastreio": i.me_rastreio ?? "", Telefone: i.telefone ?? "", "CPF/CNPJ": i.documento ?? "", Observação: i.erro ?? "" };
    });
    const [{ montarRelatorioLote }, { ratearRota, ROT_RATEIO }, { ROT_REGIAO, rotuloSetor }] = await Promise.all([import("@/lib/relatorio-lote-excel"), import("@/lib/rateio-rota"), import("@/lib/rota-propria")]);
    const rotas = rotasXls.data ?? [];
    const porId: Record<string, any> = Object.fromEntries(rotas.map((r: any) => [r.id, r]));
    // rota própria: o custo de cada rota (já com o frete fechado, se houver) é rateado pelas entregas dela
    const o = ((await sb.rpc("log_origem_fabrica")).data ?? null) as any;
    const origem = o?.lat ? { lat: +o.lat, lng: +o.lng } : null;
    let metodo: "DISTANCIA" | "IGUAL" = "DISTANCIA"; try { if (localStorage.getItem("rota-rateio") === "IGUAL") metodo = "IGUAL"; } catch { /* sem storage */ }
    const freteRota = new Map<string, number>();
    for (const r of rotas) {
      const ps = itens.filter((i) => i.rota_id === r.id && propria(i)).sort((a, b) => a.rota_seq - b.rota_seq);
      for (const x of ratearRota(ps, origem, [{ chave: "frete", rotulo: "Frete", valor: opCusto.porRota[r.id]?.total ?? 0 }], metodo)) freteRota.set(x.id, x.total);
    }
    const ordemG = ["FORA_SP", "INTERIOR_SP", "GRANDE_SP"]; const reg = regiaoDasRotas(rotas);
    const ent = itens.map((i) => {
      const c = carga(i); const it = c.item; const pr = propria(i); const r = pr && i.rota_id ? porId[i.rota_id] : null;
      const isoQ = it.isopor ? c.volumes : 0; const gxQ = c.volumes * Math.max(0, it.gelox ?? 0);
      const esc = ((i.cotacoes ?? []) as Cotacao[]).find((x) => x.fonte === i.escolha_fonte && x.preco != null && Number(x.preco) === Number(i.escolha_preco));
      return { g: grupoEntrega(i, reg), e: {
        linha: i.linha, cliente: i.cliente ?? "", pedido: i.pedido ?? "", endereco: [i.endereco, i.numero, i.complemento].filter(Boolean).join(", "), bairro: i.bairro ?? "", cidade: i.cidade ?? "", uf: i.uf ?? "", cep: i.cep ?? "",
        grupo: ROT_GRUPO[grupoEntrega(i, reg)], modal: pr ? "Rota própria" as const : "Transportadora" as const,
        servico: pr ? (r ? `Rota ${r.ordem} · ${opCusto.porRota[r.id]?.nome ?? ""}` : "Rota própria (sem rota)") : (i.escolha_servico ? String(i.escolha_servico) : "não cotado"),
        rota: r?.ordem ?? null, seq: pr ? i.rota_seq ?? null : null, dia: r?.dia ?? null, motorista: r ? opCusto.porRota[r.id]?.nome ?? "" : "",
        item: it.nome, qtd: c.qtd, volumes: c.volumes, peso: c.peso, prazo: pr ? null : esc?.prazo ?? null,
        frete: pr ? freteRota.get(i.id) ?? 0 : Number(i.escolha_preco ?? 0),
        isoporQtd: isoQ, isopor: Math.round(isoQ * term.isopor_custo * 100) / 100, geloxQtd: gxQ, gelox: Math.round(gxQ * term.gelox_custo * 100) / 100,
        cobrar: cobrar(i), referencia: pr && i.escolha_preco != null ? Number(i.escolha_preco) : null,
        situacao: pr ? (i.entrega_status === "ENTREGUE" ? "Entregue" : r ? "Roteirizada" : "Sem rota") : i.status === "COTADO" ? "Cotado" : i.status === "ERRO" ? "Erro" : "Pendente" } };
    }).sort((a, b) => ordemG.indexOf(a.g) - ordemG.indexOf(b.g) || a.e.modal.localeCompare(b.e.modal) || (a.e.rota ?? 0) - (b.e.rota ?? 0) || (a.e.seq ?? 0) - (b.e.seq ?? 0) || a.e.linha - b.e.linha).map((x) => x.e);
    const rotasRel = rotas.map((r: any) => { const c = opCusto.porRota[r.id]; const ps = itens.filter((i) => i.rota_id === r.id && propria(i)); const ref = ps.filter((i) => i.escolha_preco != null);
      return { ordem: r.ordem, dia: r.dia ?? null, motorista: c?.nome ?? "", regiao: r.setor && r.setor !== "INTERIOR" ? `Grande SP · ${rotuloSetor(r.setor)}` : ROT_REGIAO[(r.regiao ?? "GRANDE_SP") as "GRANDE_SP"],
        entregas: ps.length, km: Number(r.km_total ?? 0), horas: Math.round(Number(r.duracao_min ?? 0) / 6) / 10, calculado: c?.estimado ?? 0, ajuste: c?.ajuste ?? 0, custo: c?.total ?? 0,
        correios: ref.length ? Math.round(ref.reduce((s2, i) => s2 + Number(i.escolha_preco), 0) * 100) / 100 : null }; });
    const buf = await montarRelatorioLote({ lote: lote?.nome ?? "", numero: lote?.numero ?? "", modo: ROT_MODO[modo], geradoEm: new Date(), isoporCusto: term.isopor_custo, geloxCusto: term.gelox_custo,
      repassar: !!term.repassar, margemPct: Number(parLote.margem_pct ?? 0), freteFechado: (opCusto as any).fechado ?? null, rpa: (() => { const r = lerRpaLote(parLote); return r ? rpaDoLiquido(r.liquido, paramsDoRpa(r)) : null; })(), freteCalculado: (opCusto as any).estimado ?? opCusto.total,
      metodoRateio: ROT_RATEIO[metodo].toLowerCase(), dados: linhas }, ent, rotasRel);
    const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const a = document.createElement("a"); a.href = url; a.download = `custo-logistico-lote-${lote?.numero ?? ""}-${new Date().toISOString().slice(0, 10)}.xlsx`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast.success(`Relatório gerado: ${ent.length} entregas, custo com frete, isopor e Gelo-X.`);
    } catch (e: any) { toast.error(e?.message ?? "Não consegui gerar o Excel."); } finally { setExportando(false); }
  }

  const pendentes = itens.filter((i) => i.status !== "COTADO" && !propria(i)).map((i) => i.id);
  const rem = remQ.data?.remetente;
  const faltaPedido = (i: any) => (rem ? pendenciasPedido(i, rem, servicoIdDe(i.cotacoes, i)) : ["carregando remetente"]);
  const prontas = itens.filter((i) => !propria(i) && i.status === "COTADO" && !i.me_status && i.escolha_fonte === "MELHOR_ENVIO");
  const prontasOk = rem ? prontas.filter((i) => !faltaPedido(i).length) : [];
  const gspCotar = itens.filter((i) => !propria(i) && estadoSP(i) && !i.fora_rota_motivo).map((i) => i.id); // tiradas da rota pela gestão ficam nos Correios
  const selIds = itens.filter((i) => sel.has(i.id)).map((i) => i.id);
  const todosVis = visiveis.length > 0 && visiveis.every((i) => sel.has(i.id));
  const errosPrev = previa?.linhas.filter((l) => l.erros.length).length ?? 0;

  return (
    <div className="w-full space-y-4">
      <Hero titulo="Cotação em lote" sub="Planilha de endereços → Melhor Envio via Correios (padrão) ou cotação geral pelo melhor valor (todas as transportadoras + Lalamove em SP) → exportação.">
        <Button variant="secondary" size="sm" onClick={() => arq.current?.click()}><Upload className="size-4" />Importar planilha</Button>
        <input ref={arq} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void ler(f); e.target.value = ""; }} />
      </Hero>
      <div className="flex flex-wrap gap-2 text-xs">
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 font-semibold ${integ.data?.melhorEnvio ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}`}>{integ.data?.melhorEnvio ? <CheckCircle2 className="size-3.5" /> : <AlertTriangle className="size-3.5" />}Melhor Envio {integ.data?.melhorEnvio ? `conectado${integ.data.melhorEnvioSandbox ? " (SANDBOX — preços de teste)" : " (produção)"}${integ.data.melhorEnvioConta ? ` · conta ${integ.data.melhorEnvioConta}` : ""}` : "sem token"}</span>
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 font-semibold ${integ.data?.lalamove ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{integ.data?.lalamove ? <CheckCircle2 className="size-3.5" /> : <AlertTriangle className="size-3.5" />}Lalamove {integ.data?.lalamove ? (integ.data.lalamoveSandbox ? "conectada (sandbox — preços fictícios)" : "conectada") : "aguardando chaves da API (SP cota só Melhor Envio)"}</span>
      </div>

      {previa && <Secao letra="A" titulo={`Nova planilha · ${previa.arquivo}`} acao={<button type="button" onClick={() => setPrevia(null)} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:underline"><X className="size-3.5" />Descartar</button>}>
        <p className="mb-2 text-xs">{previa.linhas.length} endereço(s) · {previa.linhas.filter((l) => grandeSP(l.cep)).length} na Grande SP · {previa.linhas.filter((l) => cotaLalamove(l.uf) && !grandeSP(l.cep)).length} no interior de SP · {previa.linhas.filter((l) => !cotaLalamove(l.uf)).length} fora de SP · <span className={errosPrev ? "font-semibold text-red-600" : "text-emerald-700"}>{errosPrev} com erro (ficam fora do lote)</span></p>
        <div className="grid gap-2 sm:grid-cols-4">
          <Campo l="Nome do lote" className="sm:col-span-2"><input className={inputCls} value={nome} onChange={(e) => setNome(e.target.value)} /></Campo>
          <Campo l="Margem sobre o frete (%)"><input className={inputCls} inputMode="decimal" value={margemPrev.margem_pct} onChange={(e) => setMargemPrev({ ...margemPrev, margem_pct: e.target.value })} /></Campo>
          <Campo l="Arredondar o frete cobrado"><select className={inputCls} value={margemPrev.arredondar} onChange={(e) => setMargemPrev({ ...margemPrev, arredondar: e.target.value })}><option value="0">Não (centavos)</option><option value="1">Para o real de cima</option></select></Campo>
          <Campo l="Cotação" className="sm:col-span-2"><select className={inputCls} value={modoPrev} onChange={(e) => setModoPrev(e.target.value as ModoCotacao)}><option value="CORREIOS">Correios (padrão) — PAC, SEDEX e Mini Envios via Melhor Envio</option><option value="GERAL">Geral — melhor valor entre todas as transportadoras + Lalamove (SP)</option></select></Campo>
        </div>
        <div className="mt-2 text-xs font-semibold">Itens do lote {previa.linhas.some((l) => l.item) ? "(lidos da coluna Item da planilha — ajuste valor e medidas)" : "(cada entrega usa o item escolhido; troque por entrega depois)"}</div>
        <div className="mt-1"><CatalogoItens itens={catPrev} onChange={setCatPrev} /></div>
        <div className="mt-2"><EditorTermico v={termPrev} onChange={setTermPrev} /></div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" className="size-4" checked={gspRota} onChange={(e) => setGspRota(e.target.checked)} /><Car className="size-4" />Estado de SP (Grande SP e interior) vai por rota própria; fora do estado segue nos Correios</label>
          <Button onClick={() => void criarLote()} disabled={!!prog}><Play className="size-4" />Criar lote e cotar</Button>
        </div>
        <p className="mt-1 text-[11px] text-muted-foreground">Peso, volumes e valor da mercadoria vindos da planilha (por pedido) têm prioridade sobre o item. O valor da mercadoria entra no seguro da cotação real do Melhor Envio. Colunas opcionais: Item (ou Kit/Produto) e Quantidade.</p>
        <div className="mt-2 max-h-[40vh] overflow-auto rounded-lg border"><table className="w-full text-sm">
          <thead className="sticky top-0 bg-muted"><tr className="text-left text-[11px] uppercase text-muted-foreground"><th className="p-2">Linha</th><th className="p-2">Endereço</th><th className="p-2">Bairro</th><th className="p-2">UF</th><th className="p-2">CEP</th><th className="p-2">Item</th><th className="p-2">Entrega</th><th className="p-2">Validação</th></tr></thead>
          <tbody>{previa.linhas.map((l) => <tr key={l.linha} className={`border-t ${l.erros.length ? "bg-red-50" : ""}`}><td className="p-2 text-xs text-muted-foreground">{l.linha}</td><td className="p-2">{[l.endereco, l.numero].filter(Boolean).join(", ")}</td><td className="p-2 text-xs">{l.bairro}</td><td className="p-2 font-semibold">{l.uf}</td><td className="p-2 font-mono text-xs">{l.cep}</td><td className="p-2 text-xs">{l.item ?? "—"}{l.qtd ? ` × ${l.qtd}` : ""}</td><td className="p-2 text-xs">{gspRota && grandeSP(l.cep) ? "Rota própria" : "Transportadora"}</td><td className="p-2 text-xs">{l.erros.length ? <span className="text-red-700">{l.erros.join("; ")}</span> : <span className="text-emerald-700">ok</span>}</td></tr>)}</tbody></table></div>
      </Secao>}

      <Secao letra={previa ? "B" : "A"} titulo="Lotes" acao={<select className="h-8 rounded-md border bg-background px-2 text-xs" value={atual ?? ""} onChange={(e) => { setLoteId(e.target.value); setSel(new Set()); setEdCat(null); }}>{(lotesQ.data ?? []).map((l) => <option key={l.id} value={l.id}>#{l.numero} · {l.nome} · {dh(l.criado_em)}</option>)}</select>}>
        {!lotesQ.data?.length ? <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">Nenhum lote ainda. Importe a planilha de endereços (colunas Endereço, Número, Bairro, UF, CEP; opcionais Cliente, Pedido, Item, Quantidade, Peso, Volumes, Valor).</p> : <>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-7">
            <CardKpi t="Entregas" v={nf(res.entregas)} sub={`${res.cotadas} cotadas · ${res.erros} com erro${res.pendentes ? ` · ${res.pendentes} pendentes` : ""}${res.rotaPropria.n ? ` · ${res.rotaPropria.n} rota própria` : ""}`} />
            <CardKpi t="Frete real (escolhido)" v={brl(res.total + opCusto.total)} sub={`transportadoras ${brl(res.total)}${res.rotaPropria.n ? ` + rota própria ${brl(opCusto.total)}` : ""} · média ${brl((res.total + opCusto.total) / Math.max(1, res.cotadas + res.rotaPropria.roteirizadas))}`} borda="border-l-emerald-500" />
            <CardKpi t="A cobrar dos clientes" v={brl(totalCobrar)} sub={[parLote.margem_pct ? `margem ${nf(parLote.margem_pct, 1)}%` : "", parLote.arredondar ? "arredondado" : "", term.repassar ? "+ isopor/Gelo-X" : ""].filter(Boolean).join(" · ") || "= frete real"} borda="border-l-violet-500" />
            <CardKpi t="Rota própria (estado de SP)" v={res.rotaPropria.n ? brl(opCusto.total) : "—"} sub={res.rotaPropria.n ? `${res.rotaPropria.n} entregas · ${res.rotaPropria.roteirizadas} roteirizadas${lote?.parametros?.rota_rpa ? " · RPA" : opCusto.fechado != null ? " · frete fechado" : ""}${res.rotaPropria.referencia ? ` · Correios seria ${brl(res.rotaPropria.referencia)}` : ""}` : "nenhuma"} borda="border-l-sky-500" />
            <CardKpi t="SP (transportadora)" v={brl(res.sp.total)} sub={`${res.sp.n} entrega(s)`} />
            <CardKpi t="Fora de SP" v={brl(res.fora.total)} sub={`${res.fora.n} entrega(s)`} />
            {Object.entries(res.porFonte).map(([f, v]) => <CardKpi key={f} t={ROT_FONTE[f] ?? f} v={brl(v.total)} sub={`${v.n} entrega(s)`} borda="border-l-sky-500" />)}
          </div>
          {lote && <div className="mt-3"><VisaoExecutiva itens={itens} cobrar={cobrar} rotas={rotasXls.data ?? []} operador={{ ...opCusto, rpa: !!lote?.parametros?.rota_rpa }} /></div>}
          {lote && <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/50 p-2 text-sm">
            <b>Cotação</b>
            {(["SEDEX", "CORREIOS", "GERAL"] as ModoCotacao[]).map((m) => <Button key={m} size="sm" variant={modo === m ? "default" : "outline"} disabled={trocandoModo || !!prog} onClick={() => void trocarModo(m)}>{trocandoModo && modo !== m ? <Loader2 className="size-4 animate-spin" /> : null}{ROT_MODO[m]}</Button>)}
            <span className="text-xs text-muted-foreground">{modo === "SEDEX" ? "Chocolate: usa o SEDEX dos Correios sempre que atende o CEP; se não atender, o Correios mais barato." : modo === "CORREIOS" ? "Só Correios no Melhor Envio (PAC, SEDEX, Mini Envios), pelo menor preço." : "Todas as transportadoras do Melhor Envio + Lalamove em SP; vale a de melhor valor."} Trocar o modo recalcula a escolha com as cotações já feitas.</span>
          </div>}
          {lote && <div className="mt-3 rounded-lg border p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm font-semibold">Itens do lote, embalagem térmica e margem
              {!edCat ? <Button size="sm" variant="outline" disabled={!!prog} onClick={() => setEdCat({ itens: paraEdicao(cat), margem_pct: String(parLote.margem_pct).replace(".", ","), arredondar: String(parLote.arredondar), termico: termicoParaEdicao(term) })}>Editar itens, isopor/Gelo-X e margem</Button>
                : <div className="flex flex-wrap gap-2"><Button size="sm" variant="ghost" onClick={() => setEdCat(null)}>Cancelar</Button>
                  <Button size="sm" variant="outline" onClick={() => void salvarCatalogo(false)}>Salvar só margem/repasse</Button>
                  <Button size="sm" onClick={() => void salvarCatalogo(true)}><RefreshCw className="size-4" />Salvar e recotar no Melhor Envio</Button></div>}</div>
            {edCat ? <div className="space-y-2">
              <CatalogoItens itens={edCat.itens} onChange={(v) => setEdCat({ ...edCat, itens: v })} uso={usoItens} />
              <EditorTermico v={edCat.termico} onChange={(v) => setEdCat({ ...edCat, termico: v })} />
              <div className="grid gap-2 sm:grid-cols-4">
                <Campo l="Margem sobre o frete (%)"><input className={inputCls} inputMode="decimal" value={edCat.margem_pct} onChange={(e) => setEdCat({ ...edCat, margem_pct: e.target.value })} /></Campo>
                <Campo l="Arredondar o frete cobrado"><select className={inputCls} value={edCat.arredondar} onChange={(e) => setEdCat({ ...edCat, arredondar: e.target.value })}><option value="0">Não (centavos)</option><option value="1">Para o real de cima</option></select></Campo>
              </div>
              <p className="text-[11px] text-muted-foreground">Valor, peso, medidas, isopor e Gelo-X mudam o preço real: use "Salvar e recotar" (recota as entregas por transportadora e as de rota própria que já tinham cotação). Margem, arredondamento e repasse do isopor/Gelo-X só mudam o valor a cobrar.</p>
            </div> : <div className="flex flex-wrap gap-1.5 text-xs">{cat.map((c) => <span key={c.id} className="rounded-md border bg-muted/40 px-2 py-1"><b>{c.nome}</b> · {brl(c.valor)} · {nf(c.peso_kg, 2)} kg × {nf(c.volumes)} vol · {nf(c.altura)}×{nf(c.largura)}×{nf(c.comprimento)} cm{c.isopor ? " · isopor" : ""}{c.gelox ? ` · ${c.gelox} Gelo-X/vol` : ""} <span className="text-muted-foreground">({usoItens[c.id] ?? 0})</span></span>)}
              <span className="px-2 py-1 text-muted-foreground">margem {nf(parLote.margem_pct, 1)}%{parLote.arredondar ? " · arredondado" : ""}{term.repassar ? " · custo isopor/Gelo-X somado ao cobrado" : ""}</span></div>}
          </div>}
          {lote && <div className="mt-3"><RemetentePainel pendencias={prontas.length - prontasOk.length} /></div>}
          <div className="my-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-56 flex-1"><Search className="absolute left-2 top-2 size-4 text-muted-foreground" /><Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cliente, endereço, cidade ou CEP" className="h-8 pl-8" /></div>
            {([["todos", "Todos"], ["transp", "Transportadora"], ["propria", "Rota própria"], ["sp", "SP"], ["fora", "Fora de SP"], ["erros", "Com erro"]] as const).map(([f, t]) => <Button key={f} size="sm" variant={filtro === f ? "default" : "outline"} onClick={() => setFiltro(f)}>{t}</Button>)}
            {prog ? <Button size="sm" variant="outline" onClick={() => { parar.current = true; }}><Loader2 className="size-4 animate-spin" />Cotando {prog.feito}/{prog.total} · parar</Button>
              : <>{pendentes.length > 0 && <Button size="sm" onClick={() => atual && void processar(atual, pendentes)}><Play className="size-4" />Cotar pendentes e erros ({pendentes.length})</Button>}
                <Button size="sm" variant="outline" onClick={() => atual && void processar(atual, itens.filter((i) => !propria(i)).map((i) => i.id))} disabled={!itens.length}><RefreshCw className="size-4" />Recotar transportadoras</Button>
                {gspCotar.length > 0 && <Button size="sm" variant="outline" onClick={() => void alterar(gspCotar, { modo: "ROTA_PROPRIA" })}><Car className="size-4" />Estado de SP → rota própria ({gspCotar.length})</Button>}</>}
            <Button size="sm" variant="outline" onClick={() => void exportar()} disabled={!itens.length || exportando}>{exportando ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}Exportar Excel</Button>
            <Button size="sm" variant="outline" onClick={baixarHtml} disabled={!itens.length}><FileCode className="size-4" />Baixar HTML</Button>
            {pedProg ? <Button size="sm" variant="outline" disabled><Loader2 className="size-4 animate-spin" />{pedProg}</Button>
              : prontasOk.length > 0 && <Button size="sm" className="bg-violet-700 hover:bg-violet-800" disabled={!!prog} onClick={() => void gerarPedidos(prontasOk)}><PackageCheck className="size-4" />Gerar pedidos no Melhor Envio ({prontasOk.length})</Button>}
          </div>
          {selIds.length > 0 && <div className="mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-slate-900 bg-slate-50 p-2 text-xs">
            <b>{selIds.length} selecionada(s)</b>
            <select className="h-8 rounded-md border bg-background px-1" value={lote_item} onChange={(e) => setLoteItem(e.target.value)}><option value="">Item…</option>{cat.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select>
            <input className="h-8 w-16 rounded-md border bg-background px-1" inputMode="numeric" placeholder="Qtd" value={loteQtd} onChange={(e) => setLoteQtd(e.target.value)} />
            <Button size="sm" variant="outline" disabled={!lote_item && !(Number(loteQtd) > 0)} onClick={() => { const c: Record<string, unknown> = {}; if (lote_item) c.item_id = lote_item; if (Number(loteQtd) > 0) c.qtd = Number(loteQtd); void alterar(selIds, c); }}>Aplicar item/qtd</Button>
            <Button size="sm" variant="outline" onClick={() => void alterar(selIds, { modo: "ROTA_PROPRIA" })}><Car className="size-4" />Rota própria</Button>
            <Button size="sm" variant="outline" onClick={() => void alterar(selIds, { modo: "COTAR" })}><Truck className="size-4" />Transportadora</Button>
            <Button size="sm" variant="outline" disabled={!!prog} onClick={() => atual && void processar(atual, selIds)}><Play className="size-4" />Cotar selecionadas</Button>
            <span className="mx-1 h-6 w-px bg-slate-300" />
            <Button size="sm" variant="outline" disabled={!!pedProg} onClick={() => void gerarPedidos(itens.filter((i) => sel.has(i.id) && !i.me_status))}><PackageCheck className="size-4" />Gerar pedido</Button>
            {!confCompra ? <Button size="sm" variant="outline" disabled={!!pedProg || !itens.some((i) => sel.has(i.id) && i.me_status === "CARRINHO")} onClick={() => setConfCompra(true)}>Comprar etiquetas</Button>
              : (() => { const alvo = itens.filter((i) => sel.has(i.id) && i.me_status === "CARRINHO"); const tot = alvo.reduce((s, i) => s + (i.me_pedidos ?? []).reduce((a: number, p: any) => a + (p.preco ?? 0), 0), 0);
                return <span className="inline-flex items-center gap-1 rounded-md border border-violet-400 bg-violet-50 px-2 py-1">Comprar {alvo.length} etiqueta(s) · {brl(tot)} do saldo{remQ.data?.saldo != null ? ` (${brl(remQ.data.saldo)})` : ""}?
                  <Button size="sm" className="h-7 bg-violet-700 hover:bg-violet-800" onClick={() => void acaoPedidos("comprar", alvo.map((i) => i.id))}>Confirmar compra</Button><Button size="sm" variant="ghost" className="h-7" onClick={() => setConfCompra(false)}>Cancelar</Button></span>; })()}
            <Button size="sm" variant="outline" disabled={!!pedProg || !itens.some((i) => sel.has(i.id) && ["GERADA", "POSTADA"].includes(i.me_status))} onClick={() => void acaoPedidos("imprimir", selIds)}><Printer className="size-4" />Imprimir etiquetas</Button>
            <Button size="sm" variant="outline" disabled={!!pedProg || !itens.some((i) => sel.has(i.id) && i.me_status)} onClick={() => void acaoPedidos("atualizar", selIds)}><RefreshCw className="size-4" />Atualizar status</Button>
            <Button size="sm" variant="outline" disabled={!!pedProg || !itens.some((i) => sel.has(i.id) && i.me_status === "CARRINHO")} onClick={() => void acaoPedidos("remover", selIds)}>Tirar do carrinho</Button>
            <button type="button" className="ml-auto text-muted-foreground hover:underline" onClick={() => setSel(new Set())}>limpar seleção</button>
          </div>}
          {prog && <div className="mb-2 h-1.5 overflow-hidden rounded bg-muted"><div className="h-full bg-emerald-500 transition-all" style={{ width: `${(prog.feito / Math.max(1, prog.total)) * 100}%` }} /></div>}
          <div className="max-h-[65vh] overflow-auto rounded-lg border"><table className="w-full text-sm">
            <thead className="sticky top-0 z-10 bg-muted"><tr className="text-left text-[11px] uppercase text-muted-foreground"><th className="p-2"><input type="checkbox" className="size-4" checked={todosVis} onChange={(e) => { const n = new Set(sel); visiveis.forEach((i) => (e.target.checked ? n.add(i.id) : n.delete(i.id))); setSel(n); }} /></th><th className="p-2">#</th><th className="p-2">Destino</th><th className="p-2">Item × qtd</th><th className="p-2">{modo === "GERAL" ? "Melhor Envio" : "Correios (Melhor Envio)"}</th><th className="p-2">Lalamove</th><th className="p-2">Escolhido</th><th className="p-2 text-right">Cobrar do cliente</th><th className="p-2">Pedido (Melhor Envio)</th></tr></thead>
            <tbody>{visiveis.map((i) => {
              const cs = ((i.cotacoes ?? []) as Cotacao[]);
              const validas = opcoesDoModo(cs, modo);
              const me = validas.find((c) => c.fonte === "MELHOR_ENVIO"); const ll = validas.find((c) => c.fonte === "LALAMOVE");
              const selk = validas.findIndex((c) => c.fonte === i.escolha_fonte && chaveOpcao(c) === i.escolha_servico);
              const pr = propria(i); const cg = carga(i);
              return <tr key={i.id} className={`border-t align-top ${pr ? "bg-sky-50/40" : ""}`}>
                <td className="p-2"><input type="checkbox" className="size-4" checked={sel.has(i.id)} onChange={(e) => { const n = new Set(sel); if (e.target.checked) n.add(i.id); else n.delete(i.id); setSel(n); }} /></td>
                <td className="p-2 text-xs text-muted-foreground">{i.linha}</td>
                <td className="p-2"><div className="leading-tight">{i.cliente && <b>{i.cliente} · </b>}{[i.endereco, i.numero].filter(Boolean).join(", ")}</div><div className="text-xs text-muted-foreground">{[i.bairro, [i.cidade, i.uf].filter(Boolean).join("/"), i.cep].filter(Boolean).join(" · ")}</div>
                  <button type="button" onClick={() => void alterar([i.id], { modo: pr ? "COTAR" : "ROTA_PROPRIA" })} className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${pr ? "bg-sky-100 text-sky-800" : "bg-slate-100 text-slate-700"}`} title="Alternar entre rota própria e transportadora">{pr ? <><Car className="size-3" />Rota própria</> : <><Truck className="size-3" />Transportadora</>}</button>
                  <button type="button" title="Editar endereço" aria-label="Editar endereço" className="ml-1 mt-1 inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-200" onClick={() => setEdEnd({ id: i.id, modo: i.modo ?? "", cliente: i.cliente ?? "", endereco: i.endereco ?? "", numero: i.numero ?? "", complemento: i.complemento ?? "", bairro: i.bairro ?? "", cidade: i.cidade ?? "", uf: i.uf ?? "", cep: i.cep ?? "" })}><Pencil className="size-3" />Editar</button>
                  <button type="button" title="Remover da lista" aria-label="Remover da lista" className="ml-1 mt-1 inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700 hover:bg-red-100" onClick={() => void removerEntrega(i)}><Trash2 className="size-3" />Remover</button>
                  {i.erro && !pr && <div className="mt-0.5 text-[11px] text-amber-700">{i.erro}</div>}</td>
                <td className="p-2 text-xs"><select className="h-7 w-full max-w-36 rounded-md border bg-background px-1 disabled:opacity-80" value={itemDe(i).id} disabled={propria(i) && !!caixaRelevo} title={propria(i) && caixaRelevo ? "Rota própria sempre leva Caixa relevo" : undefined} onChange={(e) => void alterar([i.id], { item_id: e.target.value })}>{cat.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select>
                  <input key={`${i.id}-${i.qtd}`} className="mt-1 h-7 w-14 rounded-md border bg-background px-1" inputMode="numeric" defaultValue={String(i.qtd ?? 1)} onBlur={(e) => { const q = Number(e.target.value.replace(",", ".")); if (q > 0 && q !== Number(i.qtd ?? 1)) void alterar([i.id], { qtd: q }); }} />
                  <div className="mt-0.5 text-[10px] text-muted-foreground">{nf(cg.volumes)} vol · {nf(cg.peso, 2)} kg{itemDe(i).isopor ? " · isopor" : ""}{itemDe(i).gelox ? ` · ${itemDe(i).gelox} Gelo-X` : ""}</div></td>
                <td className="p-2 text-xs">{me ? <><b className="tabular-nums">{brl(me.preco)}</b><div className="text-muted-foreground">{me.transportadora} {me.servico}{me.prazo ? ` · ${prazoRot(me)}` : ""}</div></> : i.status === "PENDENTE" && !pr ? "…" : "—"}</td>
                <td className="p-2 text-xs">{modo !== "GERAL" ? <span className="text-muted-foreground">só na Geral</span> : !cotaLalamove(i.uf) ? <span className="text-muted-foreground">fora de SP</span> : ll ? <><b className="tabular-nums">{brl(ll.preco)}</b><div className="text-muted-foreground">{ll.servico}{ll.distancia_km ? ` · ${nf(ll.distancia_km, 1)} km` : ""}</div></> : i.status === "PENDENTE" && !pr ? "…" : "—"}</td>
                <td className="p-2 text-xs">{pr ? <div><div className="font-semibold text-sky-800">{i.rota_seq ? `Rota própria · parada ${i.rota_seq} · ${i.rota_eta}` : "Rota própria · ainda sem rota"}</div>
                    <button type="button" disabled={!!prog} onClick={() => atual && void processar(atual, [i.id])} className="mt-0.5 text-[10px] text-muted-foreground underline">{validas.length ? "recotar referência" : "cotar transportadora (referência)"}</button></div>
                  : validas.length ? <select className="h-8 w-full max-w-64 rounded-md border bg-background px-1 text-xs" value={selk < 0 ? "" : String(selk)} onChange={(e) => { const c = validas[Number(e.target.value)]; if (c) void escolher(i, c); }}>
                  {selk < 0 && <option value="">—</option>}{validas.map((c, k) => <option key={k} value={k}>{brl(c.preco)} · {opRot(c)}</option>)}</select> : i.status === "PENDENTE" ? <span className="text-muted-foreground">aguardando</span> : <span className="text-red-600">sem opção</span>}
                  {i.escolha_manual && !pr && <div className="mt-0.5 text-[10px] text-muted-foreground">escolha manual</div>}</td>
                <td className="p-2 text-right text-sm font-bold tabular-nums text-violet-800">{cobrar(i) != null ? brl(cobrar(i)) : <span className="text-muted-foreground">{pr ? "sem rota" : "—"}</span>}{pr && <div className="text-[10px] font-normal text-muted-foreground" title="Rota própria: frete real = custo da rota rateado pelas entregas">rota {brl(freteReal(i) ?? 0)}{i.escolha_preco != null ? ` · Correios ${brl(Number(i.escolha_preco))}` : ""}</div>}</td>
                <td className="w-44 p-2 text-xs">{!pr && <>
                  <StatusPedidoMe it={i} />
                  {!i.me_status && i.status === "COTADO" && i.escolha_fonte === "MELHOR_ENVIO" && (() => { const f = faltaPedido(i); return f.length
                    ? <div className="mt-0.5 text-[10px] text-amber-700" title={f.join("; ")}>falta: {f.slice(0, 2).join("; ")}{f.length > 2 ? "…" : ""}</div>
                    : <button type="button" disabled={!!pedProg} onClick={() => void gerarPedidos([i])} className="mt-0.5 inline-flex items-center gap-1 rounded-md border border-violet-300 px-2 py-0.5 text-[10px] font-semibold text-violet-800 hover:bg-violet-50"><PackageCheck className="size-3" />Gerar pedido</button>; })()}
                  <button type="button" onClick={() => setEdDest(i)} className="mt-0.5 block text-[10px] text-muted-foreground underline">destinatário{i.documento || i.telefone ? "" : " (completar)"}</button></>}</td>
              </tr>; })}
              {!visiveis.length && <tr><td colSpan={9} className="p-4 text-center text-xs text-muted-foreground">{itensQ.isLoading ? "Carregando…" : "Nenhuma entrega neste filtro."}</td></tr>}</tbody></table></div>
          <DestinatarioDialog item={edDest} onClose={() => setEdDest(null)} onSalvo={async () => { setEdDest(null); await recarregar(); }} />
          {lote && <p className="mt-2 flex items-center gap-1 text-[11px] text-muted-foreground"><FileSpreadsheet className="size-3.5" />{lote.arquivo} · criado {dh(lote.criado_em)} · preços reais do Melhor Envio (conta conectada, com os descontos da conta)</p>}
        </>}
      </Secao>

      {lote && <Secao letra={previa ? "C" : "B"} titulo="Rota própria · Estado de SP">
        <p className="mb-2 text-xs text-muted-foreground">Entregas marcadas como rota própria saem da fábrica com carro próprio. Informe o período de entrega (início e prazo final), os dias e a jornada: o sistema agrupa por região, ordena cada rota pelo menor caminho (ida e volta) e mostra o horário previsto de cada entrega. Rotas que não couberem no período ficam sinalizadas.</p>
        <RotaPropria key={lote.id} lote={lote} itens={itens} cotando={!!prog} onCotarReferencia={(ids) => processar(lote.id, ids)} onAtualizar={async () => { await recarregar(); await qc.invalidateQueries({ queryKey: ["log-lotes"] }); await rotasXls.refetch(); }} />
      </Secao>}
      <Dialog open={!!edEnd} onOpenChange={(o) => !o && setEdEnd(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Editar endereço da entrega</DialogTitle></DialogHeader>
          {edEnd && <div className="grid grid-cols-2 gap-2">
            {([["cliente", "Cliente", 2], ["endereco", "Endereço", 2], ["numero", "Número", 1], ["complemento", "Complemento", 1], ["bairro", "Bairro", 2], ["cidade", "Cidade", 1], ["uf", "UF", 1], ["cep", "CEP", 1]] as const).map(([k, l, span]) =>
              <label key={k} className={`text-xs ${span === 2 ? "col-span-2" : ""}`}>{l}<Input className="mt-1" value={edEnd[k]} onChange={(e) => setEdEnd({ ...edEnd, [k]: e.target.value })} maxLength={k === "uf" ? 2 : 200} /></label>)}
            <p className="col-span-2 text-[11px] text-muted-foreground">Ao salvar, as cotações antigas desta entrega são descartadas e ela é cotada de novo.</p>
          </div>}
          <DialogFooter><Button variant="outline" onClick={() => setEdEnd(null)}>Cancelar</Button><Button disabled={salvandoEnd} onClick={() => void salvarEndereco()}>{salvandoEnd && <Loader2 className="size-4 animate-spin" />}Salvar e recotar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
