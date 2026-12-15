import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CardKpi, Hero, dataBR, inputCls, nf, sb } from "@/components/logistica/ui";

export const Route = createFileRoute("/_authenticated/suprimentos/notas-pendentes")({
  component: NotasPendentesPage,
  head: () => ({ meta: [
    { title: "Notas Pendentes — Controle Operacional" },
    { name: "description", content: "Notas pendentes de recebimento e pedidos pendentes de faturamento/integração, enviados automaticamente pelo ERP." },
  ] }),
});

type Receb = { id: number; lanc_interno: string; nr_nf: string; serie: string; rsocial: string | null; dt_emissao: string | null; local_lancamento: string | null; comentario: string | null; status: string | null; primeiro_envio_em: string; ultimo_envio_em: string; resolvida_em: string | null };
type Fat = { id: number; id_pedido: string; produto: string; descricao: string | null; cliente: string | null; comentario: string | null; loja: string | null; motivo: string | null; qtd: number; linhas: number; primeiro_envio_em: string; resolvida_em: string | null };
type Envio = { recebido_em: string; tipo: string; ativas: number; novas: number; resolvidas: number };

const DIA = 86400_000;
const hoje = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
const diasDesde = (iso: string | null) => (iso ? Math.max(0, Math.round((hoje() - new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).setHours(0, 0, 0, 0)) / DIA)) : null);
const diasEntre = (a: string, b: string) => Math.max(0, Math.round((new Date(b).getTime() - new Date(a).getTime()) / DIA));
const faixa = (d: number | null) => (d == null ? "" : d >= 30 ? "bg-red-100 text-red-800" : d >= 15 ? "bg-orange-100 text-orange-800" : d >= 8 ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800");
const faixaFat = (d: number | null) => (d == null ? "" : d >= 3 ? "bg-red-100 text-red-800" : d >= 1 ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800");
const quando = (iso?: string) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");

function NotasPendentesPage() {
  const [aba, setAba] = useState<"receb" | "fat">("receb");
  const desde = new Date(Date.now() - 30 * DIA).toISOString();
  const q = useQuery({
    queryKey: ["notas-pendentes"],
    queryFn: async () => {
      const [r, f, e] = await Promise.all([
        sb.from("notas_pendentes_recebimento").select("*").or(`resolvida_em.is.null,resolvida_em.gte.${desde}`).limit(5000),
        sb.from("faturamento_pendente").select("*").or(`resolvida_em.is.null,resolvida_em.gte.${desde}`).limit(5000),
        sb.from("notas_pendentes_envios").select("recebido_em, tipo, ativas, novas, resolvidas").order("recebido_em", { ascending: false }).limit(20),
      ]);
      for (const x of [r, f, e]) if (x.error) throw x.error;
      return { receb: r.data as Receb[], fat: f.data as Fat[], envios: e.data as Envio[] };
    },
  });
  const ultimo = (t: string) => q.data?.envios.find((x) => x.tipo === t);

  return (
    <div className="space-y-4 p-4">
      <Hero titulo="Notas Pendentes" sub="Notas pendentes de recebimento e pedidos pendentes de faturamento/integração — enviados automaticamente pela rotina do ERP (Recebimento_SP.xlsx).">
        <span className="rounded-md border border-slate-600 px-3 py-1.5 text-[11px] text-slate-200">Último envio: recebimento {quando(ultimo("recebimento")?.recebido_em)} · faturamento {quando(ultimo("faturamento")?.recebido_em)}</span>
      </Hero>
      <div className="flex gap-1 rounded-lg bg-muted p-1 text-sm">
        <button type="button" onClick={() => setAba("receb")} className={`rounded-md px-3 py-1.5 font-semibold ${aba === "receb" ? "bg-background shadow-sm" : "text-muted-foreground"}`}>Pendentes de recebimento</button>
        <button type="button" onClick={() => setAba("fat")} className={`rounded-md px-3 py-1.5 font-semibold ${aba === "fat" ? "bg-background shadow-sm" : "text-muted-foreground"}`}>Faturamento pendente</button>
      </div>
      {q.isLoading ? <p className="p-6 text-center text-sm text-muted-foreground">Carregando…</p>
        : q.error ? <p className="p-6 text-center text-sm text-red-700">{String((q.error as any).message ?? q.error)}</p>
        : aba === "receb" ? <Recebimento linhas={q.data!.receb} /> : <Faturamento linhas={q.data!.fat} />}
    </div>
  );
}

function Recebimento({ linhas }: { linhas: Receb[] }) {
  const [local, setLocal] = useState(""); const [busca, setBusca] = useState("");
  const ativas = linhas.filter((l) => !l.resolvida_em).map((l) => ({ ...l, dias: diasDesde(l.dt_emissao) }));
  const resolvidas = linhas.filter((l) => l.resolvida_em);
  const locais = useMemo(() => { const m = new Map<string, number>(); for (const l of ativas) m.set(l.local_lancamento ?? "(sem local)", (m.get(l.local_lancamento ?? "(sem local)") ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); }, [linhas]);
  const b = busca.trim().toLowerCase();
  const vis = ativas.filter((l) => (!local || (l.local_lancamento ?? "(sem local)") === local) && (!b || `${l.nr_nf} ${l.lanc_interno} ${l.rsocial ?? ""}`.toLowerCase().includes(b))).sort((a, b2) => (b2.dias ?? 0) - (a.dias ?? 0));
  const tempoMedio = resolvidas.length ? resolvidas.reduce((t, l) => t + diasEntre(l.dt_emissao ? `${l.dt_emissao}T00:00:00` : l.primeiro_envio_em, l.resolvida_em!), 0) / resolvidas.length : null;
  return <>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      <CardKpi t="Notas pendentes" v={nf(ativas.length)} sub="aguardando recebimento" borda="border-l-slate-900" />
      <CardKpi t="8 a 14 dias" v={nf(ativas.filter((l) => (l.dias ?? 0) >= 8 && (l.dias ?? 0) < 15).length)} sub="desde a emissão" borda="border-l-amber-500" />
      <CardKpi t="15 a 29 dias" v={nf(ativas.filter((l) => (l.dias ?? 0) >= 15 && (l.dias ?? 0) < 30).length)} borda="border-l-orange-500" />
      <CardKpi t="30 dias ou mais" v={nf(ativas.filter((l) => (l.dias ?? 0) >= 30).length)} borda="border-l-red-600" tom="text-red-700" />
      <CardKpi t="Resolvidas (30 dias)" v={nf(resolvidas.length)} sub={tempoMedio == null ? "—" : `${nf(tempoMedio, 1)} dias em média da emissão à saída da lista`} borda="border-l-emerald-600" />
    </div>
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => setLocal("")} className={`rounded-full border px-3 py-1 text-xs font-semibold ${!local ? "bg-slate-900 text-white" : ""}`}>Todos os locais ({ativas.length})</button>
      {locais.map(([l, n]) => <button key={l} type="button" onClick={() => setLocal(l === local ? "" : l)} className={`rounded-full border px-3 py-1 text-xs font-semibold ${local === l ? "bg-slate-900 text-white" : ""}`}>{l} ({n})</button>)}
    </div>
    <div className="rounded-xl border bg-card p-3 shadow-sm">
      <input className={`${inputCls} mt-0 max-w-md`} placeholder="Buscar NF, lançamento ou fornecedor" value={busca} onChange={(e) => setBusca(e.target.value)} />
      <div className="mt-3 overflow-x-auto"><table className="w-full text-sm">
        <thead><tr className="border-b text-left text-[11px] uppercase text-muted-foreground"><th className="px-2 py-2">NF / série</th><th className="px-2">Lanç. interno</th><th className="px-2">Fornecedor</th><th className="px-2">Emissão</th><th className="px-2">Lançar em</th><th className="px-2 text-right">Dias em aberto</th><th className="px-2">Na lista desde</th></tr></thead>
        <tbody>{vis.map((l) => <tr key={l.id} className="border-b last:border-0">
          <td className="px-2 py-1.5 font-mono text-xs">{l.nr_nf}{l.serie ? ` / ${l.serie}` : ""}</td>
          <td className="px-2 font-mono text-xs">{l.lanc_interno}</td>
          <td className="px-2">{l.rsocial ?? "—"}</td>
          <td className="px-2 tabular-nums">{dataBR(l.dt_emissao)}</td>
          <td className="px-2">{l.local_lancamento ?? "—"}</td>
          <td className="px-2 text-right"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${faixa(l.dias)}`}>{l.dias ?? "—"}</span></td>
          <td className="px-2 text-xs text-muted-foreground">{dataBR(l.primeiro_envio_em)}</td>
        </tr>)}
        {vis.length === 0 && <tr><td colSpan={7} className="px-2 py-6 text-center text-muted-foreground">Nenhuma nota pendente{local || b ? " com esse filtro" : ""}.</td></tr>}</tbody>
      </table></div>
    </div>
  </>;
}

function Faturamento({ linhas }: { linhas: Fat[] }) {
  const [motivo, setMotivo] = useState(""); const [busca, setBusca] = useState("");
  const ativas = linhas.filter((l) => !l.resolvida_em);
  const resolvidas = linhas.filter((l) => l.resolvida_em);
  const rot = (l: Fat) => `${l.loja ? `(${l.loja}) ` : ""}${l.motivo ?? "Sem motivo"}`;
  const grupos = useMemo(() => {
    const m = new Map<string, { pedidos: Set<string>; qtd: number }>();
    for (const l of ativas) { const g = m.get(rot(l)) ?? { pedidos: new Set(), qtd: 0 }; g.pedidos.add(l.id_pedido); g.qtd += Number(l.qtd); m.set(rot(l), g); }
    return [...m].sort((a, b) => b[1].pedidos.size - a[1].pedidos.size);
  }, [linhas]);
  const b = busca.trim().toLowerCase();
  const vis = ativas.filter((l) => (!motivo || rot(l) === motivo) && (!b || `${l.id_pedido} ${l.produto} ${l.descricao ?? ""} ${l.cliente ?? ""}`.toLowerCase().includes(b)))
    .sort((a, b2) => a.primeiro_envio_em.localeCompare(b2.primeiro_envio_em) || a.id_pedido.localeCompare(b2.id_pedido));
  const pedidos = new Set(ativas.map((l) => l.id_pedido)).size;
  return <>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      <CardKpi t="Pedidos pendentes" v={nf(pedidos)} sub="sem faturamento/integração" borda="border-l-slate-900" />
      <CardKpi t="Itens (pedido × SKU)" v={nf(ativas.length)} borda="border-l-sky-600" />
      <CardKpi t="Quantidade" v={nf(ativas.reduce((t, l) => t + Number(l.qtd), 0), 2)} sub="unidades pendentes" borda="border-l-sky-600" />
      <CardKpi t="Pendentes há 3+ dias" v={nf(ativas.filter((l) => (diasDesde(l.primeiro_envio_em) ?? 0) >= 3).length)} sub="desde que entraram na lista" borda="border-l-red-600" tom="text-red-700" />
      <CardKpi t="Resolvidos (30 dias)" v={nf(resolvidas.length)} sub="itens que saíram da lista" borda="border-l-emerald-600" />
    </div>
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => setMotivo("")} className={`rounded-full border px-3 py-1 text-xs font-semibold ${!motivo ? "bg-slate-900 text-white" : ""}`}>Todos os motivos ({pedidos} pedidos)</button>
      {grupos.map(([g, v]) => <button key={g} type="button" onClick={() => setMotivo(g === motivo ? "" : g)} className={`rounded-full border px-3 py-1 text-xs font-semibold ${motivo === g ? "bg-slate-900 text-white" : ""}`}>{g} ({v.pedidos.size} pedidos · {nf(v.qtd, 2)} un.)</button>)}
    </div>
    <div className="rounded-xl border bg-card p-3 shadow-sm">
      <input className={`${inputCls} mt-0 max-w-md`} placeholder="Buscar pedido, SKU, produto ou cliente" value={busca} onChange={(e) => setBusca(e.target.value)} />
      <div className="mt-3 overflow-x-auto"><table className="w-full text-sm">
        <thead><tr className="border-b text-left text-[11px] uppercase text-muted-foreground"><th className="px-2 py-2">Pedido</th><th className="px-2">Loja</th><th className="px-2">Motivo</th><th className="px-2">Cliente</th><th className="px-2">SKU</th><th className="px-2">Produto</th><th className="px-2 text-right">Qtd</th><th className="px-2 text-right">Dias na lista</th></tr></thead>
        <tbody>{vis.map((l) => { const d = diasDesde(l.primeiro_envio_em); return <tr key={l.id} className="border-b last:border-0">
          <td className="px-2 py-1.5 font-mono text-xs">{l.id_pedido}</td>
          <td className="px-2">{l.loja ?? "—"}</td>
          <td className="px-2">{l.motivo ?? "—"}</td>
          <td className="px-2">{l.cliente ?? "—"}</td>
          <td className="px-2 font-mono text-xs">{l.produto}</td>
          <td className="px-2">{l.descricao ?? "—"}</td>
          <td className="px-2 text-right tabular-nums">{nf(Number(l.qtd), 2)}</td>
          <td className="px-2 text-right"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${faixaFat(d)}`}>{d ?? "—"}</span></td>
        </tr>; })}
        {vis.length === 0 && <tr><td colSpan={8} className="px-2 py-6 text-center text-muted-foreground">Nenhum pedido pendente{motivo || b ? " com esse filtro" : ""}.</td></tr>}</tbody>
      </table></div>
    </div>
  </>;
}
