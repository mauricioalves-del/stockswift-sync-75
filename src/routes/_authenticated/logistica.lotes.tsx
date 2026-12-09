// Cotação em lote: importa a planilha de endereços (fluxo recorrente), cota cada entrega no Melhor Envio (SP e fora)
// e na Lalamove (SP), sugere a opção mais barata e exporta o resultado. Histórico por lote.
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import * as XLSX from "xlsx";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Loader2, Play, RefreshCw, Search, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Secao } from "@/components/abast-dash/comum";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { brl, CardKpi, Campo, Hero, inputCls, nf, sb } from "@/components/logistica/ui";
import { cotarItemLote, statusCotacaoLote } from "@/lib/cotacao-lote.functions";
import { PARAMETROS_PADRAO, ROT_FONTE, ROT_PARAMETROS, cotaLalamove, lerParametros, precoCobrar, prepararLote, resumoLote, type Cotacao, type LinhaLote, type ParametrosLote } from "@/lib/cotacao-lote";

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
  const integ = useQuery({ queryKey: ["lote-integracoes"], queryFn: () => statusFn(), staleTime: 300000 });
  const [previa, setPrevia] = useState<{ arquivo: string; linhas: LinhaLote[] } | null>(null);
  const [nome, setNome] = useState("");
  const [par, setPar] = useState<Record<keyof ParametrosLote, string>>(Object.fromEntries(Object.entries(PARAMETROS_PADRAO).map(([k, v]) => [k, String(v)])) as any);
  const [loteId, setLoteId] = useState<string | null>(null);
  const [prog, setProg] = useState<{ feito: number; total: number } | null>(null);
  const [busca, setBusca] = useState(""); const [filtro, setFiltro] = useState<"todos" | "sp" | "fora" | "erros">("todos");
  const parar = useRef(false); const arq = useRef<HTMLInputElement>(null);
  const [edPar, setEdPar] = useState<Record<string, string> | null>(null);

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
  const cobrar = (i: any) => precoCobrar(i.escolha_preco, parLote);
  const totalCobrar = Math.round(itens.reduce((s, i) => s + (cobrar(i) ?? 0), 0) * 100) / 100;
  const termo = busca.trim().toLowerCase();
  const visiveis = itens.filter((i) => (!termo || `${i.cliente ?? ""} ${i.endereco} ${i.bairro ?? ""} ${i.cidade ?? ""} ${i.cep}`.toLowerCase().includes(termo))
    && (filtro === "todos" || (filtro === "sp" ? cotaLalamove(i.uf) : filtro === "fora" ? !cotaLalamove(i.uf) : i.status === "ERRO")));

  async function ler(f: File) {
    try {
      const w = XLSX.read(await f.arrayBuffer(), { type: "array" });
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(w.Sheets[w.SheetNames[0]], { defval: "", raw: true });
      if (!rows.length || rows.length > 2000) throw new Error("A planilha deve ter entre 1 e 2000 endereços.");
      setPrevia({ arquivo: f.name, linhas: prepararLote(rows) });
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
    const parametros = lerParametros(par);
    const { data: u } = await sb.auth.getUser();
    const { data: l, error } = await sb.from("log_lotes_cotacao").insert({ nome: nome.trim() || previa.arquivo, arquivo: previa.arquivo, parametros, criado_por_nome: u.user?.email ?? null }).select("id").single();
    if (error) { toast.error(error.message); return; }
    const linhas = validas.map((x) => ({ lote_id: l.id, linha: x.linha, cliente: x.cliente, pedido: x.pedido, endereco: x.endereco, numero: x.numero, complemento: x.complemento, bairro: x.bairro, cidade: x.cidade, uf: x.uf, cep: x.cep, peso_kg: x.peso_kg, volumes: x.volumes, valor: x.valor }));
    for (let k = 0; k < linhas.length; k += 500) { const r = await sb.from("log_lote_itens").insert(linhas.slice(k, k + 500)); if (r.error) { toast.error(r.error.message); return; } }
    const { data: ids } = await sb.from("log_lote_itens").select("id").eq("lote_id", l.id).order("linha");
    setPrevia(null); setLoteId(l.id); await qc.invalidateQueries({ queryKey: ["log-lotes"] });
    toast.success(`Lote criado com ${linhas.length} endereço(s). Cotando…`);
    await processar(l.id, (ids ?? []).map((x: any) => x.id));
  }

  async function escolher(item: any, c: Cotacao) {
    const r = await sb.from("log_lote_itens").update({ escolha_fonte: c.fonte, escolha_servico: `${c.transportadora} · ${c.servico}`, escolha_preco: c.preco, escolha_prazo: c.prazo, escolha_manual: true }).eq("id", item.id);
    if (r.error) toast.error(r.error.message); else void qc.invalidateQueries({ queryKey: ["log-lote-itens", atual] });
  }

  async function salvarParametros(recotar: boolean) {
    if (!lote || !edPar) return;
    const novo = recotar ? lerParametros(edPar) : { ...parLote, margem_pct: lerParametros(edPar).margem_pct, arredondar: lerParametros(edPar).arredondar };
    const r = await sb.from("log_lotes_cotacao").update({ parametros: novo }).eq("id", lote.id);
    if (r.error) { toast.error(r.error.message); return; }
    setEdPar(null); await qc.invalidateQueries({ queryKey: ["log-lotes"] });
    if (recotar) { toast.success("Parâmetros salvos. Recotando o lote no Melhor Envio…"); await processar(lote.id, itens.map((i) => i.id)); }
    else toast.success("Margem atualizada.");
  }

  function exportar() {
    const linhas = itens.map((i) => {
      const cs = (i.cotacoes ?? []) as Cotacao[];
      const me = cs.filter((c) => c.fonte === "MELHOR_ENVIO" && c.preco).sort((a, b) => a.preco! - b.preco!)[0];
      const ll = cs.filter((c) => c.fonte === "LALAMOVE" && c.preco).sort((a, b) => a.preco! - b.preco!)[0];
      return { Linha: i.linha, Cliente: i.cliente ?? "", Pedido: i.pedido ?? "", Endereço: [i.endereco, i.numero].filter(Boolean).join(", "), Bairro: i.bairro ?? "", Cidade: i.cidade ?? "", UF: i.uf ?? "", CEP: i.cep,
        "Melhor Envio (mais barato)": me ? `${me.transportadora} ${me.servico}` : "", "Melhor Envio R$": me?.preco ?? "", "Melhor Envio prazo (dias)": me?.prazo ?? "",
        "Lalamove (mais barato)": ll?.servico ?? "", "Lalamove R$": ll?.preco ?? "", "Escolhido": i.escolha_fonte ? `${ROT_FONTE[i.escolha_fonte]} · ${i.escolha_servico}` : "", "Frete real R$": i.escolha_preco ?? "", "Frete a cobrar do cliente R$": cobrar(i) ?? "", Situação: i.status === "COTADO" ? "Cotado" : i.status === "ERRO" ? "Erro" : "Pendente", Observação: i.erro ?? "" };
    });
    const ws = XLSX.utils.json_to_sheet(linhas); ws["!cols"] = [6, 26, 12, 36, 18, 18, 5, 10, 26, 12, 10, 18, 10, 34, 12, 14, 10, 40].map((wch) => ({ wch }));
    const resumo = XLSX.utils.aoa_to_sheet([["Lote", lote?.nome ?? ""], ["Entregas", res.entregas], ["Cotadas", res.cotadas], ["Com erro", res.erros], ["Frete real escolhido (R$)", res.total], ["A cobrar dos clientes (R$)", totalCobrar], ["Valor médio da mercadoria (R$/entrega)", parLote.valor_declarado], ["Caixa (cm) / peso por volume (kg)", `${parLote.altura}×${parLote.largura}×${parLote.comprimento} / ${parLote.peso_kg}`], ["Margem (%)", parLote.margem_pct], ["SP (entregas / R$)", `${res.sp.n} / ${res.sp.total}`], ["Fora de SP (entregas / R$)", `${res.fora.n} / ${res.fora.total}`],
      ...Object.entries(res.porFonte).map(([f, v]) => [`${ROT_FONTE[f] ?? f} (entregas / R$)`, `${v.n} / ${v.total}`])]);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Cotações"); XLSX.utils.book_append_sheet(wb, resumo, "Resumo");
    XLSX.writeFile(wb, `cotacao-lote-${lote?.numero ?? ""}.xlsx`);
  }

  const pendentes = itens.filter((i) => i.status !== "COTADO").map((i) => i.id);
  const errosPrev = previa?.linhas.filter((l) => l.erros.length).length ?? 0;

  return (
    <div className="w-full space-y-4">
      <Hero titulo="Cotação em lote" sub="Planilha de endereços → Melhor Envio (SP e fora) + Lalamove (SP) → opção mais barata sugerida por entrega → exportação.">
        <Button variant="secondary" size="sm" onClick={() => arq.current?.click()}><Upload className="size-4" />Importar planilha</Button>
        <input ref={arq} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void ler(f); e.target.value = ""; }} />
      </Hero>
      <div className="flex flex-wrap gap-2 text-xs">
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 font-semibold ${integ.data?.melhorEnvio ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}`}>{integ.data?.melhorEnvio ? <CheckCircle2 className="size-3.5" /> : <AlertTriangle className="size-3.5" />}Melhor Envio {integ.data?.melhorEnvio ? "conectado" : "sem token"}</span>
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 font-semibold ${integ.data?.lalamove ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{integ.data?.lalamove ? <CheckCircle2 className="size-3.5" /> : <AlertTriangle className="size-3.5" />}Lalamove {integ.data?.lalamove ? (integ.data.lalamoveSandbox ? "conectada (sandbox — preços fictícios)" : "conectada") : "aguardando chaves da API (SP cota só Melhor Envio)"}</span>
      </div>

      {previa && <Secao letra="A" titulo={`Nova planilha · ${previa.arquivo}`} acao={<button type="button" onClick={() => setPrevia(null)} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:underline"><X className="size-3.5" />Descartar</button>}>
        <p className="mb-2 text-xs">{previa.linhas.length} endereço(s) · {previa.linhas.filter((l) => cotaLalamove(l.uf)).length} em SP · {previa.linhas.filter((l) => !cotaLalamove(l.uf)).length} fora de SP · <span className={errosPrev ? "font-semibold text-red-600" : "text-emerald-700"}>{errosPrev} com erro (ficam fora do lote)</span></p>
        <div className="grid gap-2 sm:grid-cols-5">
          <Campo l="Nome do lote" className="sm:col-span-5"><input className={inputCls} value={nome} onChange={(e) => setNome(e.target.value)} /></Campo>
          {ROT_PARAMETROS.map(([k, t]) => <Campo key={k} l={t}><input className={inputCls} inputMode="decimal" value={par[k]} onChange={(e) => setPar({ ...par, [k]: e.target.value })} /></Campo>)}
          <Campo l="Arredondar o frete cobrado"><select className={inputCls} value={par.arredondar} onChange={(e) => setPar({ ...par, arredondar: e.target.value })}><option value="0">Não (centavos)</option><option value="1">Para o real de cima</option></select></Campo>
          <div className="flex items-end"><Button className="w-full" onClick={() => void criarLote()} disabled={!!prog}><Play className="size-4" />Criar lote e cotar</Button></div>
        </div>
        <p className="mt-1 text-[11px] text-muted-foreground">Peso, volumes e valor da mercadoria da planilha (se houver) têm prioridade; o restante usa estes padrões. O valor da mercadoria entra no seguro da cotação real do Melhor Envio. O Melhor Envio cota por CEP; a Lalamove usa o endereço localizado no mapa.</p>
        <div className="mt-2 max-h-[40vh] overflow-auto rounded-lg border"><table className="w-full text-sm">
          <thead className="sticky top-0 bg-muted"><tr className="text-left text-[11px] uppercase text-muted-foreground"><th className="p-2">Linha</th><th className="p-2">Endereço</th><th className="p-2">Bairro</th><th className="p-2">UF</th><th className="p-2">CEP</th><th className="p-2">Validação</th></tr></thead>
          <tbody>{previa.linhas.map((l) => <tr key={l.linha} className={`border-t ${l.erros.length ? "bg-red-50" : ""}`}><td className="p-2 text-xs text-muted-foreground">{l.linha}</td><td className="p-2">{[l.endereco, l.numero].filter(Boolean).join(", ")}</td><td className="p-2 text-xs">{l.bairro}</td><td className="p-2 font-semibold">{l.uf}</td><td className="p-2 font-mono text-xs">{l.cep}</td><td className="p-2 text-xs">{l.erros.length ? <span className="text-red-700">{l.erros.join("; ")}</span> : <span className="text-emerald-700">ok</span>}</td></tr>)}</tbody></table></div>
      </Secao>}

      <Secao letra={previa ? "B" : "A"} titulo="Lotes" acao={<select className="h-8 rounded-md border bg-background px-2 text-xs" value={atual ?? ""} onChange={(e) => setLoteId(e.target.value)}>{(lotesQ.data ?? []).map((l) => <option key={l.id} value={l.id}>#{l.numero} · {l.nome} · {dh(l.criado_em)}</option>)}</select>}>
        {!lotesQ.data?.length ? <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">Nenhum lote ainda. Importe a planilha de endereços (colunas Endereço, Número, Bairro, UF, CEP; opcionais Cliente, Pedido, Peso, Volumes, Valor).</p> : <>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-7">
            <CardKpi t="Entregas" v={nf(res.entregas)} sub={`${res.cotadas} cotadas · ${res.erros} com erro${res.pendentes ? ` · ${res.pendentes} pendentes` : ""}`} />
            <CardKpi t="Frete real (escolhido)" v={brl(res.total)} sub={res.cotadas ? `média ${brl(res.total / res.cotadas)}` : ""} borda="border-l-emerald-500" />
            <CardKpi t="A cobrar dos clientes" v={brl(totalCobrar)} sub={parLote.margem_pct || parLote.arredondar ? `margem ${nf(parLote.margem_pct, 1)}%${parLote.arredondar ? " · arredondado" : ""}` : "= frete real"} borda="border-l-violet-500" />
            <CardKpi t="SP" v={brl(res.sp.total)} sub={`${res.sp.n} entrega(s)`} />
            <CardKpi t="Fora de SP" v={brl(res.fora.total)} sub={`${res.fora.n} entrega(s)`} />
            {Object.entries(res.porFonte).map(([f, v]) => <CardKpi key={f} t={ROT_FONTE[f] ?? f} v={brl(v.total)} sub={`${v.n} entrega(s)`} borda="border-l-sky-500" />)}
          </div>
          {lote && <div className="mt-3 rounded-lg border p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm font-semibold">Parâmetros da cotação deste lote
              {!edPar ? <Button size="sm" variant="outline" disabled={!!prog} onClick={() => setEdPar(Object.fromEntries(Object.entries(parLote).map(([k, v]) => [k, String(v).replace(".", ",")])))}>Editar valor da mercadoria, medidas e margem</Button>
                : <div className="flex gap-2"><Button size="sm" variant="ghost" onClick={() => setEdPar(null)}>Cancelar</Button>
                  <Button size="sm" variant="outline" onClick={() => void salvarParametros(false)}>Salvar só a margem</Button>
                  <Button size="sm" onClick={() => void salvarParametros(true)}><RefreshCw className="size-4" />Salvar e recotar no Melhor Envio</Button></div>}</div>
            {edPar ? <div className="grid gap-2 sm:grid-cols-4">
              {ROT_PARAMETROS.map(([k, t]) => <Campo key={k} l={t}><input className={inputCls} inputMode="decimal" value={edPar[k] ?? ""} onChange={(e) => setEdPar({ ...edPar, [k]: e.target.value })} /></Campo>)}
              <Campo l="Arredondar o frete cobrado"><select className={inputCls} value={edPar.arredondar ?? "0"} onChange={(e) => setEdPar({ ...edPar, arredondar: e.target.value })}><option value="0">Não (centavos)</option><option value="1">Para o real de cima</option></select></Campo>
              <p className="text-[11px] text-muted-foreground sm:col-span-4">Valor da mercadoria, peso e medidas mudam o preço real (seguro, cubagem): use "Salvar e recotar". A margem e o arredondamento só mudam o valor a cobrar, sem nova cotação. Entregas com escolha manual mantêm a transportadora escolhida.</p>
            </div> : <p className="text-xs text-muted-foreground">Mercadoria {brl(parLote.valor_declarado)}/entrega · {nf(parLote.peso_kg, 2)} kg × {nf(parLote.volumes)} volume(s) · caixa {nf(parLote.altura)}×{nf(parLote.largura)}×{nf(parLote.comprimento)} cm · margem {nf(parLote.margem_pct, 1)}%{parLote.arredondar ? " · arredondado para o real de cima" : ""}</p>}
          </div>}
          <div className="my-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-56 flex-1"><Search className="absolute left-2 top-2 size-4 text-muted-foreground" /><Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cliente, endereço, cidade ou CEP" className="h-8 pl-8" /></div>
            {([["todos", "Todos"], ["sp", "SP"], ["fora", "Fora de SP"], ["erros", "Com erro"]] as const).map(([f, t]) => <Button key={f} size="sm" variant={filtro === f ? "default" : "outline"} onClick={() => setFiltro(f)}>{t}</Button>)}
            {prog ? <Button size="sm" variant="outline" onClick={() => { parar.current = true; }}><Loader2 className="size-4 animate-spin" />Cotando {prog.feito}/{prog.total} · parar</Button>
              : <>{pendentes.length > 0 && <Button size="sm" onClick={() => atual && void processar(atual, pendentes)}><Play className="size-4" />Cotar pendentes e erros ({pendentes.length})</Button>}
                <Button size="sm" variant="outline" onClick={() => atual && void processar(atual, itens.map((i) => i.id))} disabled={!itens.length}><RefreshCw className="size-4" />Recotar tudo</Button></>}
            <Button size="sm" variant="outline" onClick={exportar} disabled={!itens.length}><Download className="size-4" />Exportar Excel</Button>
          </div>
          {prog && <div className="mb-2 h-1.5 overflow-hidden rounded bg-muted"><div className="h-full bg-emerald-500 transition-all" style={{ width: `${(prog.feito / Math.max(1, prog.total)) * 100}%` }} /></div>}
          <div className="max-h-[65vh] overflow-auto rounded-lg border"><table className="w-full text-sm">
            <thead className="sticky top-0 z-10 bg-muted"><tr className="text-left text-[11px] uppercase text-muted-foreground"><th className="p-2">#</th><th className="p-2">Destino</th><th className="p-2">Melhor Envio</th><th className="p-2">Lalamove</th><th className="p-2">Escolhido</th><th className="p-2 text-right">Cobrar do cliente</th></tr></thead>
            <tbody>{visiveis.map((i) => {
              const cs = ((i.cotacoes ?? []) as Cotacao[]);
              const validas = cs.filter((c) => !c.erro && c.preco).sort((a, b) => a.preco! - b.preco!);
              const me = validas.find((c) => c.fonte === "MELHOR_ENVIO"); const ll = validas.find((c) => c.fonte === "LALAMOVE");
              const sel = validas.findIndex((c) => c.fonte === i.escolha_fonte && `${c.transportadora} · ${c.servico}` === i.escolha_servico);
              return <tr key={i.id} className="border-t align-top">
                <td className="p-2 text-xs text-muted-foreground">{i.linha}</td>
                <td className="p-2"><div className="leading-tight">{i.cliente && <b>{i.cliente} · </b>}{[i.endereco, i.numero].filter(Boolean).join(", ")}</div><div className="text-xs text-muted-foreground">{[i.bairro, [i.cidade, i.uf].filter(Boolean).join("/"), i.cep].filter(Boolean).join(" · ")}</div>
                  {i.erro && <div className="mt-0.5 text-[11px] text-amber-700">{i.erro}</div>}</td>
                <td className="p-2 text-xs">{me ? <><b className="tabular-nums">{brl(me.preco)}</b><div className="text-muted-foreground">{me.transportadora} {me.servico}{me.prazo ? ` · ${me.prazo} d` : ""}</div></> : i.status === "PENDENTE" ? "…" : "—"}</td>
                <td className="p-2 text-xs">{!cotaLalamove(i.uf) ? <span className="text-muted-foreground">fora de SP</span> : ll ? <><b className="tabular-nums">{brl(ll.preco)}</b><div className="text-muted-foreground">{ll.servico}{ll.distancia_km ? ` · ${nf(ll.distancia_km, 1)} km` : ""}</div></> : i.status === "PENDENTE" ? "…" : "—"}</td>
                <td className="p-2 text-xs">{validas.length ? <select className="h-8 w-full max-w-64 rounded-md border bg-background px-1 text-xs" value={sel < 0 ? "" : String(sel)} onChange={(e) => { const c = validas[Number(e.target.value)]; if (c) void escolher(i, c); }}>
                  {sel < 0 && <option value="">—</option>}{validas.map((c, k) => <option key={k} value={k}>{brl(c.preco)} · {opRot(c)}</option>)}</select> : i.status === "PENDENTE" ? <span className="text-muted-foreground">aguardando</span> : <span className="text-red-600">sem opção</span>}
                  {i.escolha_manual && <div className="mt-0.5 text-[10px] text-muted-foreground">escolha manual</div>}</td>
                <td className="p-2 text-right text-sm font-bold tabular-nums text-violet-800">{brl(cobrar(i))}</td>
              </tr>; })}
              {!visiveis.length && <tr><td colSpan={6} className="p-4 text-center text-xs text-muted-foreground">{itensQ.isLoading ? "Carregando…" : "Nenhuma entrega neste filtro."}</td></tr>}</tbody></table></div>
          {lote && <p className="mt-2 flex items-center gap-1 text-[11px] text-muted-foreground"><FileSpreadsheet className="size-3.5" />{lote.arquivo} · criado {dh(lote.criado_em)} · preços reais do Melhor Envio (conta conectada, com os descontos da conta)</p>}
        </>}
      </Secao>
    </div>
  );
}
