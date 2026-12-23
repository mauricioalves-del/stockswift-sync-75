import { createFileRoute } from "@tanstack/react-router";
import { Fragment, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell, LabelList } from "recharts";
import { ChevronDown, ChevronRight, Download, Loader2, Save, ShieldCheck, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/fetch-all";
import { useRole } from "@/hooks/useRole";
import { CardKpi, Hero, brl, dataBR, inputCls, nf } from "@/components/logistica/ui";
import { Button } from "@/components/ui/button";
import {
  calcularVarejo, nkV, PARAM_VAREJO_PADRAO, STATUS_VAREJO,
  type ItemVarejo, type ParamVarejo, type StatusVarejo,
} from "@/lib/shelf-varejo";

export const Route = createFileRoute("/_authenticated/shelf-life/varejo")({
  component: ShelfVarejoPage,
  head: () => ({
    meta: [
      { title: "Controle Shelf Varejo | Shelf Life" },
      { name: "description", content: "Produtos acabados que atendem a parceria de varejo (shelf mínimo) e os que não têm estoque elegível suficiente." },
    ],
  }),
});

const sb = supabase as any;
const GRUPO_ACABADO = "Produto Acabado";
type Aba = "executiva" | "produtos" | "previsao" | "parametros";
type Demanda = { id_produto: string; descricao: string | null; volume_mes: number; observacao: string | null; atualizado_por_nome: string | null; atualizado_em: string };

const hojeISO = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const pct = (v: number | null | undefined) => (v == null ? "—" : `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const dias = (v: number | null | undefined) => (v == null ? "—" : `${nf(v, 0)} d`);

function Selo({ s }: { s: StatusVarejo }) {
  const st = STATUS_VAREJO[s];
  return <span title={st.dica} className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${st.classe}`}>{st.rotulo}</span>;
}

function useDadosVarejo() {
  return useQuery({
    queryKey: ["shelf-varejo"],
    staleTime: 30_000,
    queryFn: async () => {
      const { data: cfgAbast } = await sb.from("abast_config").select("chave, valor").eq("chave", "cd_almoxarifado");
      const cd = String(cfgAbast?.[0]?.valor || "Alm_SP_Fabrica");
      const [cfg, demandas, grupos, familias, produtos, estoque, reservas] = await Promise.all([
        sb.from("shelf_varejo_config").select("chave, valor").then((r: any) => r.data ?? []),
        fetchAll<Demanda>((f, t) => sb.from("shelf_varejo_demanda").select("id_produto, descricao, volume_mes, observacao, atualizado_por_nome, atualizado_em").order("id_produto").range(f, t)),
        fetchAll<any>((f, t) => sb.from("grupo_produtos").select("grupo, codigo_produto").eq("grupo", GRUPO_ACABADO).order("codigo_produto").range(f, t)),
        fetchAll<any>((f, t) => sb.from("familias").select("codigo_produto, familia").order("codigo_produto").range(f, t)),
        fetchAll<any>((f, t) => sb.from("abast_produto").select("id_produto, full_case").order("id_produto").range(f, t)),
        fetchAll<any>((f, t) => sb.from("estoque_sistemico").select("id_produto, descricao, lote, data_validade, quantidade, custo_unitario").eq("origem", cd).gt("quantidade", 0).order("id_produto").order("lote").range(f, t)),
        (async () => {
          const { data: ps } = await sb.from("abast_pedidos").select("id").in("status", ["ABERTO", "EM_SEPARACAO"]);
          if (!ps?.length) return [] as any[];
          const { data: its } = await sb.from("abast_pedido_itens").select("id_produto, qtd_pedida, qtd_separada, aceito").in("pedido_id", ps.map((p: any) => p.id));
          return (its ?? []).filter((i: any) => i.aceito !== false);
        })(),
      ]);
      const c = Object.fromEntries((cfg as any[]).map((x) => [x.chave, x.valor]));
      const n = (v: any, p: number) => (v === undefined || v === null || v === "" || !Number.isFinite(Number(v)) ? p : Number(v));
      const param: ParamVarejo = {
        shelfMin: n(c.shelf_min_dias, PARAM_VAREJO_PADRAO.shelfMin), diasMin: n(c.dias_min, PARAM_VAREJO_PADRAO.diasMin),
        diasIdeal: Math.max(1, n(c.dias_ideal, PARAM_VAREJO_PADRAO.diasIdeal)), diasMax: n(c.dias_max, PARAM_VAREJO_PADRAO.diasMax), diasSeguranca: n(c.dias_seguranca, PARAM_VAREJO_PADRAO.diasSeguranca),
      };
      return { cd, param, demandas, grupos, familias, produtos, estoque, reservas };
    },
  });
}

function ShelfVarejoPage() {
  const { isAdmin, role } = useRole();
  const gestor = isAdmin || role === "GERENTE";
  const q = useDadosVarejo();
  const [aba, setAba] = useState<Aba>("executiva");
  const [filtroProd, setFiltroProd] = useState<StatusVarejo | "TODOS">("TODOS");
  const hoje = hojeISO();

  const base = useMemo(() => {
    const d = q.data; if (!d) return null;
    const acabado = new Set(d.grupos.map((g: any) => nkV(g.codigo_produto)));
    const famDe = new Map<string, string>(d.familias.map((f: any) => [nkV(f.codigo_produto), String(f.familia ?? "")]));
    const fcDe = new Map<string, number>(d.produtos.map((p: any) => [nkV(p.id_produto), Number(p.full_case) || 1]));
    const demDe = new Map<string, Demanda>(d.demandas.map((x: Demanda) => [nkV(x.id_produto), x]));
    const resDe = new Map<string, number>();
    for (const r of d.reservas) { const k = nkV(r.id_produto); resDe.set(k, (resDe.get(k) ?? 0) + Math.max(0, (Number(r.qtd_pedida) || 0) - (Number(r.qtd_separada) || 0))); }
    const porSku = new Map<string, { sku: string; desc: string; custo: number; lotes: { lote: string; validade: string | null; quantidade: number }[] }>();
    for (const e of d.estoque) {
      const k = nkV(e.id_produto); if (!acabado.has(k)) continue;
      const x = porSku.get(k) ?? { sku: String(e.id_produto), desc: "", custo: 0, lotes: [] };
      if (!x.desc && e.descricao) x.desc = e.descricao;
      if (!x.custo && Number(e.custo_unitario) > 0) x.custo = Number(e.custo_unitario);
      x.lotes.push({ lote: String(e.lote ?? "—"), validade: e.data_validade ? String(e.data_validade).slice(0, 10) : null, quantidade: Number(e.quantidade) || 0 });
      porSku.set(k, x);
    }
    for (const [k, dm] of demDe) if (!porSku.has(k)) porSku.set(k, { sku: dm.id_produto, desc: dm.descricao ?? "", custo: 0, lotes: [] });
    const itens: ItemVarejo[] = [...porSku.entries()].map(([k, x]) => calcularVarejo({
      sku: x.sku, descricao: x.desc || demDe.get(k)?.descricao || "", familia: famDe.get(k) ?? "", caixa: fcDe.get(k) ?? 1, custo: x.custo,
      volumeMes: Number(demDe.get(k)?.volume_mes) || 0, reservado: resDe.get(k) ?? 0, lotes: x.lotes,
    }, d.param, hoje));
    itens.sort((a, b) => STATUS_VAREJO[a.status].ordem - STATUS_VAREJO[b.status].ordem || b.necessidade - a.necessidade || b.apto - a.apto);
    return { itens, acabado, demDe };
  }, [q.data, hoje]);

  const abas: { k: Aba; r: string }[] = [
    { k: "executiva", r: "Visão executiva" }, { k: "produtos", r: "Produtos e lotes" },
    { k: "previsao", r: "Previsão do parceiro" }, { k: "parametros", r: "Parâmetros" },
  ];
  const p = q.data?.param ?? PARAM_VAREJO_PADRAO;

  return (
    <div className="w-full min-w-0 space-y-4">
      <Hero titulo="Controle Shelf Varejo" sub={`Parceria de varejo: só aceita produto acabado com shelf ≥ ${p.shelfMin} dias até a validade. Estoque do CD (${q.data?.cd ?? "…"}), demanda prevista do parceiro e a lógica de reposição (mínimo = ponto de pedido, repõe até o ideal em caixa fechada).`}>
        <ShieldCheck className="size-6 text-emerald-300" />
      </Hero>

      <div className="flex flex-wrap gap-1 border-b">
        {abas.map((a) => (
          <button key={a.k} onClick={() => setAba(a.k)} className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${aba === a.k ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>{a.r}</button>
        ))}
      </div>

      {q.isLoading && <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Carregando estoque, lotes e previsão…</div>}
      {q.isError && <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">Não consegui carregar os dados: {String((q.error as any)?.message ?? q.error)}</div>}

      {base && aba === "executiva" && <Executiva itens={base.itens} p={p} irPara={(s) => { setFiltroProd(s); setAba("produtos"); }} />}
      {base && aba === "produtos" && <Produtos itens={base.itens} p={p} inicial={filtroProd} />}
      {base && aba === "previsao" && <Previsao itens={base.itens} gestor={gestor} acabado={base.acabado} />}
      {q.data && aba === "parametros" && <Parametros p={p} gestor={gestor} />}
    </div>
  );
}

function Executiva({ itens, p, irPara }: { itens: ItemVarejo[]; p: ParamVarejo; irPara: (s: StatusVarejo | "TODOS") => void }) {
  const comPrev = itens.filter((i) => i.demandaDia > 0);
  const cont = (s: StatusVarejo) => itens.filter((i) => i.status === s).length;
  const atende = cont("atende"), atencao = cont("atencao"), insuf = cont("insuficiente"), semApto = cont("sem_apto");
  const saldo = itens.reduce((s, i) => s + i.saldoCD, 0), apto = itens.reduce((s, i) => s + i.apto, 0);
  const valorApto = itens.reduce((s, i) => s + i.valorApto, 0);
  const valorTotal = itens.reduce((s, i) => s + i.saldoCD * i.custo, 0);
  const nec = comPrev.reduce((s, i) => s + i.necessidade, 0), valorNec = comPrev.reduce((s, i) => s + i.valorNecessidade, 0);
  const perde30 = itens.reduce((s, i) => s + i.perde30, 0);
  const perdeTot = comPrev.reduce((s, i) => s + i.perdeElegibilidade, 0);
  const skuAptoSemPrev = itens.filter((i) => i.status === "sem_demanda" && i.apto > 0).length;
  const comApto = itens.filter((i) => i.apto > 0).length;
  const grafico = (Object.keys(STATUS_VAREJO) as StatusVarejo[]).filter((s) => s !== "sem_estoque").map((s) => ({ s, nome: STATUS_VAREJO[s].rotulo, qtd: cont(s), cor: STATUS_VAREJO[s].cor }));
  const criticos = itens.filter((i) => i.status === "sem_apto" || i.status === "insuficiente").sort((a, b) => b.valorNecessidade - a.valorNecessidade || b.necessidade - a.necessidade).slice(0, 15);
  const atendem = itens.filter((i) => i.status === "atende" || i.status === "atencao").sort((a, b) => (b.coberturaEfetiva ?? 0) - (a.coberturaEfetiva ?? 0)).slice(0, 15);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <CardKpi t="SKUs com previsão" v={nf(comPrev.length)} sub={`de ${nf(itens.length)} produtos acabados no CD/previsão`} />
        <CardKpi t="Atendem a parceria" v={comPrev.length ? pct((atende + atencao) / comPrev.length) : "—"} sub={`${atende} atendem · ${atencao} em atenção`} borda="border-l-emerald-500" tom="text-emerald-700" />
        <CardKpi t="Não atendem / insuficientes" v={nf(semApto + insuf)} sub={`${semApto} sem lote elegível · ${insuf} abaixo do mínimo`} borda="border-l-red-500" tom="text-red-700" />
        <CardKpi t={`Estoque elegível (≥ ${p.shelfMin} d)`} v={pct(saldo ? apto / saldo : null)} sub={`${nf(apto)} de ${nf(saldo)} un · ${brl(valorApto, 0)} de ${brl(valorTotal, 0)}`} borda="border-l-sky-500" />
        <CardKpi t="Necessidade até o ideal" v={`${nf(nec)} un`} sub={`${brl(valorNec, 0)} a custo · repor/produzir`} borda="border-l-orange-500" tom="text-orange-700" />
        <CardKpi t="Perde elegibilidade" v={`${nf(perde30)} un`} sub={`em até 30 dias · ${nf(perdeTot)} un não vendem a tempo pela previsão`} borda="border-l-amber-500" tom="text-amber-700" />
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="rounded-xl border bg-card p-4 lg:col-span-2">
          <div className="mb-2 text-sm font-semibold">Produtos por situação</div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={grafico} layout="vertical" margin={{ left: 10, right: 30 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" allowDecimals={false} fontSize={11} />
                <YAxis type="category" dataKey="nome" width={95} fontSize={11} />
                <Tooltip formatter={(v: any) => [`${v} SKUs`, "Produtos"]} />
                <Bar dataKey="qtd" radius={[0, 4, 4, 0]} onClick={(x: any) => irPara(x.s)} className="cursor-pointer">
                  {grafico.map((g) => <Cell key={g.s} fill={g.cor} />)}
                  <LabelList dataKey="qtd" position="right" fontSize={11} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {comApto} SKUs têm lote elegível no CD; {skuAptoSemPrev} deles ainda <strong>sem previsão</strong> do parceiro (oportunidade de oferta). Clique numa barra para ver a lista.
          </p>
        </div>
        <div className="rounded-xl border bg-card p-4 lg:col-span-3">
          <div className="mb-2 flex items-center justify-between"><span className="text-sm font-semibold text-red-700">Não atendem a demanda prevista</span><Button size="sm" variant="ghost" onClick={() => irPara("insuficiente")}>Ver todos</Button></div>
          <TabelaResumo linhas={criticos} vazio="Nenhum produto com previsão está abaixo do mínimo." mostrarNec />
        </div>
      </div>

      <div className="rounded-xl border bg-card p-4">
        <div className="mb-2 flex items-center justify-between"><span className="text-sm font-semibold text-emerald-700">Atendem a parceria (maior cobertura elegível)</span><Button size="sm" variant="ghost" onClick={() => irPara("atende")}>Ver todos</Button></div>
        <TabelaResumo linhas={atendem} vazio="Nenhum produto com previsão atende ainda: cadastre o volume previsto na aba Previsão do parceiro." />
      </div>

      <div className="rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground">
        <strong>Como é calculado.</strong> Estoque elegível = lote do CD com {p.shelfMin} dias ou mais até a validade, descontado o que já está reservado por pedidos de loja em aberto (reserva sai dos lotes mais curtos, FEFO).
        Demanda/dia = volume mensal previsto ÷ 30. Mínimo = {p.diasMin} dias, ideal = {p.diasIdeal} dias{p.diasSeguranca ? ` + ${p.diasSeguranca} de segurança` : ""}, máximo = {p.diasMax} dias de demanda.
        A <strong>cobertura efetiva</strong> (do estoque elegível) considera que cada lote deixa de ser aceito pelo parceiro quando chega a {p.shelfMin} dias da validade: o que não dá tempo de vender não conta.
        Abaixo do mínimo, a necessidade repõe até o ideal em caixa fechada.
      </div>
    </div>
  );
}

function TabelaResumo({ linhas, vazio, mostrarNec }: { linhas: ItemVarejo[]; vazio: string; mostrarNec?: boolean }) {
  if (!linhas.length) return <p className="p-3 text-sm text-muted-foreground">{vazio}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead className="text-left text-muted-foreground"><tr className="border-b">
          <th className="py-1 pr-2">SKU</th><th className="pr-2">Produto</th><th className="pr-2">Situação</th>
          <th className="pr-2 text-right">Prev./mês</th><th className="pr-2 text-right">Elegível</th><th className="pr-2 text-right">Cobertura</th>
          {mostrarNec ? <><th className="pr-2 text-right">Necessidade</th><th className="text-right">Valor</th></> : <><th className="pr-2 text-right">Próx. perde em</th><th className="text-right">Valor elegível</th></>}
        </tr></thead>
        <tbody>{linhas.map((i) => (
          <tr key={i.sku} className="border-b last:border-0">
            <td className="py-1 pr-2 font-mono">{i.sku}</td><td className="max-w-[260px] truncate pr-2" title={i.descricao}>{i.descricao}</td><td className="pr-2"><Selo s={i.status} /></td>
            <td className="pr-2 text-right tabular-nums">{nf(i.volumeMes)}</td><td className="pr-2 text-right tabular-nums">{nf(i.apto)}</td><td className="pr-2 text-right tabular-nums">{dias(i.coberturaEfetiva)}</td>
            {mostrarNec ? <><td className="pr-2 text-right font-semibold tabular-nums">{nf(i.necessidade)}</td><td className="text-right tabular-nums">{brl(i.valorNecessidade, 0)}</td></>
              : <><td className="pr-2 text-right tabular-nums">{dias(i.diasAteProximo)}</td><td className="text-right tabular-nums">{brl(i.valorApto, 0)}</td></>}
          </tr>))}</tbody>
      </table>
    </div>
  );
}

function Produtos({ itens, p, inicial }: { itens: ItemVarejo[]; p: ParamVarejo; inicial: StatusVarejo | "TODOS" }) {
  const [status, setStatus] = useState<StatusVarejo | "TODOS" | "COMPREV">(inicial);
  const [fam, setFam] = useState("");
  const [busca, setBusca] = useState("");
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const familias = useMemo(() => [...new Set(itens.map((i) => i.familia).filter(Boolean))].sort(), [itens]);
  const linhas = useMemo(() => {
    const b = busca.trim().toLowerCase();
    return itens.filter((i) => (status === "TODOS" ? true : status === "COMPREV" ? i.demandaDia > 0 : i.status === status) && (!fam || i.familia === fam) && (!b || i.sku.toLowerCase().includes(b) || i.descricao.toLowerCase().includes(b)));
  }, [itens, status, fam, busca]);
  const alternar = (k: string) => setAbertos((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });

  async function exportar() {
    const XLSX = await import("xlsx");
    const rows = linhas.map((i) => ({
      SKU: i.sku, Produto: i.descricao, "Família": i.familia, "Situação": STATUS_VAREJO[i.status].rotulo,
      "Previsão parceiro (un/mês)": i.volumeMes, "Demanda/dia": Math.round(i.demandaDia * 100) / 100,
      "Saldo CD": i.saldoCD, "Reservado lojas": i.reservado, [`Estoque elegível (≥ ${p.shelfMin} d)`]: i.apto, "Não elegível": i.naoApto, "Sem validade": i.semValidade,
      "% elegível": i.pctApto == null ? null : Math.round(i.pctApto * 1000) / 10, "Cobertura efetiva (dias)": i.coberturaEfetiva == null ? null : Math.round(i.coberturaEfetiva),
      "Mínimo": i.minQ, Ideal: i.idealQ, "Máximo": i.maxQ, "Perde elegibilidade (un)": i.perdeElegibilidade, "Próximo lote elegível até": i.proximoAptoAte,
      Caixa: i.caixa, "Necessidade (un)": i.necessidade, "Necessidade (cx)": i.necessidadeCaixas, "Custo unit.": i.custo, "Valor elegível": Math.round(i.valorApto * 100) / 100, "Valor necessidade": Math.round(i.valorNecessidade * 100) / 100,
    }));
    const lotes = linhas.flatMap((i) => i.lotes.map((l) => ({ SKU: i.sku, Produto: i.descricao, Lote: l.lote, Validade: l.validade, "Dias até a validade": l.diasRestantes, "Elegível": l.apto ? "Sim" : "Não", "Elegível até": l.aptoAte, Quantidade: l.quantidade, "Reservado lojas": l.reservado, Livre: l.livre, "Vende a tempo (prev.)": Math.round(l.usado), "Perde elegibilidade": Math.round(l.perde) })));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "Produtos");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(lotes), "Lotes");
    XLSX.writeFile(wb, `Shelf_Varejo_${hojeISO()}.xlsx`);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-[11px] font-semibold text-muted-foreground">Situação
          <select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value as any)}>
            <option value="TODOS">Todas</option><option value="COMPREV">Com previsão</option>
            {(Object.keys(STATUS_VAREJO) as StatusVarejo[]).map((s) => <option key={s} value={s}>{STATUS_VAREJO[s].rotulo}</option>)}
          </select>
        </label>
        <label className="text-[11px] font-semibold text-muted-foreground">Família
          <select className={inputCls} value={fam} onChange={(e) => setFam(e.target.value)}><option value="">Todas</option>{familias.map((f) => <option key={f}>{f}</option>)}</select>
        </label>
        <label className="min-w-[220px] flex-1 text-[11px] font-semibold text-muted-foreground">Buscar
          <input className={inputCls} placeholder="SKU ou descrição" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </label>
        <Button size="sm" variant="outline" onClick={exportar}><Download className="mr-1 size-4" /> Excel</Button>
      </div>
      <div className="text-xs text-muted-foreground">{linhas.length} produtos · clique na linha para ver os lotes</div>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-xs">
          <thead className="bg-muted/50 text-left text-muted-foreground"><tr>
            <th className="w-6" /><th className="px-2 py-2">SKU</th><th className="px-2">Produto</th><th className="px-2">Situação</th>
            <th className="px-2 text-right">Prev./mês</th><th className="px-2 text-right">Saldo CD</th><th className="px-2 text-right">Reserv.</th>
            <th className="px-2 text-right">Elegível</th><th className="px-2 text-right">% elegível</th><th className="px-2 text-right">Cobertura</th>
            <th className="px-2 text-right">Mín / Ideal</th><th className="px-2 text-right">Perde eleg.</th><th className="px-2 text-right">Próx. elegível até</th><th className="px-2 text-right">Necessidade</th>
          </tr></thead>
          <tbody>
            {linhas.map((i) => {
              const ab = abertos.has(i.sku);
              return (
                <Fragment key={i.sku}>
                  <tr className="cursor-pointer border-t hover:bg-muted/30" onClick={() => alternar(i.sku)}>
                    <td className="pl-2">{ab ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}</td>
                    <td className="px-2 py-1.5 font-mono">{i.sku}</td>
                    <td className="max-w-[280px] truncate px-2" title={i.descricao}>{i.descricao}<div className="text-[10px] text-muted-foreground">{i.familia}</div></td>
                    <td className="px-2"><Selo s={i.status} /></td>
                    <td className="px-2 text-right tabular-nums">{i.volumeMes ? nf(i.volumeMes) : "—"}</td>
                    <td className="px-2 text-right tabular-nums">{nf(i.saldoCD)}</td>
                    <td className="px-2 text-right tabular-nums">{i.reservado ? nf(i.reservado) : "—"}</td>
                    <td className="px-2 text-right font-semibold tabular-nums">{nf(i.apto)}</td>
                    <td className="px-2 text-right tabular-nums">{pct(i.pctApto)}</td>
                    <td className="px-2 text-right tabular-nums">{dias(i.coberturaEfetiva)}</td>
                    <td className="px-2 text-right tabular-nums">{i.demandaDia > 0 ? `${nf(i.minQ)} / ${nf(i.idealQ)}` : "—"}</td>
                    <td className="px-2 text-right tabular-nums">{i.perdeElegibilidade ? nf(i.perdeElegibilidade) : "—"}</td>
                    <td className="px-2 text-right tabular-nums">{i.proximoAptoAte ? dataBR(i.proximoAptoAte) : "—"}</td>
                    <td className="px-2 text-right font-semibold tabular-nums">{i.necessidade ? `${nf(i.necessidade)}${i.caixa > 1 ? ` (${nf(i.necessidadeCaixas)} cx)` : ""}` : "—"}</td>
                  </tr>
                  {ab && (
                    <tr className="bg-muted/20"><td colSpan={14} className="px-8 py-2">
                      {i.lotes.length === 0 ? <span className="text-muted-foreground">Sem saldo no CD.</span> : (
                        <table className="w-full max-w-4xl text-[11px]">
                          <thead className="text-muted-foreground"><tr><th className="text-left">Lote</th><th className="text-left">Validade</th><th className="text-right">Dias até vencer</th><th className="text-left pl-3">Para o parceiro</th><th className="text-right">Qtd</th><th className="text-right">Reservado</th><th className="text-right">Vende a tempo</th><th className="text-right">Perde eleg.</th></tr></thead>
                          <tbody>{i.lotes.map((l, ix) => (
                            <tr key={ix} className="border-t">
                              <td className="font-mono">{l.lote}</td><td>{l.validade ? dataBR(l.validade) : "sem validade"}</td>
                              <td className="text-right tabular-nums">{l.diasRestantes ?? "—"}</td>
                              <td className="pl-3">{l.validade === null ? <span className="text-amber-700">Sem validade no sistema</span> : l.apto ? <span className="text-emerald-700">Elegível até {dataBR(l.aptoAte)}</span> : <span className="text-red-700">Abaixo de {p.shelfMin} dias</span>}</td>
                              <td className="text-right tabular-nums">{nf(l.quantidade)}</td><td className="text-right tabular-nums">{l.reservado ? nf(l.reservado) : "—"}</td>
                              <td className="text-right tabular-nums">{l.apto && i.demandaDia > 0 ? nf(l.usado) : "—"}</td><td className="text-right tabular-nums">{l.perde ? nf(l.perde) : "—"}</td>
                            </tr>))}</tbody>
                        </table>
                      )}
                    </td></tr>
                  )}
                </Fragment>
              );
            })}
            {!linhas.length && <tr><td colSpan={14} className="p-6 text-center text-muted-foreground">Nenhum produto nesse filtro.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Previsao({ itens, gestor, acabado }: { itens: ItemVarejo[]; gestor: boolean; acabado: Set<string> }) {
  const qc = useQueryClient();
  const [txt, setTxt] = useState<Record<string, string>>({});
  const [busca, setBusca] = useState("");
  const [soComPrev, setSoComPrev] = useState(false);
  const [novo, setNovo] = useState({ sku: "", volume: "" });
  const [salvando, setSalvando] = useState(false);
  const arq = useRef<HTMLInputElement>(null);
  const linhas = useMemo(() => {
    const b = busca.trim().toLowerCase();
    return [...itens].filter((i) => (!soComPrev || i.volumeMes > 0) && (!b || i.sku.toLowerCase().includes(b) || i.descricao.toLowerCase().includes(b))).sort((a, b) => (b.volumeMes > 0 ? 1 : 0) - (a.volumeMes > 0 ? 1 : 0) || b.apto - a.apto);
  }, [itens, busca, soComPrev]);
  const alterados = Object.entries(txt).filter(([sku, v]) => { const i = itens.find((x) => x.sku === sku); return i && String(i.volumeMes || "") !== v.trim(); });

  async function nomeUsuario() {
    const { data } = await supabase.auth.getUser();
    return (data.user?.user_metadata as any)?.full_name || data.user?.email || null;
  }
  async function gravar(lista: { sku: string; descricao: string; volume: number }[]) {
    const nome = await nomeUsuario();
    const apagar = lista.filter((l) => !(l.volume > 0)).map((l) => l.sku);
    const upsert = lista.filter((l) => l.volume > 0).map((l) => ({ id_produto: l.sku, descricao: l.descricao || null, volume_mes: l.volume, atualizado_por_nome: nome, atualizado_em: new Date().toISOString() }));
    if (upsert.length) { const { error } = await sb.from("shelf_varejo_demanda").upsert(upsert, { onConflict: "id_produto" }); if (error) throw error; }
    if (apagar.length) { const { error } = await sb.from("shelf_varejo_demanda").delete().in("id_produto", apagar); if (error) throw error; }
  }
  const num = (v: string) => { const n = Number(String(v).trim().replace(/\./g, "").replace(",", ".")); return Number.isFinite(n) && n >= 0 ? n : NaN; };

  async function salvarAlterados() {
    const lista = alterados.map(([sku, v]) => ({ sku, descricao: itens.find((x) => x.sku === sku)?.descricao ?? "", volume: v.trim() === "" ? 0 : num(v) }));
    if (lista.some((l) => Number.isNaN(l.volume))) { toast.error("Há volume inválido: use só números."); return; }
    setSalvando(true);
    try { await gravar(lista); toast.success(`${lista.length} previsões salvas.`); setTxt({}); qc.invalidateQueries({ queryKey: ["shelf-varejo"] }); }
    catch (e: any) { toast.error("Não consegui salvar: " + (e?.message ?? e)); } finally { setSalvando(false); }
  }
  async function adicionar() {
    const sku = novo.sku.trim(); const v = num(novo.volume);
    if (!sku || !(v > 0)) { toast.error("Informe o SKU e um volume mensal maior que zero."); return; }
    if (!acabado.has(nkV(sku))) { toast.error(`O SKU ${sku} não está no grupo Produto Acabado.`); return; }
    const ex = itens.find((i) => nkV(i.sku) === nkV(sku));
    let desc = ex?.descricao ?? "";
    if (!desc) { const { data } = await sb.from("estoque_sistemico").select("descricao").eq("id_produto", sku).limit(1); desc = data?.[0]?.descricao ?? ""; }
    setSalvando(true);
    try { await gravar([{ sku: ex?.sku ?? sku, descricao: desc, volume: v }]); toast.success(`Previsão de ${sku} salva.`); setNovo({ sku: "", volume: "" }); qc.invalidateQueries({ queryKey: ["shelf-varejo"] }); }
    catch (e: any) { toast.error("Não consegui salvar: " + (e?.message ?? e)); } finally { setSalvando(false); }
  }
  async function importar(f: File) {
    const XLSX = await import("xlsx");
    const wb = XLSX.read(await f.arrayBuffer());
    const rows: any[] = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" });
    const chave = (o: any, ...nomes: string[]) => { const k = Object.keys(o).find((x) => nomes.some((n) => x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(n))); return k ? o[k] : ""; };
    const lista: { sku: string; descricao: string; volume: number }[] = []; const fora: string[] = [];
    for (const r of rows) {
      const sku = String(chave(r, "sku", "codigo", "produto") ?? "").trim(); if (!sku) continue;
      const volRaw = chave(r, "volume", "previsao", "qtd", "quantidade");
      const v = typeof volRaw === "number" ? volRaw : num(String(volRaw));
      if (Number.isNaN(v)) continue;
      if (!acabado.has(nkV(sku))) { fora.push(sku); continue; }
      const ex = itens.find((i) => nkV(i.sku) === nkV(sku));
      lista.push({ sku: ex?.sku ?? sku, descricao: ex?.descricao || String(chave(r, "descri") ?? ""), volume: v });
    }
    if (!lista.length) { toast.error("Não achei linhas válidas. Use as colunas SKU e Volume mês."); return; }
    setSalvando(true);
    try { await gravar(lista); toast.success(`${lista.length} previsões importadas${fora.length ? `; ${fora.length} SKUs ignorados (não são produto acabado)` : ""}.`); qc.invalidateQueries({ queryKey: ["shelf-varejo"] }); }
    catch (e: any) { toast.error("Não consegui importar: " + (e?.message ?? e)); } finally { setSalvando(false); }
  }
  async function modelo() {
    const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(itens.filter((i) => i.apto > 0 || i.volumeMes > 0).map((i) => ({ SKU: i.sku, "Descrição": i.descricao, "Volume mês": i.volumeMes || "" }))), "Previsao");
    XLSX.writeFile(wb, "Modelo_Previsao_Varejo.xlsx");
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Volume mensal que o parceiro de varejo deve pedir de cada produto acabado (unidades). É a demanda usada no mínimo, ideal e necessidade. Deixar em branco remove a previsão.</p>
      {gestor ? (
        <div className="flex flex-wrap items-end gap-2 rounded-xl border bg-card p-3">
          <label className="text-[11px] font-semibold text-muted-foreground">SKU<input className={inputCls} value={novo.sku} onChange={(e) => setNovo({ ...novo, sku: e.target.value })} placeholder="Código" /></label>
          <label className="text-[11px] font-semibold text-muted-foreground">Volume mês (un)<input className={inputCls} inputMode="decimal" value={novo.volume} onChange={(e) => setNovo({ ...novo, volume: e.target.value })} /></label>
          <Button size="sm" onClick={adicionar} disabled={salvando}>Adicionar</Button>
          <div className="mx-2 h-8 w-px bg-border" />
          <Button size="sm" variant="outline" onClick={modelo}><Download className="mr-1 size-4" /> Modelo Excel</Button>
          <Button size="sm" variant="outline" onClick={() => arq.current?.click()} disabled={salvando}><Upload className="mr-1 size-4" /> Importar Excel</Button>
          <input ref={arq} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) importar(f); }} />
        </div>
      ) : <p className="text-xs text-amber-700">Somente gestores alteram a previsão.</p>}
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-[220px] flex-1 text-[11px] font-semibold text-muted-foreground">Buscar<input className={inputCls} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="SKU ou descrição" /></label>
        <label className="flex items-center gap-2 pb-2 text-xs"><input type="checkbox" checked={soComPrev} onChange={(e) => setSoComPrev(e.target.checked)} /> Só com previsão</label>
        {gestor && <Button size="sm" onClick={salvarAlterados} disabled={!alterados.length || salvando}>{salvando ? <Loader2 className="mr-1 size-4 animate-spin" /> : <Save className="mr-1 size-4" />} Salvar {alterados.length ? `(${alterados.length})` : ""}</Button>}
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-xs">
          <thead className="bg-muted/50 text-left text-muted-foreground"><tr><th className="px-2 py-2">SKU</th><th className="px-2">Produto</th><th className="px-2 text-right">Elegível no CD</th><th className="px-2 text-right">Volume mês (un)</th><th className="px-2">Situação</th></tr></thead>
          <tbody>{linhas.map((i) => (
            <tr key={i.sku} className="border-t">
              <td className="px-2 py-1 font-mono">{i.sku}</td><td className="max-w-[320px] truncate px-2" title={i.descricao}>{i.descricao}</td>
              <td className="px-2 text-right tabular-nums">{nf(i.apto)}</td>
              <td className="px-2 text-right">{gestor ? <input className="h-7 w-24 rounded border bg-background px-2 text-right tabular-nums" inputMode="decimal" value={txt[i.sku] ?? (i.volumeMes ? String(i.volumeMes) : "")} onChange={(e) => setTxt({ ...txt, [i.sku]: e.target.value })} /> : nf(i.volumeMes)}</td>
              <td className="px-2"><Selo s={i.status} /></td>
            </tr>))}</tbody>
        </table>
      </div>
    </div>
  );
}

function Parametros({ p, gestor }: { p: ParamVarejo; gestor: boolean }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ shelf_min_dias: String(p.shelfMin), dias_min: String(p.diasMin), dias_ideal: String(p.diasIdeal), dias_max: String(p.diasMax), dias_seguranca: String(p.diasSeguranca) });
  const [salvando, setSalvando] = useState(false);
  const campos: { k: keyof typeof f; r: string; d: string }[] = [
    { k: "shelf_min_dias", r: "Shelf mínimo aceito (dias até a validade)", d: "Lote com menos dias que isso não é aceito pelo parceiro." },
    { k: "dias_min", r: "Mínimo (dias de demanda)", d: "Ponto de pedido: abaixo disso o produto fica Insuficiente e gera necessidade." },
    { k: "dias_ideal", r: "Ideal (dias de demanda)", d: "A necessidade repõe até aqui, em caixa fechada." },
    { k: "dias_max", r: "Máximo (dias de demanda)", d: "Referência de excesso." },
    { k: "dias_seguranca", r: "Segurança (dias)", d: "Somada ao ideal e ao máximo." },
  ];
  async function salvar() {
    const vals = Object.entries(f).map(([chave, valor]) => ({ chave, valor: valor.trim().replace(",", "."), atualizado_em: new Date().toISOString() }));
    if (vals.some((v) => !Number.isFinite(Number(v.valor)) || Number(v.valor) < 0)) { toast.error("Use números maiores ou iguais a zero."); return; }
    if (Number(f.dias_min) > Number(f.dias_ideal) || Number(f.dias_ideal) > Number(f.dias_max)) { toast.error("O mínimo deve ser ≤ ideal ≤ máximo."); return; }
    setSalvando(true);
    const { error } = await sb.from("shelf_varejo_config").upsert(vals, { onConflict: "chave" });
    setSalvando(false);
    if (error) toast.error("Não consegui salvar: " + error.message);
    else { toast.success("Parâmetros salvos."); qc.invalidateQueries({ queryKey: ["shelf-varejo"] }); }
  }
  return (
    <div className="max-w-2xl space-y-3 rounded-xl border bg-card p-4">
      {campos.map((c) => (
        <label key={c.k} className="block text-xs font-semibold">{c.r}
          <input className={inputCls} disabled={!gestor} inputMode="decimal" value={f[c.k]} onChange={(e) => setF({ ...f, [c.k]: e.target.value })} />
          <span className="text-[11px] font-normal text-muted-foreground">{c.d}</span>
        </label>
      ))}
      {gestor ? <Button onClick={salvar} disabled={salvando}>{salvando ? <Loader2 className="mr-1 size-4 animate-spin" /> : <Save className="mr-1 size-4" />} Salvar parâmetros</Button>
        : <p className="text-xs text-amber-700">Somente gestores alteram os parâmetros.</p>}
    </div>
  );
}
