// Pré-inventário — auditoria baseada em dados: achados (entradas, trânsito, faturamento pendente, estoque, produção)
// e as listas de evidência, a partir do banco (RPC pre_inventario_auditoria) e das notas de transferência.
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { AlertOctagon, AlertTriangle, CheckCircle2, Database, Info } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { notaChegaNoAlmox } from "@/lib/missao-transito";
import { achadosPreInventario, ehFabrica, ehProcesso, type Achado, type DadosAuditoriaPre } from "@/lib/pre-inventario-auditoria";

const sb = supabase as any;
const num = (v: number | null | undefined, d = 2) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { maximumFractionDigits: d }));
const brl = (v: number | null | undefined) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const ICONE = { critico: [AlertOctagon, "text-destructive", "border-destructive/40 bg-destructive/5"], atencao: [AlertTriangle, "text-amber-600", "border-amber-300 bg-amber-50 dark:bg-amber-950/20"], info: [Info, "text-sky-700", "border-sky-200"], ok: [CheckCircle2, "text-emerald-600", "border-emerald-200"] } as const;

export function AuditoriaDadosPreInventario({ almox }: { almox: string }) {
  const q = useQuery({ queryKey: ["pre-inventario", "auditoria", almox], staleTime: 60_000, queryFn: async () => {
    const [r, lojas, cfg] = await Promise.all([sb.rpc("pre_inventario_auditoria", { p_almox: almox }), sb.from("abast_lojas").select("codigo, almoxarifado"), sb.from("abast_config").select("valor").eq("chave", "cd_almoxarifado").maybeSingle()]);
    if (r.error) throw r.error;
    const d = r.data as DadosAuditoriaPre; const cd = String(cfg.data?.valor || "Alm_SP_Fabrica");
    const transito = (d.transito ?? []).filter((n) => notaChegaNoAlmox(n.almox, almox, lojas.data ?? [], cd));
    return { d, transito };
  } });
  const achados: Achado[] = useMemo(() => (q.data ? achadosPreInventario(q.data.d, almox, q.data.transito) : []), [q.data, almox]);
  const proc = ehProcesso(almox), fab = ehFabrica(almox);
  const d = q.data?.d;
  const nCrit = achados.filter((a) => a.nivel === "critico").length, nAt = achados.filter((a) => a.nivel === "atencao").length;
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base"><span className="flex items-center gap-2"><Database className="size-4" /> Auditoria de dados {proc ? "· Processo (produção)" : fab ? "· Almoxarifado geral (Fábrica)" : ""}</span>
          {q.data && <span className={`text-sm font-normal ${nCrit ? "text-destructive" : nAt ? "text-amber-600" : "text-emerald-600"}`}>{nCrit ? `${nCrit} crítico(s)` : ""}{nCrit && nAt ? " · " : ""}{nAt ? `${nAt} de atenção` : ""}{!nCrit && !nAt ? "Sem achados" : ""}</span>}</CardTitle>
        <p className="text-xs text-muted-foreground">Cruza as bases do sistema e do ERP (GrPCP) para achar o que vai virar divergência falsa no inventário: entradas e notas em trânsito, faturamento pendente de confirmação{proc || fab ? ", OPs abertas, apontamento tardio e consumo fora da ficha" : ""}.</p>
      </CardHeader>
      <CardContent className="space-y-4">
        {q.isLoading ? <p className="text-sm text-muted-foreground">Analisando as bases…</p> : q.error ? <p className="text-sm text-destructive">Não foi possível rodar a auditoria: {(q.error as Error).message}</p> : <>
          <ul className="space-y-2">{achados.map((a, i) => { const [Ic, cor, borda] = ICONE[a.nivel]; return (
            <li key={i} className={`flex gap-3 rounded-md border p-2.5 ${borda}`}><Ic className={`mt-0.5 size-4 shrink-0 ${cor}`} /><div className="min-w-0 text-sm"><div><span className="mr-2 rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase">{a.area}</span><b>{a.titulo}</b></div>{a.detalhe && <div className="mt-0.5 text-xs text-muted-foreground">{a.detalhe}</div>}{a.acao && <div className="mt-0.5 text-xs"><b>Ação:</b> {a.acao}</div>}</div></li>); })}</ul>
          {achados.some((a) => a.area === "Bases" && a.titulo.includes("GrPCP")) && <p className="text-xs"><Link to={"/producao/indicador" as any} className="font-semibold text-primary hover:underline">Importar as bases da GrPCP →</Link></p>}

          {q.data!.transito.length > 0 && <Secao titulo={`Notas em trânsito para ${almox}`}>
            <Tabela cab={["NF", "Origem da nota", "Emissão", "Dias", "Itens", "Qtd.", "Valor"]} linhas={q.data!.transito.map((n) => [n.nr_nf ?? "—", n.almox ?? "—", n.emissao ? new Date(n.emissao + "T12:00:00").toLocaleDateString("pt-BR") : "—", num(n.dias, 0), num(n.itens, 0), num(n.qtd), brl(n.valor)])} />
          </Secao>}
          {d?.faturamento_pendente && d.faturamento_pendente.linhas > 0 && <Secao titulo={`Faturamento pendente de confirmação (${d.faturamento_pendente.linhas})`}>
            <Tabela cab={["Comentário", "Pedido", "Cliente", "Produto", "Descrição", "Qtd."]} linhas={d.faturamento_pendente.itens.map((i) => [i.comentario ?? "", i.id_pedido ?? "", i.cliente ?? "", i.produto ?? "", i.descricao ?? "", num(i.qtd)])} />
          </Secao>}
          {d?.saldo_erp?.comparado && d.saldo_erp.diferentes > 0 && <Secao titulo={`Saldo ERP × estoque do sistema (${d.saldo_erp.diferentes} SKU)`}>
            <Tabela cab={["SKU", "Produto", "ERP", "Sistema", "Dif."]} linhas={d.saldo_erp.itens.map((i) => [i.sku, i.descricao ?? "", num(i.erp), num(i.sistema), num(i.erp - i.sistema)])} />
          </Secao>}
          {(proc || fab) && d?.producao && d.producao.lista_abertas.length > 0 && <Secao titulo={`OPs abertas (${d.producao.abertas}) · ${d.fonte_producao === "erp_producao_op" ? "ERP" : "base histórica do Atlas"}`}>
            <Tabela cab={["OP", "Produto", "Descrição", "Status", "Prevista", "Previsto", "Produzido"]} linhas={d.producao.lista_abertas.map((o) => [o.op, o.produto, o.descricao ?? "", o.status ?? "", o.prevista ? new Date(o.prevista + "T12:00:00").toLocaleDateString("pt-BR") : "—", num(o.prev), num(o.prod)])} />
          </Secao>}
          {(proc || fab) && d?.producao && d.producao.lista_desvios.length > 0 && <Secao titulo="OPs com desvio de produção > 10%">
            <Tabela cab={["OP", "Produto", "Descrição", "Produção", "Previsto", "Produzido", "Desvio"]} linhas={d.producao.lista_desvios.map((o) => [o.op, o.produto, o.descricao ?? "", o.producao ? new Date(o.producao + "T12:00:00").toLocaleDateString("pt-BR") : "—", num(o.prev), num(o.prod), `${num(o.pct, 1)}%`])} />
          </Secao>}
          {(proc || fab) && d?.consumo && d.consumo.top.length > 0 && <Secao titulo="Materiais com maior desvio de consumo (ficha × real, 3 meses)">
            <Tabela cab={["Material", "Descrição", "UM", "Dif. acumulada", "OPs", "Impacto (R$)"]} linhas={d.consumo.top.map((t) => [t.material, t.descricao ?? "", t.um ?? "", num(t.dif, 3), num(t.ops, 0), brl(t.impacto)])} />
          </Secao>}
        </>}
      </CardContent>
    </Card>
  );
}

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return <details className="rounded-md border p-2"><summary className="cursor-pointer text-sm font-semibold">{titulo}</summary><div className="mt-2">{children}</div></details>;
}
function Tabela({ cab, linhas }: { cab: string[]; linhas: (string | number)[][] }) {
  return <div className="max-h-72 overflow-auto"><table className="w-full min-w-[560px] text-xs"><thead className="sticky top-0 bg-muted"><tr>{cab.map((h) => <th key={h} className="px-2 py-1 text-left">{h}</th>)}</tr></thead><tbody>{linhas.map((l, i) => <tr key={i} className="border-t">{l.map((c, j) => <td key={j} className="px-2 py-1">{c}</td>)}</tr>)}</tbody></table></div>;
}
