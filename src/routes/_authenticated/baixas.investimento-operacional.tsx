import { createFileRoute, redirect } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { exportarInvestimentoHtml } from "@/lib/export-investimento-html";
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatBRL } from "@/lib/inventory";
import { fetchAll } from "@/lib/fetch-all";
import { filtrarDetalhesBaixas } from "@/lib/investimento-detalhes";
import { Gift, Utensils, Sparkles, Package, TrendingUp, TrendingDown, List, Download, Search } from "lucide-react";
import {
  ResponsiveContainer, ComposedChart, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, LabelList, Cell,
  Line, PieChart, Pie, FunnelChart, Funnel,
} from "recharts";

export const Route = createFileRoute("/_authenticated/baixas/investimento-operacional")({
  // A tela agora é uma aba do Pacote de Baixas (Relatórios); links antigos continuam funcionando.
  beforeLoad: () => { throw redirect({ to: "/relatorios/pacote-baixas", search: { visao: "investimento" }, replace: true }); },
  component: () => <InvestimentoOperacionalDashboard />,
  head: () => ({ meta: [
    { title: "Investimento Operacional — Controle Operacional" },
    { name: "description", content: "Acompanhamento de baixas por Cortesia, Degustação, Sensorial/Inovações e Uso e Consumo, tratadas como investimento operacional, não perda." },
    { property: "og:title", content: "Investimento Operacional — Controle Operacional" },
    { property: "og:description", content: "Cortesia, Degustação, Sensorial/Inovações e Uso e Consumo por área, operação, almoxarifado e período." },
  ] }),
});

const MOTIVOS_ALVO = ["Cortesia", "Degustação", "Sensorial/Inovações", "Uso e Consumo"];
const PALETTE: Record<string, string> = {
  "Cortesia": "#4FC3F7",
  "Degustação": "#81C784",
  "Sensorial/Inovações": "#BA68C8",
  "Uso e Consumo": "#FFB74D",
};
const SERIES = ["#4FC3F7", "#81C784", "#BA68C8", "#FFB74D", "#F06292", "#4DD0E1", "#AED581", "#FFD54F"];
const ICONS: Record<string, any> = { "Cortesia": Gift, "Degustação": Utensils, "Sensorial/Inovações": Sparkles, "Uso e Consumo": Package };

function todayISO() { return new Date().toISOString().slice(0, 10); }
function isoDaysAgo(n: number) { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); }
function fmtMonth(k: string) {
  const [y, m] = k.split("-");
  const nomes = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  return `${nomes[Number(m) - 1] ?? k}/${y.slice(2)}`;
}
const fmtCompact = (v: number) => `R$ ${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k`;

function BiPanel({ title, children, className = "" }: { title: string; children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-xl border border-border/40 bg-[hsl(220_18%_12%)] text-slate-100 shadow-lg ${className.includes("overflow-visible") ? "overflow-visible" : "overflow-hidden"} ${className}`}>
      <div className="px-4 pt-3 pb-2 text-center">
        <div className="text-sm font-semibold tracking-wide">{title}</div>
      </div>
      <div className="p-3">{children}</div>
    </div>
  );
}

type TopRow = { codigo: string; descricao: string; qtd: number; valor: number };

function TopTable({ title, rows, total, onVerTudo }: { title: string; rows: TopRow[]; total: number; onVerTudo: () => void }) {
  return (
    <Card>
      <CardHeader className="pb-2 flex flex-row items-center justify-between gap-2">
        <CardTitle className="text-base">{title}</CardTitle>
        <Button size="sm" variant="outline" onClick={onVerTudo} className="gap-1">
          <List className="size-3.5" /> Lista completa
        </Button>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>SKU</TableHead>
              <TableHead>Produto</TableHead>
              <TableHead className="text-right">Qtd</TableHead>
              <TableHead className="text-right">Valor</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.slice(0, 10).map((r) => (
              <TableRow key={r.codigo}>
                <TableCell className="font-mono text-xs">{r.codigo}</TableCell>
                <TableCell className="max-w-[180px] truncate text-xs" title={r.descricao}>{r.descricao}</TableCell>
                <TableCell className="text-right tabular-nums">{r.qtd.toLocaleString("pt-BR")}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">{formatBRL(r.valor)}</TableCell>
              </TableRow>
            ))}
            {!rows.length && (
              <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground py-6">Nenhum item no período.</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
        {rows.length > 10 && (
          <div className="pt-2 text-xs text-muted-foreground">Exibindo 10 de {rows.length} itens · Total {formatBRL(total)}</div>
        )}
      </CardContent>
    </Card>
  );
}

type ListaCtx = { titulo: string; linhas: any[] } | null;

function ListaCompletaDialog({ ctx, onOpenChange }: { ctx: ListaCtx; onOpenChange: (o: boolean) => void }) {
  const [busca, setBusca] = useState("");
  const [motivo, setMotivo] = useState("TODOS");
  const [almoxarifado, setAlmoxarifado] = useState("TODOS");
  const base = ctx?.linhas ?? [];
  const motivos = useMemo(() => [...new Set(base.map((l) => l.motivoNome).filter(Boolean))].sort() as string[], [base]);
  const almoxarifados = useMemo(() => [...new Set(base.map((l) => l.id_local || "Não informado"))].sort() as string[], [base]);
  const linhas = useMemo(() => filtrarDetalhesBaixas(base, { motivo, almoxarifado, busca })
    .slice()
    .sort((a, b) => Number(b.valor_total || 0) - Number(a.valor_total || 0)), [base, motivo, almoxarifado, busca]);
  const total = linhas.reduce((s, l) => s + Number(l.valor_total || 0), 0);
  const data = (valor: unknown) => valor ? String(valor).slice(0, 10).split("-").reverse().join("/") : "—";
  const texto = (valor: unknown) => valor === null || valor === undefined || valor === "" ? "—" : String(valor);
  const celula = "max-w-[220px] px-2 py-1.5 align-top";
  const cabecalho = "whitespace-nowrap px-2 py-2 text-left font-medium";

  return (
    <Dialog open={!!ctx} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[92vh] w-[98vw] max-w-[98vw] flex-col overflow-hidden p-4 sm:p-6">
        <DialogHeader className="shrink-0">
          <DialogTitle>{ctx?.titulo}</DialogTitle>
        </DialogHeader>
        <div className="grid shrink-0 gap-2 md:grid-cols-[minmax(180px,0.8fr)_minmax(180px,0.8fr)_minmax(240px,1.4fr)]">
          <div>
            <Label className="text-xs">Motivo (status operacional)</Label>
            <Select value={motivo} onValueChange={setMotivo}>
              <SelectTrigger aria-label="Filtrar por motivo"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="TODOS">Todos os motivos</SelectItem>
                {motivos.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Almoxarifado</Label>
            <Select value={almoxarifado} onValueChange={setAlmoxarifado}>
              <SelectTrigger aria-label="Filtrar por almoxarifado"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="TODOS">Todos os almoxarifados</SelectItem>
                {almoxarifados.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Buscar produto</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground" />
              <Input className="pl-9" placeholder="Digite o SKU ou o nome do produto" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 py-2 text-xs">
          <Badge variant="secondary">{linhas.length} de {base.length} lançamento(s)</Badge>
          <Badge variant="secondary">Total filtrado {formatBRL(total)}</Badge>
          {(motivo !== "TODOS" || almoxarifado !== "TODOS" || busca) && (
            <Button type="button" variant="ghost" size="sm" className="ml-auto h-7" onClick={() => { setMotivo("TODOS"); setAlmoxarifado("TODOS"); setBusca(""); }}>
              Limpar filtros
            </Button>
          )}
        </div>
        <div className="mt-1 flex-1 overflow-auto rounded-md border">
          <table className="w-full min-w-max border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-muted text-muted-foreground shadow-sm">
              <tr>
                <th className={cabecalho}>Solicitação</th>
                <th className={cabecalho}>Ocorrência</th>
                <th className={cabecalho}>SKU</th>
                <th className={cabecalho}>Produto</th>
                <th className={cabecalho}>NF baixada</th>
                <th className={cabecalho}>Data NF</th>
                <th className={cabecalho}>Chave NF</th>
                <th className={cabecalho}>Motivo</th>
                <th className={cabecalho}>Status</th>
                <th className={cabecalho}>Almox.</th>
                <th className={cabecalho}>Contexto</th>
                <th className={cabecalho}>Lote</th>
                <th className={cabecalho}>Qtd</th>
                <th className={cabecalho}>UM</th>
                <th className={cabecalho}>Custo unit.</th>
                <th className={cabecalho}>Valor</th>
                <th className={cabecalho}>Centro de custo</th>
                <th className={cabecalho}>Responsável</th>
                <th className={cabecalho}>Origem</th>
                <th className={cabecalho}>Categoria</th>
                <th className={cabecalho}>Subcategoria</th>
                <th className={cabecalho}>Aprovação</th>
                <th className={cabecalho}>Execução</th>
                <th className={cabecalho}>Observação</th>
                <th className={cabecalho}>Obs. NF</th>
                <th className={cabecalho}>Comentário aprovação</th>
                <th className={cabecalho}>Anexos</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.id} className="border-t hover:bg-muted/40">
                  <td className={`${celula} whitespace-nowrap`}>{data(l.data_solicitacao)}</td>
                  <td className={`${celula} whitespace-nowrap`}>{data(l.data_ocorrencia)}</td>
                  <td className={`${celula} font-mono`}>{texto(l.codigo_produto)}</td>
                  <td className={`${celula} min-w-[220px]`} title={l.descricao}>{texto(l.descricao)}</td>
                  <td className={`${celula} whitespace-nowrap font-semibold`}>{texto(l.nfe_baixa_numero)}{l.nfe_baixa_serie ? ` · série ${l.nfe_baixa_serie}` : ""}</td>
                  <td className={`${celula} whitespace-nowrap`}>{data(l.nfe_baixa_data)}</td>
                  <td className={celula} title={l.nfe_baixa_chave}><span className="block max-w-[180px] truncate">{texto(l.nfe_baixa_chave)}</span></td>
                  <td className={`${celula} whitespace-nowrap`}>{texto(l.motivoNome)}</td>
                  <td className={`${celula} whitespace-nowrap`}><Badge variant="outline">{texto(l.status_fluxo)}</Badge></td>
                  <td className={`${celula} whitespace-nowrap`}>{texto(l.id_local)}</td>
                  <td className={celula}>{texto(l.contexto_baixa)}</td>
                  <td className={`${celula} whitespace-nowrap`}>{texto(l.lote)}</td>
                  <td className={`${celula} whitespace-nowrap text-right tabular-nums`}>{Number(l.quantidade || 0).toLocaleString("pt-BR")}</td>
                  <td className={celula}>{texto(l.unidade)}</td>
                  <td className={`${celula} whitespace-nowrap text-right tabular-nums`}>{l.custo_unitario === null || l.custo_unitario === undefined ? "—" : formatBRL(l.custo_unitario)}</td>
                  <td className={`${celula} whitespace-nowrap text-right font-semibold tabular-nums`}>{formatBRL(l.valor_total)}</td>
                  <td className={celula}>{texto(l.centro_custo)}</td>
                  <td className={celula}>{texto(l.responsavel_nome)}</td>
                  <td className={celula}>{texto(l.origem || l.origem_lancamento)}</td>
                  <td className={celula}>{texto(l.categoria)}</td>
                  <td className={celula}>{texto(l.subcategoria)}</td>
                  <td className={`${celula} whitespace-nowrap`}>{data(l.data_aprovacao)}</td>
                  <td className={`${celula} whitespace-nowrap`}>{data(l.data_execucao)}</td>
                  <td className={celula} title={l.observacao}>{texto(l.observacao)}</td>
                  <td className={celula} title={l.nfe_baixa_observacao}>{texto(l.nfe_baixa_observacao)}</td>
                  <td className={celula} title={l.comentario_aprovacao}>{texto(l.comentario_aprovacao)}</td>
                  <td className={`${celula} whitespace-nowrap`}>
                    {l.foto_url && <a className="mr-2 text-primary underline" href={l.foto_url} target="_blank" rel="noreferrer">Foto</a>}
                    {l.documento_baixa_url && <a className="text-primary underline" href={l.documento_baixa_url} target="_blank" rel="noreferrer">Documento</a>}
                    {!l.foto_url && !l.documento_baixa_url && "—"}
                  </td>
                </tr>
              ))}
              {!linhas.length && (
                <tr><td colSpan={27} className="py-10 text-center text-muted-foreground">Nenhum lançamento encontrado com esses filtros.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function InvestimentoOperacionalDashboard({ embutido = false }: { embutido?: boolean }) {
  const [from, setFrom] = useState<string>(isoDaysAgo(90));
  const [to, setTo] = useState<string>(todayISO());
  const [lista, setLista] = useState<ListaCtx>(null);
  const [motivosAtivos, setMotivosAtivos] = useState<Set<string>>(new Set(MOTIVOS_ALVO));

  const motivosQ = useQuery({
    queryKey: ["motivos-invest-op"],
    queryFn: async () => (await supabase.from("motivo_baixa").select("id, descricao")).data ?? [],
  });

  const baixasQ = useQuery({
    queryKey: ["baixas-invest-op", from, to, motivosQ.data?.length],
    enabled: !!motivosQ.data,
    queryFn: async () => {
      const ids = (motivosQ.data ?? []).filter((m) => MOTIVOS_ALVO.includes(m.descricao)).map((m) => m.id);
      if (!ids.length) return [];
      const fromTs = new Date(from + "T00:00:00").toISOString();
      const toTs = new Date(to + "T23:59:59").toISOString();
      return fetchAll<any>((f, t) =>
        (supabase as any)
          .from("baixa_operacional")
          .select("*")
          .in("motivo_baixa_id", ids)
          .neq("status_fluxo", "REPROVADA")
          .gte("data_solicitacao", fromTs)
          .lte("data_solicitacao", toTs)
          .range(f, t),
      );
    },
  });

  const view = useMemo(() => {
    const motivos = motivosQ.data ?? [];
    const motivoNome = new Map(motivos.map((m) => [m.id, m.descricao]));
    const linhasPeriodo = (baixasQ.data ?? [])
      .map((b) => ({ ...b, motivoNome: motivoNome.get(b.motivo_baixa_id) ?? "—" }))
      .filter((b) => MOTIVOS_ALVO.includes(b.motivoNome));
    const baixas = linhasPeriodo.filter((b) => motivosAtivos.has(b.motivoNome));

    const totalGeral = baixas.reduce((s, b) => s + Number(b.valor_total || 0), 0);

    const porMotivo = new Map<string, { valor: number; qtd: number }>();
    for (const nome of MOTIVOS_ALVO) porMotivo.set(nome, { valor: 0, qtd: 0 });
    baixas.forEach((b) => {
      const cur = porMotivo.get(b.motivoNome) ?? { valor: 0, qtd: 0 };
      cur.valor += Number(b.valor_total || 0);
      cur.qtd += 1;
      porMotivo.set(b.motivoNome, cur);
    });
    const kpisMotivo = MOTIVOS_ALVO.map((nome) => ({ nome, ...porMotivo.get(nome)! }));
    const barrasMotivo = kpisMotivo.map((k) => ({ nome: k.nome, valor: k.valor })).sort((a, b) => a.valor - b.valor);

    // Tendência mensal (empilhado por motivo) + total e MoM
    const mesesOrdenados = [...new Set(baixas.map((b) => String(b.data_solicitacao).slice(0, 7)))].sort();
    const tendencia = mesesOrdenados.map((mk) => {
      const row: Record<string, any> = { mes: fmtMonth(mk), total: 0 };
      MOTIVOS_ALVO.forEach((nome) => (row[nome] = 0));
      return row;
    });
    baixas.forEach((b) => {
      const idx = mesesOrdenados.indexOf(String(b.data_solicitacao).slice(0, 7));
      if (idx < 0 || !MOTIVOS_ALVO.includes(b.motivoNome)) return;
      const v = Number(b.valor_total || 0);
      tendencia[idx][b.motivoNome] += v;
      tendencia[idx].total += v;
    });
    tendencia.forEach((row, i) => {
      const ant = i > 0 ? Number(tendencia[i - 1].total) : 0;
      row.mom = i === 0 ? null : ant === 0 ? (row.total > 0 ? 100 : 0) : ((row.total - ant) / ant) * 100;
    });
    const ultimo = tendencia[tendencia.length - 1];
    const penultimo = tendencia[tendencia.length - 2];
    const momAtual = ultimo?.mom ?? null;

    // Contextos
    function contextos(motivoAlvo: string) {
      const m = new Map<string, { valor: number; qtd: number }>();
      baixas.forEach((b) => {
        if (b.motivoNome !== motivoAlvo) return;
        const chave = b.contexto_baixa || "Não informado";
        const cur = m.get(chave) ?? { valor: 0, qtd: 0 };
        cur.valor += Number(b.valor_total || 0);
        cur.qtd += 1;
        m.set(chave, cur);
      });
      return [...m.entries()].map(([chave, v]) => ({ chave, ...v })).sort((a, b) => b.valor - a.valor);
    }
    const rankingAreaCortesia = contextos("Cortesia");
    const rankingOperacaoDegustacao = contextos("Degustação");

    // Tops por SKU
    function topSku(nomes: string[]) {
      const linhas = baixas.filter((b) => nomes.includes(b.motivoNome));
      const m = new Map<string, TopRow>();
      linhas.forEach((b) => {
        const cur = m.get(b.codigo_produto) ?? { codigo: b.codigo_produto, descricao: b.descricao, qtd: 0, valor: 0 };
        cur.qtd += Number(b.quantidade || 0);
        cur.valor += Number(b.valor_total || 0);
        m.set(b.codigo_produto, cur);
      });
      const rows = [...m.values()].sort((a, b) => b.valor - a.valor);
      return { rows, total: rows.reduce((s, r) => s + r.valor, 0), linhas };
    }
    const topDegustacao = topSku(["Degustação"]);
    const topCortesia = topSku(["Cortesia"]);
    const topOutros = topSku(["Sensorial/Inovações", "Uso e Consumo"]);

    const tabela = [...baixas]
      .sort((a, b) => String(b.data_solicitacao).localeCompare(String(a.data_solicitacao)))
      .slice(0, 300);

    return {
      totalGeral, kpisMotivo, barrasMotivo, tendencia, momAtual, ultimo, penultimo,
      rankingAreaCortesia, rankingOperacaoDegustacao, topDegustacao, topCortesia, topOutros, tabela,
      todasLinhas: baixas,
      linhasPeriodo,
    };
  }, [baixasQ.data, motivosQ.data, motivosAtivos]);

  const loading = motivosQ.isLoading || baixasQ.isLoading;
  const evolucao = view.momAtual != null && view.momAtual > 0;
  const abrirDetalhesMes = (estado: any) => {
    const mes = estado?.activeLabel;
    if (typeof mes !== "string") return;
    const linhas = view.todasLinhas.filter((b) => fmtMonth(String(b.data_solicitacao).slice(0, 7)) === mes);
    setLista({ titulo: `Baixas de ${mes} — detalhes completos`, linhas });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          {!embutido && <h1 className="text-2xl font-bold">Investimento Operacional</h1>}
          <p className="text-sm text-muted-foreground">
            Cortesia, Degustação, Sensorial/Inovações e Uso e Consumo — tratados como investimento operacional, não perda.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="gap-2"
          onClick={() =>
            exportarInvestimentoHtml({
              titulo: "Investimento Operacional",
              de: from,
              ate: to,
              motivos: MOTIVOS_ALVO,
              motivosAtivos: [...motivosAtivos],
              paleta: PALETTE,
              linhas: view.linhasPeriodo.map((b: any) => ({
                data: String(b.data_solicitacao).slice(0, 10),
                sku: b.codigo_produto,
                descricao: b.descricao,
                motivo: b.motivoNome,
                contexto: b.contexto_baixa || "",
                almox: b.id_local || "",
                responsavel: b.responsavel_nome || "",
                qtd: Number(b.quantidade) || 0,
                valor: Number(b.valor_total) || 0,
              })),
            })
          }
        >
          <Download className="size-3.5" /> Baixar HTML interativo
        </Button>
      </div>

      <Card>
        <CardContent className="pt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <Label className="text-xs">De</Label>
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Até</Label>
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
          </div>
          <div>
            <Label className="text-xs">Motivo</Label>
            <div className="flex flex-wrap gap-2 pt-1">
              {MOTIVOS_ALVO.map((nome) => {
                const ativo = motivosAtivos.has(nome);
                return (
                  <Badge
                    key={nome}
                    variant="secondary"
                    className="cursor-pointer select-none"
                    style={ativo ? { background: `${PALETTE[nome]}22`, color: PALETTE[nome], borderColor: PALETTE[nome] } : { opacity: 0.4 }}
                    onClick={() => {
                      setMotivosAtivos((prev) => {
                        const next = new Set(prev);
                        if (next.has(nome)) { if (next.size > 1) next.delete(nome); } else { next.add(nome); }
                        return next;
                      });
                    }}
                  >
                    {nome}
                  </Badge>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card>
          <CardContent className="pt-4">
            <div className="text-xs text-muted-foreground">Total investido no período</div>
            <div className="text-2xl font-bold">{formatBRL(view.totalGeral)}</div>
          </CardContent>
        </Card>
        {view.kpisMotivo.map((k) => {
          const Icon = ICONS[k.nome];
          return (
            <Card key={k.nome}>
              <CardContent className="pt-4">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  {Icon && <Icon className="size-3.5" style={{ color: PALETTE[k.nome] }} />}
                  {k.nome}
                </div>
                <div className="text-xl font-bold">{formatBRL(k.valor)}</div>
                <div className="text-xs text-muted-foreground">{k.qtd} baixa(s)</div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Gráfico principal — Tendência mensal com análise MoM */}
      <BiPanel title="Tendência mensal por motivo — análise MoM" className="ring-1 ring-primary/30">
        <div className="flex flex-wrap items-center justify-center gap-3 pb-2 text-xs">
          {view.momAtual != null && (
            <Badge
              variant="secondary"
              className="gap-1"
              style={{ background: evolucao ? "#F0629222" : "#81C78422", color: evolucao ? "#F06292" : "#81C784" }}
            >
              {evolucao ? <TrendingUp className="size-3.5" /> : <TrendingDown className="size-3.5" />}
              {evolucao ? "Involução" : "Evolução"} · {view.momAtual > 0 ? "+" : ""}{view.momAtual.toFixed(1)}% vs mês anterior
            </Badge>
          )}
          {view.ultimo && <span className="text-slate-300">{view.ultimo.mes}: {formatBRL(view.ultimo.total)}</span>}
          {view.penultimo && <span className="text-slate-400">{view.penultimo.mes}: {formatBRL(view.penultimo.total)}</span>}
        </div>
        <div className="pb-1 text-center text-[11px] text-slate-400">Dê um duplo clique na coluna do mês para abrir todas as baixas e notas fiscais.</div>
        <ResponsiveContainer width="100%" height={380}>
          <ComposedChart data={view.tendencia} margin={{ top: 28, right: 20, left: 10, bottom: 5 }} onDoubleClick={abrirDetalhesMes} className="cursor-pointer">
            <CartesianGrid strokeDasharray="3 3" stroke="#2a3548" />
            <XAxis dataKey="mes" tick={{ fill: "#cbd5e1", fontSize: 11 }} />
            <YAxis yAxisId="v" tick={{ fill: "#cbd5e1", fontSize: 11 }} tickFormatter={fmtCompact} width={70} />
            <YAxis yAxisId="mom" orientation="right" tick={{ fill: "#FFB74D", fontSize: 11 }} tickFormatter={(v) => `${Number(v).toFixed(0)}%`} width={55} />
            <Tooltip
              contentStyle={{ background: "#111c24", border: "1px solid #2a3548" }}
              formatter={(v: number, name: string) => (name === "MoM %" ? `${Number(v).toFixed(1)}%` : formatBRL(Number(v)))}
            />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            {MOTIVOS_ALVO.map((nome, i) => (
              <Bar key={nome} yAxisId="v" dataKey={nome} stackId="a" fill={PALETTE[nome]}>
                {i === MOTIVOS_ALVO.length - 1 && (
                  <LabelList dataKey="total" position="top" formatter={(v: number) => formatBRL(v)} style={{ fill: "#e2e8f0", fontSize: 11, fontWeight: 600 }} />
                )}
              </Bar>
            ))}
            <Line yAxisId="mom" type="monotone" dataKey="mom" name="MoM %" stroke="#FFB74D" strokeWidth={2} dot={{ r: 3 }} connectNulls />
          </ComposedChart>
        </ResponsiveContainer>
        <div className="flex flex-wrap justify-center gap-2 pt-2 text-[11px]">
          {view.tendencia.map((m) => (
            <span key={m.mes} className="rounded-md border border-border/40 px-2 py-0.5 text-slate-300">
              {m.mes}{" "}
              {m.mom == null ? (
                <span className="text-slate-500">—</span>
              ) : (
                <span style={{ color: m.mom > 0 ? "#F06292" : "#81C784" }}>
                  {m.mom > 0 ? "▲" : "▼"} {Math.abs(m.mom).toFixed(1)}%
                </span>
              )}
            </span>
          ))}
        </div>
      </BiPanel>

      {/* Três gráficos de apoio */}
      <div className="grid gap-3 lg:grid-cols-3">
        <BiPanel title="Valor por motivo">
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={view.barrasMotivo} layout="vertical" margin={{ top: 10, right: 80, left: 10, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#2a3548" horizontal={false} />
              <XAxis type="number" tick={{ fill: "#cbd5e1", fontSize: 11 }} tickFormatter={fmtCompact} />
              <YAxis type="category" dataKey="nome" tick={{ fill: "#cbd5e1", fontSize: 11 }} width={120} />
              <Tooltip formatter={(v: number) => formatBRL(v)} contentStyle={{ background: "#111c24", border: "1px solid #2a3548" }} />
              <Bar dataKey="valor" radius={[0, 6, 6, 0]} barSize={26}>
                {view.barrasMotivo.map((entry, i) => <Cell key={i} fill={PALETTE[entry.nome] ?? "#4FC3F7"} />)}
                <LabelList dataKey="valor" position="right" formatter={(v: number) => formatBRL(v)} style={{ fill: "#e2e8f0", fontSize: 11 }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </BiPanel>

        <BiPanel title="Cortesia — Área que solicitou">
          <ResponsiveContainer width="100%" height={230}>
            <PieChart>
              <Pie
                data={view.rankingAreaCortesia}
                dataKey="valor"
                nameKey="chave"
                innerRadius={44}
                outerRadius={72}
                paddingAngle={2}
                isAnimationActive={false}
                label={(props: any) => {
                  const { cx, cy, midAngle, outerRadius: or, value } = props;
                  const RAD = Math.PI / 180;
                  const r = (or ?? 72) + 14;
                  const x = cx + r * Math.cos(-midAngle * RAD);
                  const y = cy + r * Math.sin(-midAngle * RAD);
                  return (
                    <text x={x} y={y} textAnchor={x > cx ? "start" : "end"} dominantBaseline="central" fontSize={10.5} fontWeight={600} fill="#e2e8f0">
                      {formatBRL(Number(value) || 0)}
                    </text>
                  );
                }}
                labelLine={{ stroke: "#64748b" }}
              >
                {view.rankingAreaCortesia.map((_, i) => <Cell key={i} fill={SERIES[i % SERIES.length]} />)}
              </Pie>
              <Tooltip formatter={(v: number) => formatBRL(v)} contentStyle={{ background: "#111c24", border: "1px solid #2a3548" }} />
            </PieChart>
          </ResponsiveContainer>
          <div className="flex flex-wrap justify-center gap-x-3 gap-y-1 border-t border-border/40 pt-3 text-[11px] text-slate-300">
            {view.rankingAreaCortesia.map((item, i) => (
              <span key={item.chave} className="inline-flex items-center gap-1.5">
                <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: SERIES[i % SERIES.length] }} />
                {item.chave}
              </span>
            ))}
          </div>
          {!view.rankingAreaCortesia.length && <div className="text-center text-xs text-slate-400">Nenhuma área no período.</div>}
        </BiPanel>

        <BiPanel title="Degustação — Operação">
          <ResponsiveContainer width="100%" height={230}>
            <FunnelChart margin={{ left: 20, right: 20, top: 10, bottom: 10 }}>
              <Tooltip formatter={(v: number) => formatBRL(v)} contentStyle={{ background: "#111c24", border: "1px solid #2a3548" }} />
              <Funnel dataKey="valor" data={view.rankingOperacaoDegustacao} isAnimationActive={false} lastShapeType="rectangle">
                <LabelList
                  dataKey="valor"
                  position="center"
                  style={{ fill: "#0f172a", fontSize: 11, fontWeight: 700 }}
                  formatter={(v: number) => formatBRL(Number(v) || 0)}
                />
                {view.rankingOperacaoDegustacao.map((_, i) => <Cell key={i} fill={SERIES[i % SERIES.length]} />)}
              </Funnel>
            </FunnelChart>
          </ResponsiveContainer>
          <div className="flex flex-wrap justify-center gap-x-3 gap-y-1 border-t border-border/40 pt-3 text-[11px] text-slate-300">
            {view.rankingOperacaoDegustacao.map((item, i) => (
              <span key={item.chave} className="inline-flex items-center gap-1.5">
                <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: SERIES[i % SERIES.length] }} />
                {item.chave}
              </span>
            ))}
          </div>
          {!view.rankingOperacaoDegustacao.length && <div className="text-center text-xs text-slate-400">Nenhuma operação no período.</div>}
        </BiPanel>
      </div>

      {/* Três tabelas Top 10 */}
      <div className="grid gap-3 lg:grid-cols-3">
        <TopTable
          title="Top 10 — Degustações"
          rows={view.topDegustacao.rows}
          total={view.topDegustacao.total}
          onVerTudo={() => setLista({ titulo: "Degustações — lista completa do período", linhas: view.topDegustacao.linhas })}
        />
        <TopTable
          title="Top 10 — Cortesias"
          rows={view.topCortesia.rows}
          total={view.topCortesia.total}
          onVerTudo={() => setLista({ titulo: "Cortesias — lista completa do período", linhas: view.topCortesia.linhas })}
        />
        <TopTable
          title="Top 10 — Outros (Sensorial e Uso e Consumo)"
          rows={view.topOutros.rows}
          total={view.topOutros.total}
          onVerTudo={() => setLista({ titulo: "Sensorial e Uso e Consumo — lista completa do período", linhas: view.topOutros.linhas })}
        />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-base">Cortesia — Área que solicitou</CardTitle></CardHeader>
          <CardContent>
            <Table>
              <TableHeader><TableRow><TableHead>Área</TableHead><TableHead className="text-right">Qtd</TableHead><TableHead className="text-right">Valor</TableHead></TableRow></TableHeader>
              <TableBody>
                {view.rankingAreaCortesia.map((r) => (
                  <TableRow key={r.chave}>
                    <TableCell>{r.chave}</TableCell>
                    <TableCell className="text-right">{r.qtd}</TableCell>
                    <TableCell className="text-right font-medium">{formatBRL(r.valor)}</TableCell>
                  </TableRow>
                ))}
                {!view.rankingAreaCortesia.length && (
                  <TableRow><TableCell colSpan={3} className="text-center text-muted-foreground py-6">Nenhuma baixa de Cortesia no período.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-base">Degustação — Operação</CardTitle></CardHeader>
          <CardContent>
            <Table>
              <TableHeader><TableRow><TableHead>Operação</TableHead><TableHead className="text-right">Qtd</TableHead><TableHead className="text-right">Valor</TableHead></TableRow></TableHeader>
              <TableBody>
                {view.rankingOperacaoDegustacao.map((r) => (
                  <TableRow key={r.chave}>
                    <TableCell>{r.chave}</TableCell>
                    <TableCell className="text-right">{r.qtd}</TableCell>
                    <TableCell className="text-right font-medium">{formatBRL(r.valor)}</TableCell>
                  </TableRow>
                ))}
                {!view.rankingOperacaoDegustacao.length && (
                  <TableRow><TableCell colSpan={3} className="text-center text-muted-foreground py-6">Nenhuma baixa de Degustação no período.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{view.tabela.length} lançamento(s) recente(s)</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Data</TableHead>
                <TableHead>SKU</TableHead>
                <TableHead>Produto</TableHead>
                <TableHead>Motivo</TableHead>
                <TableHead>Contexto</TableHead>
                <TableHead>Almox.</TableHead>
                <TableHead>Responsável</TableHead>
                <TableHead className="text-right">Qtd</TableHead>
                <TableHead className="text-right">Valor</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {view.tabela.map((b) => (
                <TableRow key={b.id}>
                  <TableCell className="text-xs">{String(b.data_solicitacao).slice(0, 10).split("-").reverse().join("/")}</TableCell>
                  <TableCell className="font-mono text-xs">{b.codigo_produto}</TableCell>
                  <TableCell className="max-w-[200px] truncate">{b.descricao}</TableCell>
                  <TableCell>
                    <Badge variant="secondary" style={{ background: `${PALETTE[b.motivoNome]}22`, color: PALETTE[b.motivoNome] }}>{b.motivoNome}</Badge>
                  </TableCell>
                  <TableCell className="text-xs">{b.contexto_baixa || "—"}</TableCell>
                  <TableCell className="text-xs">{b.id_local || "—"}</TableCell>
                  <TableCell className="text-xs">{b.responsavel_nome || "—"}</TableCell>
                  <TableCell className="text-right">{b.quantidade}</TableCell>
                  <TableCell className="text-right font-medium">{formatBRL(b.valor_total)}</TableCell>
                </TableRow>
              ))}
              {!view.tabela.length && (
                <TableRow><TableCell colSpan={9} className="text-center text-muted-foreground py-6">{loading ? "Carregando..." : "Nenhum lançamento no período."}</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {lista && <ListaCompletaDialog key={lista.titulo} ctx={lista} onOpenChange={(o) => !o && setLista(null)} />}
    </div>
  );
}
