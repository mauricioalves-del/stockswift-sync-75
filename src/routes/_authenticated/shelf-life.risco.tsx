import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MultiSelect } from "@/components/ui/multi-select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatBRL, formatNum } from "@/lib/inventory";
import { FAIXA_LABEL, FAIXA_TONE, type Faixa } from "@/lib/shelf-life";
import { indexarCampanhasPorLote, useCampanhas, useLotesRisco } from "@/hooks/useShelfLife";
import { chaveLote } from "@/lib/shelf-life";
import { ConfigFiltrosCard } from "@/components/shelf-life/ConfigFiltrosCard";
import { usePersistedState, useShelfConfig } from "@/hooks/useFiltrosShelfLife";
import { CampanhaDialog, type CampanhaDraft } from "@/components/shelf-life/CampanhaDialog";
import { EnviarSlackDialog } from "@/components/shelf-life/EnviarSlackDialog";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { chaveEnvio, emTrend, indexarEnviosPorLote, opcoesTrend, type EnvioSlack } from "@/lib/shelf-slack";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { completarLinksTrendsShelf, redispararTrendShelf } from "@/lib/shelf-slack.functions";
import { useRole } from "@/hooks/useRole";
import { Checkbox } from "@/components/ui/checkbox";
import { AlertTriangle, ExternalLink, Loader2, RefreshCw, Send, ArrowDown, ArrowUp, CalendarClock, ChevronsUpDown, Download, HelpCircle, Plus } from "lucide-react";

export const Route = createFileRoute("/_authenticated/shelf-life/risco")({
  component: MapeamentoRisco,
  head: () => ({
    meta: [
      { title: "Shelf Life — Mapeamento de Risco" },
      { name: "description", content: "Lotes próximos do vencimento por faixa de risco, valor exposto e ações vinculadas." },
      { property: "og:title", content: "Shelf Life — Mapeamento de Risco" },
      { property: "og:description", content: "Radar de validade por almoxarifado, grupo e família." },
    ],
  }),
});

type FiltrosRisco = {
  almox: string[];
  grupos: string[];
  familias: string[];
  faixas: string[];
  acao: string[];
  slack?: string[];
  /** Números das Trends criadas em que o lote já foi enviado. */
  trends?: string[];
  busca: string;
};

const FILTROS_PADRAO: FiltrosRisco = { almox: [], grupos: [], familias: [], faixas: [], acao: [], slack: [], trends: [], busca: "" };

type SortKey = "dias" | "valor" | "quantidade" | "sku" | "descricao" | "lote" | "almoxarifado" | "data_validade";

function MapeamentoRisco() {
  const { almoxAtivos, somenteComSaldo } = useShelfConfig();
  const [incluirFora, setIncluirFora] = usePersistedState<boolean>("shelf-life:risco:incluir-fora", false);
  const lotes = useLotesRisco({ almoxAtivos, somenteComSaldo, incluirForaRadar: incluirFora });
  const campanhas = useCampanhas();
  const [f, setF] = usePersistedState<FiltrosRisco>("shelf-life:risco:filtros", FILTROS_PADRAO);
  const [draft, setDraft] = useState<CampanhaDraft | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [slackOpen, setSlackOpen] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "valor", dir: "desc" });

  const set = <K extends keyof FiltrosRisco>(k: K, v: FiltrosRisco[K]) => setF((p) => ({ ...p, [k]: v }));

  const idx = useMemo(() => indexarCampanhasPorLote(campanhas.data), [campanhas.data]);
  const qc = useQueryClient();
  // Envios concluídos ao Slack (com Trend criada): numeração e link de cada lote já formalizado.
  const envios = useQuery({
    queryKey: ["shelf-slack-envios"],
    queryFn: async () => {
      const { data, error } = await supabase.from("shelf_slack_envios")
        .select("id, numero, link, created_at, observacao, lotes").not("thread_ts", "is", null)
        .order("created_at", { ascending: false }).limit(2000);
      if (error) throw error;
      return (data ?? []) as unknown as EnvioSlack[];
    },
  });
  const enviosPorLote = useMemo(() => indexarEnviosPorLote(envios.data), [envios.data]);
  // Trends criadas, para filtrar a rastreabilidade de um envio específico.
  const opcoesTrends = useMemo(() => opcoesTrend(envios.data), [envios.data]);

  // Trends criadas antes da numeração: podem ser republicadas com o número (gestores).
  const { isAdmin, role } = useRole();
  const gestor = isAdmin || role === "GERENTE";
  const redisparar = useServerFn(redispararTrendShelf);
  const [redisparando, setRedisparando] = useState<string | null>(null);
  const [confirmarRedisparo, setConfirmarRedisparo] = useState(false);
  // Trends sem link (o permalink falhava antes da correção): completa uma vez por visita, para gestores.
  const completarLinks = useServerFn(completarLinksTrendsShelf);
  const linksTentados = useRef(false);
  useEffect(() => {
    if (!gestor || linksTentados.current || !envios.data?.some((e) => !e.link)) return;
    linksTentados.current = true;
    completarLinks().then((r) => { if ((r as { ok: number }).ok) qc.invalidateQueries({ queryKey: ["shelf-slack-envios"] }); }).catch(() => {});
  }, [gestor, envios.data, completarLinks, qc]);
  const antigas = useQuery({
    queryKey: ["shelf-slack-envios-antigos"],
    enabled: gestor,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("shelf_slack_envios")
        .select("id, numero").not("thread_ts", "is", null).eq("numero_no_slack", false).order("numero");
      if (error) return [] as { id: string; numero: number }[]; // migration 0053 ainda não aplicada
      return (data ?? []) as { id: string; numero: number }[];
    },
  });
  async function redispararAntigas() {
    const lista = antigas.data ?? [];
    if (!lista.length) return;
    setConfirmarRedisparo(false);
    let ok = 0; const falhas: string[] = []; let naoApagadas = 0;
    for (let i = 0; i < lista.length; i++) {
      setRedisparando(`${i + 1}/${lista.length}`);
      try {
        const r = await redisparar({ data: { envioId: lista[i].id } });
        ok++; naoApagadas += (r as { falhasApagar?: number }).falhasApagar ?? 0;
      } catch (e) { falhas.push(`#${lista[i].numero}: ${e instanceof Error ? e.message : String(e)}`); }
    }
    setRedisparando(null);
    qc.invalidateQueries({ queryKey: ["shelf-slack-envios"] });
    qc.invalidateQueries({ queryKey: ["shelf-slack-envios-antigos"] });
    if (falhas.length) toast.error(`${ok} Trend(s) republicada(s); ${falhas.length} com erro`, { description: falhas.join("\n") });
    else toast.success(`${ok} Trend(s) republicada(s) com número`, naoApagadas ? { description: `${naoApagadas} mensagem(ns) antiga(s) não puderam ser apagadas — apague manualmente no Slack.` } : undefined);
  }
  const rows = lotes.data ?? [];

  const opts = useMemo(() => {
    const a = new Set<string>(), g = new Set<string>(), fa = new Set<string>();
    rows.forEach((r) => {
      if (r.almoxarifado) a.add(r.almoxarifado);
      if (r.grupo) g.add(r.grupo);
      if (r.familia) fa.add(r.familia);
    });
    const s = (x: Set<string>) => Array.from(x).sort();
    return { almox: s(a), grupos: s(g), familias: s(fa) };
  }, [rows]);

  const filtradas = useMemo(() => {
    const q = (f.busca ?? "").trim().toUpperCase();
    const inSel = (sel: string[], v: string | null) => sel.length === 0 || (v != null && sel.includes(v));
    return rows.filter((r) => {
      if (!inSel(f.almox, r.almoxarifado)) return false;
      if (!inSel(f.grupos, r.grupo)) return false;
      if (!inSel(f.familias, r.familia)) return false;
      if (!inSel(f.faixas, r.faixa)) return false;
      const temAcao = (idx.get(chaveLote(r.sku, r.lote)) ?? []).length > 0;
      if (f.acao.length === 1) {
        if (f.acao[0] === "COM" && !temAcao) return false;
        if (f.acao[0] === "SEM" && temAcao) return false;
      }
      const slack = f.slack ?? [];
      if (slack.length === 1) {
        const enviado = enviosPorLote.has(chaveEnvio(r));
        if (slack[0] === "ENVIADO" && !enviado) return false;
        if (slack[0] === "NAO" && enviado) return false;
      }
      if (!emTrend(enviosPorLote.get(chaveEnvio(r)), f.trends ?? [])) return false;
      if (q && !(`${r.sku} ${r.descricao} ${r.lote}`.toUpperCase().includes(q))) return false;
      return true;
    });
  }, [rows, f, idx, enviosPorLote]);

  const ordenadas = useMemo(() => {
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...filtradas].sort((a, b) => {
      const va = a[sort.key], vb = b[sort.key];
      if (sort.key === "dias" || sort.key === "valor" || sort.key === "quantidade") {
        const na = va == null ? Number.NEGATIVE_INFINITY : Number(va);
        const nb = vb == null ? Number.NEGATIVE_INFINITY : Number(vb);
        if (Number.isNaN(na) && Number.isNaN(nb)) return 0;
        if (Number.isNaN(na)) return 1 * dir;
        if (Number.isNaN(nb)) return -1 * dir;
        return (na - nb) * dir;
      }
      return String(va ?? "").localeCompare(String(vb ?? "")) * dir;
    });
  }, [filtradas, sort]);

  const kpis = useMemo(() => {
    const base = filtradas;
    const soma = (fn: (x: Faixa) => boolean) => base.filter((r) => fn(r.faixa)).reduce((s, r) => s + r.valor, 0);
    return {
      v30: soma((x) => x === "30" || x === "VENCIDO"),
      v60: soma((x) => x === "60"),
      v90: soma((x) => x === "90"),
      vencido: soma((x) => x === "VENCIDO"),
      pendente: soma((x) => x === "PENDENTE"),
      qtdPendente: base.filter((r) => r.faixa === "PENDENTE").length,
      total: base.reduce((s, r) => s + r.valor, 0),
    };
  }, [filtradas]);

  const kRow = (r: { sku: string; lote: string; almoxarifado: string }) => `${r.sku}|${r.lote}|${r.almoxarifado}`;
  const selecionados = useMemo(() => rows.filter((r) => sel.has(kRow(r))).map((r) => ({
    sku: r.sku, descricao: r.descricao, lote: r.lote, almoxarifado: r.almoxarifado,
    data_validade: r.data_validade, quantidade: r.quantidade, custo_contabil: r.valor,
  })), [rows, sel]);
  const todosSel = filtradas.length > 0 && filtradas.every((r) => sel.has(kRow(r)));
  const toggleTodos = () => setSel((p) => {
    const n = new Set(p);
    if (todosSel) filtradas.forEach((r) => n.delete(kRow(r))); else filtradas.forEach((r) => n.add(kRow(r)));
    return n;
  });
  const toggle = (k: string) => setSel((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  function exportar() {
    const data = filtradas.map((r) => ({
      SKU: r.sku, Produto: r.descricao, Lote: r.lote, Almoxarifado: r.almoxarifado,
      Validade: r.data_validade ?? "", "Dias para Vencer": r.dias ?? "",
      Quantidade: r.quantidade, "Custo Unit.": r.custo_unitario, Valor: r.valor,
      Faixa: FAIXA_LABEL[r.faixa], Grupo: r.grupo ?? "", Família: r.familia ?? "",
      "Ação Vinculada": (idx.get(chaveLote(r.sku, r.lote)) ?? []).map((c) => c.tipo_nome).join(", "),
      "Trend Slack": (enviosPorLote.get(chaveEnvio(r)) ?? []).map((e) => `#${e.numero}`).join(", "),
      "Link Trend": enviosPorLote.get(chaveEnvio(r))?.[0]?.link ?? "",
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data), "Risco");
    XLSX.writeFile(wb, `ShelfLife_Risco_${new Date().toISOString().slice(0, 10)}.xlsx`);
  }


  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">Mapeamento de Risco</h1>
          <p className="text-sm text-muted-foreground">Lotes com saldo vencidos ou a vencer em até 90 dias.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        {gestor && (antigas.data?.length ?? 0) > 0 && (confirmarRedisparo ? (
          <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-400 bg-amber-50 px-3 py-1.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <span>Republicar {antigas.data!.length} Trend(s) com número, marcar os responsáveis de novo e apagar as mensagens antigas?</span>
            <Button size="sm" onClick={redispararAntigas}>Confirmar redisparo</Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirmarRedisparo(false)}>Cancelar</Button>
          </div>
        ) : (
          <Button variant="outline" onClick={() => setConfirmarRedisparo(true)} disabled={!!redisparando}
            title="Republica no Slack as Trends criadas antes da numeração, com o número do sistema, e apaga as mensagens antigas">
            {redisparando ? <Loader2 className="size-4 mr-2 animate-spin" /> : <RefreshCw className="size-4 mr-2" />}
            {redisparando ? `Redisparando ${redisparando}…` : `Redisparar Trends anteriores (${antigas.data!.length})`}
          </Button>
        ))}
        <Button variant="outline" onClick={exportar} disabled={!filtradas.length}>
          <Download className="size-4 mr-2" /> Exportar Excel
        </Button>
        </div>
      </div>

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
        <Kpi title="Vencidos" value={kpis.vencido} icon={<AlertTriangle className="size-4 text-destructive" />} tone="destructive" />
        <Kpi title="Risco 30 dias" value={kpis.v30} icon={<CalendarClock className="size-4 text-destructive" />} tone="destructive" />
        <Kpi title="Risco 60 dias" value={kpis.v60} icon={<CalendarClock className="size-4 text-warning" />} tone="warning" />
        <Kpi title="Risco 90 dias" value={kpis.v90} icon={<CalendarClock className="size-4 text-info" />} tone="info" />
        <Kpi
          title={`Pendente de Validade (${kpis.qtdPendente} lotes)`}
          value={kpis.pendente}
          icon={<HelpCircle className="size-4" />}
          tone="muted"
          hint="Problema de dado: lote sem validade registrada."
        />
      </div>

      <ConfigFiltrosCard />

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Filtros</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div>
            <Label className="text-xs">Buscar</Label>
            <Input placeholder="SKU, produto ou lote" value={f.busca} onChange={(e) => set("busca", e.target.value)} />
          </div>
          <FiltroMulti label="Almoxarifado" value={f.almox} onChange={(v) => set("almox", v)} options={opts.almox} />
          <FiltroMulti label="Grupo" value={f.grupos} onChange={(v) => set("grupos", v)} options={opts.grupos} />
          <FiltroMulti label="Família" value={f.familias} onChange={(v) => set("familias", v)} options={opts.familias} />
          <div>
            <Label className="text-xs">Faixa</Label>
            <MultiSelect
              options={(["VENCIDO", "30", "60", "90", "PENDENTE", ...(incluirFora ? ["MAIS90"] : [])] as Faixa[]).map((x) => ({ value: x, label: FAIXA_LABEL[x] }))}
              value={f.faixas}
              onChange={(v) => set("faixas", v)}
              allLabel="Todas"
            />
          </div>
          <label className="flex items-center gap-2 text-xs sm:col-span-3 lg:col-span-6 cursor-pointer">
            <Switch checked={incluirFora} onCheckedChange={setIncluirFora} />
            Incluir lotes fora do radar (mais de 90 dias) — para criar ações preventivas de risco de perda
          </label>
          <div>
            <Label className="text-xs">Status de Ação</Label>
            <MultiSelect
              options={[{ value: "SEM", label: "Sem Ação" }, { value: "COM", label: "Com Ação" }]}
              value={f.acao}
              onChange={(v) => set("acao", v)}
            />
          </div>
          <div>
            <Label className="text-xs">Status no Slack</Label>
            <MultiSelect
              options={[{ value: "NAO", label: "Não enviado" }, { value: "ENVIADO", label: "Já em Trend" }]}
              value={f.slack ?? []}
              onChange={(v) => set("slack", v)}
            />
          </div>
          <div>
            <Label className="text-xs">Trend criada</Label>
            <MultiSelect
              options={opcoesTrends}
              value={f.trends ?? []}
              onChange={(v) => set("trends", v)}
              placeholder="Buscar Trend"
              emptyLabel="Nenhuma Trend criada"
            />
          </div>
        </CardContent>
      </Card>


      <Card>
        <CardHeader className="pb-3 flex-row items-center justify-between">
          <CardTitle className="text-base">
            {filtradas.length} lote(s) · {formatBRL(kpis.total)} em risco
          </CardTitle>
          {sel.size > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">{selecionados.length} selecionado(s) · {formatBRL(selecionados.reduce((s, r) => s + r.custo_contabil, 0))}</span>
              <Button size="sm" variant="ghost" onClick={() => setSel(new Set())}>Limpar</Button>
              <Button size="sm" onClick={() => setSlackOpen(true)}><Send className="size-3.5 mr-1" /> Enviar ao Slack</Button>
            </div>
          )}
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {lotes.isLoading ? (
            <p className="text-sm text-muted-foreground py-6 text-center">Carregando lotes...</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8"><Checkbox aria-label="Selecionar todos os filtrados" checked={todosSel} onCheckedChange={toggleTodos} /></TableHead>
                  <SortHeader k="sku" label="SKU" sort={sort} setSort={setSort} />
                  <SortHeader k="descricao" label="Produto" sort={sort} setSort={setSort} />
                  <SortHeader k="lote" label="Lote" sort={sort} setSort={setSort} />
                  <SortHeader k="almoxarifado" label="Almox" sort={sort} setSort={setSort} />
                  <SortHeader k="data_validade" label="Validade" sort={sort} setSort={setSort} />
                  <TableHead>Slack</TableHead>
                  <SortHeader k="dias" label="Dias" align="right" sort={sort} setSort={setSort} />
                  <SortHeader k="quantidade" label="Qtd" align="right" sort={sort} setSort={setSort} />
                  <SortHeader k="valor" label="Valor" align="right" sort={sort} setSort={setSort} />
                  <TableHead>Faixa</TableHead>
                  <TableHead>Ação Vinculada</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {ordenadas.slice(0, 500).map((r, i) => {
                  const acoes = idx.get(chaveLote(r.sku, r.lote)) ?? [];
                  return (
                    <TableRow key={`${r.sku}-${r.lote}-${r.almoxarifado}-${i}`}>
                      <TableCell><Checkbox aria-label={`Selecionar lote ${r.lote}`} checked={sel.has(kRow(r))} onCheckedChange={() => toggle(kRow(r))} /></TableCell>
                      <TableCell className="font-mono text-xs">{r.sku}</TableCell>
                      <TableCell className="max-w-[240px] truncate">{r.descricao}</TableCell>
                      <TableCell className="font-mono text-xs">{r.lote || "—"}</TableCell>
                      <TableCell className="text-xs">{r.almoxarifado}</TableCell>
                      <TableCell className="text-xs">{r.data_validade ? r.data_validade.slice(0, 10).split("-").reverse().join("/") : "—"}</TableCell>
                      <TableCell className="whitespace-nowrap text-xs">
                        <TrendSlack envios={enviosPorLote.get(chaveEnvio(r))} />
                      </TableCell>
                      <TableCell className="text-right">{r.dias ?? "—"}</TableCell>
                      <TableCell className="text-right">{formatNum(r.quantidade)}</TableCell>
                      <TableCell className="text-right font-medium">{formatBRL(r.valor)}</TableCell>
                      <TableCell><Badge className={FAIXA_TONE[r.faixa]} variant="secondary">{FAIXA_LABEL[r.faixa]}</Badge></TableCell>
                      <TableCell className="text-xs">
                        {acoes.length ? acoes.map((c) => c.tipo_nome).join(", ") : <span className="text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell>
                        <Button size="sm" variant="outline" onClick={() => setDraft({
                          sku: r.sku, lote: r.lote, descricao: r.descricao,
                          almoxarifado: r.almoxarifado, data_validade: r.data_validade,
                          quantidade_enderecada: r.quantidade,
                          custo_unitario: r.custo_unitario, unidade: r.unidade,
                        })}>
                          <Plus className="size-3.5 mr-1" /> Ação
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
                {!filtradas.length && (
                  <TableRow><TableCell colSpan={13} className="text-center text-muted-foreground py-6">Nenhum lote no radar com os filtros atuais.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          )}
          {filtradas.length > 500 && (
            <p className="text-xs text-muted-foreground pt-2">Exibindo os 500 lotes mais críticos. Use os filtros ou exporte para ver todos.</p>
          )}
        </CardContent>
      </Card>

      <EnviarSlackDialog open={slackOpen} onOpenChange={setSlackOpen} lotes={selecionados} enviosPorLote={enviosPorLote}
        onSent={() => { setSel(new Set()); qc.invalidateQueries({ queryKey: ["shelf-slack-envios"] }); }} />
      <CampanhaDialog open={!!draft} onOpenChange={(v) => !v && setDraft(null)} draft={draft} />
    </div>
  );
}

function SortHeader({
  k,
  label,
  align,
  sort,
  setSort,
}: {
  k: SortKey;
  label: string;
  align?: "right";
  sort: { key: SortKey; dir: "asc" | "desc" };
  setSort: (s: { key: SortKey; dir: "asc" | "desc" }) => void;
}) {
  const Icon = sort.key !== k ? (
    <ChevronsUpDown className="size-3 opacity-40" />
  ) : sort.dir === "asc" ? (
    <ArrowUp className="size-3" />
  ) : (
    <ArrowDown className="size-3" />
  );
  return (
    <TableHead className={align === "right" ? "text-right" : undefined}>
      <Button
        variant="ghost"
        size="sm"
        className={`h-7 px-1 gap-1 text-xs ${align === "right" ? "ml-auto" : ""}`}
        onClick={() => setSort({ key: k, dir: sort.key === k && sort.dir === "asc" ? "desc" : "asc" })}
      >
        {label} {Icon}
      </Button>
    </TableHead>
  );
}

function FiltroMulti({ label, value, onChange, options }: { label: string; value: string[]; onChange: (v: string[]) => void; options: string[] }) {
  return (
    <div>
      <Label className="text-xs">{label}</Label>
      <MultiSelect options={options.map((o) => ({ value: o, label: o }))} value={value} onChange={onChange} />
    </div>
  );
}


function Kpi({ title, value, icon, tone, hint }: { title: string; value: number; icon: React.ReactNode; tone: string; hint?: string }) {
  const border = tone === "destructive" ? "border-destructive/40" : tone === "warning" ? "border-warning/40" : tone === "info" ? "border-info/40" : "border-border";
  return (
    <Card className={`border ${border}`}>
      <CardContent className="pt-4">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">{icon}<span className="truncate">{title}</span></div>
        <div className="text-xl font-bold mt-1">{formatBRL(value)}</div>
        {hint && <p className="text-[11px] text-muted-foreground mt-1">{hint}</p>}
      </CardContent>
    </Card>
  );
}

/** Número da Trend em que o lote já foi enviado, com link direto para a conversa no Slack. */
function TrendSlack({ envios }: { envios?: EnvioSlack[] }) {
  if (!envios?.length) return <span className="text-muted-foreground">—</span>;
  const [ultimo, ...outros] = envios;
  const dica = envios.map((e) => `#${e.numero} · ${new Date(e.created_at).toLocaleDateString("pt-BR")} · ${e.observacao}`).join("\n");
  return (
    <span className="inline-flex items-center gap-1" title={dica}>
      {ultimo.link ? (
        <a href={ultimo.link} target="_blank" rel="noreferrer"
          className="inline-flex items-center gap-0.5 rounded-full border border-sky-400 px-2 py-0.5 font-semibold text-sky-700 hover:bg-sky-50 dark:text-sky-300 dark:hover:bg-sky-950/40">
          #{ultimo.numero} <ExternalLink className="size-3" />
        </a>
      ) : (
        <span className="rounded-full border px-2 py-0.5 font-semibold">#{ultimo.numero}</span>
      )}
      {outros.length > 0 && <span className="text-muted-foreground">+{outros.length}</span>}
    </span>
  );
}
