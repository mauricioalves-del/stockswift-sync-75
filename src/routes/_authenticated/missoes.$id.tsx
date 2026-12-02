import { createFileRoute, Link } from "@tanstack/react-router";
import { memo, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { toast } from "sonner";
import {
  ArrowLeft, ScanLine, Check, Loader2, Warehouse, AlertTriangle,
  PlayCircle, CheckCircle2, Plus, Trash2, CalendarIcon, FileDown, PackageMinus, MapPin,
} from "lucide-react";
import { BaixaConsumoDialog } from "@/components/missoes/BaixaConsumoDialog";
import { sounds } from "@/lib/audio";
import { formatNum, classificarFaixa, acuracidadeColor, statusLabel } from "@/lib/inventory";
import { aprovarRecontagem, type RecontagemRow } from "@/lib/recontagem";
import { useRole } from "@/hooks/useRole";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { format, parseISO } from "date-fns";
import { fetchAll } from "@/lib/fetch-all";
import { nk } from "@/lib/abastecimento-dados";
import { somarTransitoMissao, type NotaTransitoMissao, type TransitoMissao } from "@/lib/missao-transito";

export const Route = createFileRoute("/_authenticated/missoes/$id")({
  component: MissaoExecucaoPage,
  head: () => ({ meta: [
    { title: "Contagem da Missão — Stock Savvy" },
    { name: "description", content: "Conferência de inventário por lote com estoque em trânsito e baixas em aprovação." },
    { property: "og:title", content: "Contagem da Missão — Stock Savvy" },
    { property: "og:description", content: "Conferência de inventário por lote com estoque em trânsito e baixas em aprovação." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
});

type Missao = {
  id: string; titulo: string; descricao: string | null; tipo: string; status: string;
  origem: string | null; id_local: string | null; grupo: string | null; familia: string | null;
  responsavel_id: string | null; data_execucao: string | null;
};

type Item = {
  id: string; missao_id: string; codigo_produto: string; descricao: string | null;
  lote: string | null; quantidade_prevista: number | null; quantidade_contada: number | null;
  status_item: string | null; recontagem_origem_id: string | null; observacao: string | null;
};

type LoteSist = {
  lote: string;
  saldo: number;
  custo_unitario: number;
  unidade: string;
  id_local: string;
  data_validade: string | null;
};

type LinhaLote = {
  id?: string;
  key: string;
  lote: string | null;         // null → Não Relacionado (lote manual)
  lote_manual_texto?: string;  // texto livre quando eh_nao_relacionado
  data_validade_manual?: string | null; // yyyy-mm-dd, lote manual
  eh_nao_relacionado: boolean;
  quantidade_contada: string;  // string em edição
  saldo_sistemico_lote?: number | null;
};

const CONCLUIDO_STATUSES = [
  "OK", "DIVERGENCIA_NEGATIVA", "DIVERGENCIA_POSITIVA",
  "CONTADO", "DIVERGENTE", "QUEBRA_FEFO",
];

function MissaoExecucaoPage() {
  const { id } = Route.useParams();
  const qc = useQueryClient();
  const { isAdmin } = useRole();
  const isMobile = useIsMobile();
  useBuscaShortcut();

  const missaoQ = useQuery({
    queryKey: ["missao", id],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("missoes").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      return data as Missao | null;
    },
  });

  const itensQ = useQuery({
    queryKey: ["missao-itens", id],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("missoes_itens").select("*").eq("missao_id", id).order("codigo_produto").order("lote");
      if (error) throw error;
      return (data ?? []) as Item[];
    },
  });

  // Todos os lotes sistêmicos (mesmo com saldo 0) para os SKUs da missão, no almoxarifado da missão.
  const skus = useMemo(() => Array.from(new Set((itensQ.data ?? []).map((i) => i.codigo_produto))), [itensQ.data]);
  const lotesQ = useQuery({
    queryKey: ["missao-lotes-sist", id, missaoQ.data?.origem, skus.join(",")],
    enabled: !!missaoQ.data && skus.length > 0,
    queryFn: async () => {
      let q = (supabase as any).from("estoque_sistemico")
        .select("id_produto, lote, quantidade, custo_unitario, unidade, id_local, data_validade")
        .in("id_produto", skus);
      if (missaoQ.data?.origem) q = q.eq("origem", missaoQ.data.origem);
      const { data, error } = await q;
      if (error) throw error;
      const map = new Map<string, LoteSist[]>();
      for (const r of (data ?? []) as any[]) {
        const arr = map.get(r.id_produto) ?? [];
        arr.push({
          lote: r.lote ?? "",
          saldo: Number(r.quantidade ?? 0),
          custo_unitario: Number(r.custo_unitario ?? 0),
          unidade: r.unidade ?? "UN",
          id_local: r.id_local ?? "",
          data_validade: r.data_validade ?? null,
        });
        map.set(r.id_produto, arr);
      }
      // ordena por FEFO por SKU
      for (const arr of map.values()) {
        arr.sort((a, b) => (a.data_validade ?? "9999-12-31").localeCompare(b.data_validade ?? "9999-12-31"));
      }
      return map;
    },
  });

  // Linhas de lote já persistidas para os itens da missão.
  const itemIds = useMemo(() => (itensQ.data ?? []).map((i) => i.id), [itensQ.data]);
  const itemIdsKey = useMemo(() => itemIds.join(","), [itemIds]);
  const linhasQ = useQuery({
    queryKey: ["missao-item-lotes", id, itemIdsKey],
    enabled: itemIds.length > 0,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("itens_missao_lotes").select("*").in("item_missao_id", itemIds);
      if (error) throw error;
      const map = new Map<string, any[]>();
      for (const r of (data ?? []) as any[]) {
        const arr = map.get(r.item_missao_id) ?? [];
        arr.push(r);
        map.set(r.item_missao_id, arr);
      }
      return map;
    },
  });

  // Pedidos de baixa em aberto (fila de aprovação) do mesmo almoxarifado da missão.
  // Almoxarifado solicitante (baixa_operacional.id_local) x almoxarifado conferido (missao.origem).
  const origemMissao = missaoQ.data?.origem ?? null;
  const transitoQ = useQuery({
    queryKey: ["missao-estoque-transito", id, origemMissao, skus.join(",")],
    enabled: !!origemMissao && skus.length > 0,
    refetchInterval: 60_000,
    queryFn: async () => {
      const [notas, lojas, config] = await Promise.all([
        fetchAll<NotaTransitoMissao>((from, to) => supabase.from("notas_transferencia_recebimento")
          .select("cod_prod, almox, qtd, nr_nf, lote, recebimento, nota_cancelada")
          .eq("recebimento", "Pendente").or("nota_cancelada.is.null,nota_cancelada.neq.S")
          .order("id").range(from, to)),
        supabase.from("abast_lojas").select("codigo, almoxarifado"),
        supabase.from("abast_config").select("valor").eq("chave", "cd_almoxarifado").maybeSingle(),
      ]);
      if (lojas.error) throw lojas.error;
      if (config.error) throw config.error;
      return somarTransitoMissao(notas, origemMissao, skus, lojas.data ?? [], String(config.data?.valor || "Alm_SP_Fabrica"));
    },
  });
  const baixasQ = useQuery({
    queryKey: ["missao-baixas-abertas", id, origemMissao, skus.join(",")],
    enabled: skus.length > 0,
    queryFn: async () => {
      const map = new Map<string, { qtd: number; pedidos: number; porLote: Record<string, number> }>();
      const reqs = new Map<string, Set<string>>();
      for (let i = 0; i < skus.length; i += 200) {
        let q = (supabase as any)
          .from("baixa_operacional")
          .select("codigo_produto, lote, quantidade, solicitacao_id, id, id_local")
          .in("status_fluxo", ["PENDENTE", "AGUARDANDO_ADMIN"])
          .in("codigo_produto", skus.slice(i, i + 200));
        if (origemMissao) q = q.eq("id_local", origemMissao);
        const { data, error } = await q.limit(1000);
        if (error) throw error;
        for (const r of (data ?? []) as any[]) {
          const k = r.codigo_produto;
          const cur = map.get(k) ?? { qtd: 0, pedidos: 0, porLote: {} };
          cur.qtd += Number(r.quantidade ?? 0);
          const l = String(r.lote ?? "");
          cur.porLote[l] = (cur.porLote[l] ?? 0) + Number(r.quantidade ?? 0);
          const s = reqs.get(k) ?? new Set<string>();
          s.add(String(r.solicitacao_id ?? `b${r.id}`));
          reqs.set(k, s);
          cur.pedidos = s.size;
          map.set(k, cur);
        }
      }
      return map;
    },
  });

  async function assumirMissao() {
    const uid = (await supabase.auth.getUser()).data.user?.id;
    if (!uid) return;
    const { error } = await (supabase as any).from("missoes")
      .update({ responsavel_id: uid, status: "EM_ANDAMENTO" }).eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Missão iniciada");
    qc.invalidateQueries({ queryKey: ["missao", id] });
    qc.invalidateQueries({ queryKey: ["almox-ativo"] });
  }

  const [busca, setBusca] = useState("");
  const [baixaConsumoAberta, setBaixaConsumoAberta] = useState(false);
  const missao = missaoQ.data;
  const itens = itensQ.data ?? [];
  const total = itens.length;
  const concluidos = itens.filter((i) => i.status_item != null && CONCLUIDO_STATUSES.includes(i.status_item)).length;
  const pct = total > 0 ? Math.round((concluidos / total) * 100) : 0;
  const divergentes = itens.filter((i) =>
    i.status_item === "DIVERGENCIA_NEGATIVA" || i.status_item === "DIVERGENCIA_POSITIVA" ||
    i.status_item === "DIVERGENTE" || i.status_item === "QUEBRA_FEFO").length;
  const acurados = itens.filter((i) => i.status_item === "OK" || i.status_item === "CONTADO").length;
  const pendentes = total - concluidos;
  const acuracidadeGeral = useMemo(() => {
    let contado = 0, sistema = 0;
    for (const i of itens) {
      if (i.status_item == null || !CONCLUIDO_STATUSES.includes(i.status_item)) continue;
      contado += Number(i.quantidade_contada ?? 0);
      sistema += Number(i.quantidade_prevista ?? 0);
    }
    if (sistema === 0) return contado === 0 ? null : 999;
    return Math.round((contado / sistema) * 1000) / 10;
  }, [itens]);

  // Filtros Grupo / Família (mesma lógica do sistema: grupo_produtos e familias, ligados por codigo_produto)
  const FILTRO_TODOS = "__TODOS__";
  const [filtroGrupo, setFiltroGrupo] = useState(FILTRO_TODOS);
  const [filtroFamilia, setFiltroFamilia] = useState(FILTRO_TODOS);
  const [filtroLote, setFiltroLote] = useState("");
  const [filtroObs, setFiltroObs] = useState("");
  const [filtroStatus, setFiltroStatus] = useState<string[]>([]);
  const STATUS_OPCOES: { v: string; l: string }[] = [
    { v: "PENDENTE", l: "Pendente" },
    { v: "ACURADO", l: "Acurado" },
    { v: "DIVERGENTE", l: "Divergente" },
    { v: "QUEBRA_FEFO", l: "Quebra de FEFO" },
  ];
  const alternarStatus = (v: string) =>
    setFiltroStatus((prev) => (prev.includes(v) ? prev.filter((x) => x !== v) : [...prev, v]));

  // Opções dos dropdowns restritas aos SKUs realmente presentes nesta missão (missoes_itens)
  const codigosMissao = useMemo(
    () => Array.from(new Set(itens.map((i) => i.codigo_produto).filter(Boolean))).sort(),
    [itens],
  );
  const { data: gruposOpcoes } = useQuery<string[]>({
    queryKey: ["missoes-exec-grupos", id, codigosMissao],
    enabled: codigosMissao.length > 0,
    queryFn: async () => {
      const { data } = await (supabase as any).from("grupo_produtos")
        .select("grupo").in("codigo_produto", codigosMissao);
      return Array.from(new Set<string>((data ?? []).map((r: any) => r.grupo as string))).filter(Boolean).sort();
    },
  });
  const { data: familiasOpcoes } = useQuery<string[]>({
    queryKey: ["missoes-exec-familias", id, codigosMissao],
    enabled: codigosMissao.length > 0,
    queryFn: async () => {
      const { data } = await (supabase as any).from("familias")
        .select("familia").in("codigo_produto", codigosMissao);
      return Array.from(new Set<string>((data ?? []).map((r: any) => r.familia as string))).filter(Boolean).sort();
    },
  });
  const { data: codigosGrupo } = useQuery({
    queryKey: ["missoes-exec-codigos-grupo", filtroGrupo],
    enabled: filtroGrupo !== FILTRO_TODOS,
    queryFn: async () => {
      const { data } = await (supabase as any).from("grupo_produtos").select("codigo_produto").eq("grupo", filtroGrupo);
      return (data ?? []).map((r: any) => r.codigo_produto) as string[];
    },
  });
  const { data: codigosFamilia } = useQuery({
    queryKey: ["missoes-exec-codigos-familia", filtroFamilia],
    enabled: filtroFamilia !== FILTRO_TODOS,
    queryFn: async () => {
      const { data } = await (supabase as any).from("familias").select("codigo_produto").eq("familia", filtroFamilia);
      return (data ?? []).map((r: any) => r.codigo_produto) as string[];
    },
  });

  const itensFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const setG = filtroGrupo !== FILTRO_TODOS ? new Set(codigosGrupo ?? []) : null;
    const setF = filtroFamilia !== FILTRO_TODOS ? new Set(codigosFamilia ?? []) : null;
    const loteQ = filtroLote.trim().toLowerCase();
    const obsQ = filtroObs.trim().toLowerCase();
    const grupoStatus = (s: string | null | undefined) => {
      if (!s || !CONCLUIDO_STATUSES.includes(s)) return "PENDENTE";
      if (s === "QUEBRA_FEFO") return "QUEBRA_FEFO";
      if (s === "OK" || s === "CONTADO") return "ACURADO";
      return "DIVERGENTE";
    };
    const sts = filtroStatus.length ? new Set(filtroStatus) : null;
    if (!q && !setG && !setF && !loteQ && !obsQ && !sts) return itens;
    const loteLinhas = new Map<string, string[]>();
    if (loteQ) {
      for (const r of linhasQ.data ? Array.from(linhasQ.data.values()).flat() : []) {
        const textos = [String(r.lote ?? ""), String(r.lote_manual_texto ?? "")].filter(Boolean);
        if (!textos.length) continue;
        loteLinhas.set(r.item_missao_id, [...(loteLinhas.get(r.item_missao_id) ?? []), ...textos]);
      }
    }
    return itens.filter((i) => {
      if (sts && !sts.has(grupoStatus(i.status_item))) return false;
      if (setG && !setG.has(i.codigo_produto)) return false;
      if (setF && !setF.has(i.codigo_produto)) return false;
      if (loteQ) {
        const lotes = [
          i.lote ?? "",
          ...(loteLinhas.get(i.id) ?? []),
        ];
        if (!lotes.some((l) => l.toLowerCase().includes(loteQ))) return false;
      }
      if (obsQ && !(i.observacao ?? "").toLowerCase().includes(obsQ)) return false;
      if (!q) return true;
      return (
        i.codigo_produto.toLowerCase().includes(q) ||
        (i.descricao ?? "").toLowerCase().includes(q)
      );
    });
  }, [itens, busca, filtroGrupo, filtroFamilia, filtroLote, filtroObs, filtroStatus, codigosGrupo, codigosFamilia, linhasQ.data]);


  if (missaoQ.isLoading) return <div className="p-8 text-center text-muted-foreground">Carregando…</div>;
  if (!missao) return <div className="p-8 text-center text-muted-foreground">Missão não encontrada.</div>;

  const onSavedItem = () => {
    qc.invalidateQueries({ queryKey: ["missao-itens", id] });
    qc.invalidateQueries({ queryKey: ["missao-item-lotes", id] });
    qc.invalidateQueries({ queryKey: ["missao", id] });
    qc.invalidateQueries({ queryKey: ["missoes"] });
    qc.invalidateQueries({ queryKey: ["recontagem"] });
    qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
  };

  async function baixarExcel() {
    if (!missao) return;
    if (!lotesQ.data || !linhasQ.data) {
      toast.info("Aguarde o carregamento dos dados da missão e tente novamente");
      return;
    }
    try {
      // Carregamento sob demanda: a biblioteca de planilhas só é baixada ao gerar o relatório.
      const { baixarRelatorioMissao } = await import("@/lib/missao-relatorio");
      const r = baixarRelatorioMissao({
        missao, itens, linhasPorItem: linhasQ.data, lotesPorSku: lotesQ.data,
      });
      toast.success(
        `Relatório gerado — ${r.skusDivergentes} SKU(s) divergente(s), ${r.lotesDivergentes} lote(s) divergente(s), ${r.soCorrecaoLote} SKU(s) só de correção de lote`,
      );
    } catch (e: any) {
      toast.error(e?.message ?? "Falha ao gerar o relatório");
    }
  }

  function abrirBaixaConsumo() {
    if (!lotesQ.data || !linhasQ.data || baixasQ.isLoading || transitoQ.isLoading) {
      toast.info("Aguarde o carregamento da contagem, trânsito e baixas pendentes e tente novamente");
      return;
    }
    if (baixasQ.isError || transitoQ.isError) {
      toast.error("Não foi possível ler baixas pendentes ou estoque em trânsito — tente novamente para evitar ajustes errados");
      return;
    }
    setBaixaConsumoAberta(true);
  }

  async function baixarFicha() {
    if (!missao) return;
    if (!lotesQ.data || !linhasQ.data) {
      toast.info("Aguarde o carregamento dos dados da missão e tente novamente");
      return;
    }
    try {
      const codigos = Array.from(new Set(itens.map((i) => i.codigo_produto)));
      const grupoPorSku = new Map<string, string>();
      for (let i = 0; i < codigos.length; i += 500) {
        const { data } = await (supabase as any).from("grupo_produtos")
          .select("codigo_produto, grupo").in("codigo_produto", codigos.slice(i, i + 500));
        for (const r of data ?? []) if (r.grupo && !grupoPorSku.has(r.codigo_produto)) grupoPorSku.set(r.codigo_produto, r.grupo);
      }
      const { baixarFichaInventario } = await import("@/lib/ficha-inventario");
      const n = baixarFichaInventario({
        titulo: missao.titulo, itens: itens as any, linhasPorItem: linhasQ.data as any,
        lotesPorSku: lotesQ.data as any, grupoPorSku,
      });
      toast.success(`Ficha de inventário gerada — ${n} linha(s)`);
    } catch (e: any) {
      toast.error(e?.message ?? "Falha ao gerar a ficha");
    }
  }




  return (
    <div className="w-full space-y-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
            <Link to="/missoes" className="hover:underline flex items-center gap-1">
              <ArrowLeft className="size-3" /> Contagem Cíclica Lojas
            </Link>
          </div>
          <h1 className="text-2xl font-bold">{missao.titulo}</h1>
          {missao.descricao && <p className="text-sm text-muted-foreground">{missao.descricao}</p>}
        </div>
        <div className="flex items-center gap-2">
          <Badge className="text-[10px]">{missao.status}</Badge>
          <Button variant="outline" size="sm" onClick={baixarExcel} disabled={itens.length === 0}>
            <FileDown className="size-4 mr-1.5" /> Baixar Excel
          </Button>
          <Button variant="outline" size="sm" onClick={baixarFicha} disabled={itens.length === 0}>
            <FileDown className="size-4 mr-1.5" /> Ficha de inventário
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to="/scanner"><ScanLine className="size-4 mr-1.5" /> Scanner</Link>
          </Button>
          {isAdmin && (
            <Button variant="outline" size="sm" onClick={abrirBaixaConsumo} disabled={itens.length === 0 || !missao.origem}
              title={missao.origem ? "Gerar pedido de baixa de Uso e Consumo pela diferença Sistema × Contagem" : "Missão sem almoxarifado definido"}>
              <PackageMinus className="size-4 mr-1.5" /> Baixa por consumo
            </Button>
          )}
        </div>
      </div>
      {isAdmin && baixaConsumoAberta && lotesQ.data && linhasQ.data && (
        <BaixaConsumoDialog
          open={baixaConsumoAberta}
          onOpenChange={setBaixaConsumoAberta}
          missao={missao}
          itens={itens}
          linhasPorItem={linhasQ.data}
          lotesPorSku={lotesQ.data}
          baixasAbertas={baixasQ.data}
          transito={transitoQ.data}
        />
      )}

      {missao.origem ? (
        <div className="flex items-center gap-2 rounded-md border bg-primary/5 px-3 py-2 text-sm">
          <Warehouse className="size-4 text-primary" />
          <span>Contagem restrita ao almoxarifado <strong>{missao.origem}</strong></span>
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
          <AlertTriangle className="size-4" />
          <span>Missão sem almoxarifado definido — contagem usará o padrão do usuário.</span>
        </div>
      )}

      {missao.status === "PLANEJADA" && (
        <Card>
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div className="text-sm">Assuma a missão para iniciar a contagem.</div>
            <Button onClick={assumirMissao} className="gap-2"><PlayCircle className="size-4" /> Iniciar Missão</Button>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
        {[
          { l: "Total SKU", v: String(total), c: "text-foreground" },
          { l: "Pendentes", v: String(pendentes), c: "text-muted-foreground" },
          { l: "Conferidos", v: String(concluidos), c: "text-foreground" },
          { l: "Divergentes", v: String(divergentes), c: "text-destructive" },
          { l: "Acurados", v: String(acurados), c: "text-success" },
          { l: "% Concluído", v: `${pct}%`, c: "text-primary" },
          { l: "Acuracidade", v: acuracidadeGeral == null ? "—" : `${acuracidadeGeral.toFixed(1)}%`, c: "text-foreground" },
        ].map((k) => (
          <Card key={k.l}>
            <CardContent className="p-3">
              <div className="text-[10px] uppercase text-muted-foreground">{k.l}</div>
              <div className={cn("text-lg font-bold tabular-nums", k.c)}>{k.v}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader className="gap-2">
          <CardTitle className="text-base flex items-center justify-between gap-2 flex-wrap">

            <span>Itens a contar</span>
            <span className="text-xs font-normal tabular-nums text-muted-foreground">
              {concluidos} de {total} · {pct}%
              {pct === 100 && <CheckCircle2 className="size-4 text-success inline ml-1.5" />}
            </span>
          </CardTitle>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar SKU ou descrição… (atalho: /)"
              className="h-8 text-sm flex-1 min-w-0 sm:max-w-sm"
              data-busca-missao
            />
            <Select value={filtroGrupo} onValueChange={setFiltroGrupo}>
              <SelectTrigger className="h-8 w-full sm:w-44 text-xs"><SelectValue placeholder="Grupo" /></SelectTrigger>
              <SelectContent className="max-h-72">
                <SelectItem value={FILTRO_TODOS}>Todos os grupos</SelectItem>
                {(gruposOpcoes ?? []).map((g) => <SelectItem key={g} value={g}>{g}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={filtroFamilia} onValueChange={setFiltroFamilia}>
              <SelectTrigger className="h-8 w-full sm:w-44 text-xs"><SelectValue placeholder="Família" /></SelectTrigger>
              <SelectContent className="max-h-72">
                <SelectItem value={FILTRO_TODOS}>Todas as famílias</SelectItem>
                {(familiasOpcoes ?? []).map((f) => <SelectItem key={f} value={f}>{f}</SelectItem>)}
              </SelectContent>
            </Select>
            <Input
              value={filtroLote}
              onChange={(e) => setFiltroLote(e.target.value)}
              placeholder="Buscar lote (nº ou sequência)…"
              className="h-8 text-sm flex-1 min-w-0 sm:max-w-xs"
            />
            <Input
              value={filtroObs}
              onChange={(e) => setFiltroObs(e.target.value)}
              placeholder="Buscar observação…"
              className="h-8 text-sm flex-1 min-w-0 sm:max-w-xs"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-muted-foreground">Status:</span>
              {STATUS_OPCOES.map((o) => {
                const ativo = filtroStatus.includes(o.v);
                return (
                  <Button
                    key={o.v}
                    type="button"
                    variant={ativo ? "default" : "outline"}
                    size="sm"
                    aria-pressed={ativo}
                    onClick={() => alternarStatus(o.v)}
                    className="h-7 px-2.5 text-xs"
                  >
                    {o.l}
                  </Button>
                );
              })}
              {filtroStatus.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setFiltroStatus([])}
                  className="h-7 px-2 text-xs text-muted-foreground"
                >
                  Limpar
                </Button>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {isMobile ? (
            <div className="divide-y">
              {itensFiltrados.length === 0 && (
                <div className="px-3 py-10 text-center text-sm text-muted-foreground">
                  {itens.length === 0 ? "Nenhum item gerado para esta missão." : "Nenhum item corresponde aos filtros."}
                </div>
              )}
              {itensFiltrados.map((it) => (
                <LinhaItem
                  key={it.id}
                  item={it}
                  missao={missao}
                  lotesSist={lotesQ.data?.get(it.codigo_produto) ?? []}
                  linhasSalvas={linhasQ.data?.get(it.id) ?? []}
                  isAdmin={isAdmin}
                  mobile
                  transito={transitoQ.data?.get(nk(it.codigo_produto))}
                  transitoEstado={transitoQ.isError ? "erro" : transitoQ.isFetching && !transitoQ.data ? "carregando" : !origemMissao ? "sem-almox" : undefined}
                  baixasAbertas={baixasQ.data?.get(it.codigo_produto)}
                  onSaved={onSavedItem}
                />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>SKU</TableHead>
                    <TableHead>Produto</TableHead>
                    <TableHead className="text-right whitespace-nowrap">Estoque em trânsito</TableHead>
                    <TableHead className="text-right whitespace-nowrap" title="Pedidos de baixa em aberto na fila de aprovação, do mesmo almoxarifado da missão">Baixa em aprovação</TableHead>
                    {isAdmin && <TableHead className="text-right">Sistema</TableHead>}
                    <TableHead className="w-[420px]">Contagem por lote</TableHead>
                    <TableHead className="w-40">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {itensFiltrados.length === 0 && (
                    <TableRow><TableCell colSpan={isAdmin ? 7 : 6} className="text-center py-10 text-muted-foreground">
                      {itens.length === 0 ? "Nenhum item gerado para esta missão." : "Nenhum item corresponde aos filtros."}
                    </TableCell></TableRow>
                  )}
                  {itensFiltrados.map((it) => (
                    <LinhaItem
                      key={it.id}
                      item={it}
                      missao={missao}
                      lotesSist={lotesQ.data?.get(it.codigo_produto) ?? []}
                      linhasSalvas={linhasQ.data?.get(it.id) ?? []}
                      isAdmin={isAdmin}
                      transito={transitoQ.data?.get(nk(it.codigo_produto))}
                      transitoEstado={transitoQ.isError ? "erro" : transitoQ.isFetching && !transitoQ.data ? "carregando" : !origemMissao ? "sem-almox" : undefined}
                      baixasAbertas={baixasQ.data?.get(it.codigo_produto)}
                      onSaved={onSavedItem}
                    />
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// Atalho global "/" foca a busca da missão
function useBuscaShortcut() {
  useEffect(() => {
    const h = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const tgt = e.target as HTMLElement | null;
      if (tgt && (tgt.tagName === "INPUT" || tgt.tagName === "TEXTAREA" || tgt.isContentEditable)) return;
      const el = document.querySelector<HTMLInputElement>("[data-busca-missao]");
      if (el) { e.preventDefault(); el.focus(); el.select(); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);
}

type BaixaAberta = { qtd: number; pedidos: number; porLote: Record<string, number> };

function BaixasAbertasInfo({ b, inline }: { b?: BaixaAberta; inline?: boolean }) {
  if (!b) return inline ? null : <span className="text-muted-foreground">—</span>;
  const det = Object.entries(b.porLote).map(([l, q]) => `${l || "(sem lote)"}: ${formatNum(q)}`).join("\n");
  return (
    <span title={`Pedidos de baixa na fila de aprovação deste almoxarifado\n${det}`} className={inline ? "font-semibold" : ""}>
      <span className="font-semibold text-warning">{formatNum(b.qtd)}</span>
      <span className="text-[10px] text-muted-foreground ml-1">({b.pedidos} pedido{b.pedidos > 1 ? "s" : ""})</span>
    </span>
  );
}

function TransitoInfo({ transito, estado }: { transito?: TransitoMissao; estado?: string }) {
  if (estado) return <span className="text-xs text-muted-foreground">{estado === "erro" ? "Indisponível" : estado === "sem-almox" ? "Sem almoxarifado" : "Carregando…"}</span>;
  return <span title={transito?.detalhes.join("\n")}>
    <span className={cn("font-semibold", transito ? "text-primary" : "text-muted-foreground")}>{formatNum(transito?.qtd ?? 0)}</span>
    {transito && <span className="text-[10px] text-muted-foreground ml-1">({transito.notas} NF{transito.notas > 1 ? "s" : ""})</span>}
  </span>;
}

/** Assinatura do que é gravado de cada linha — compara com o último salvamento para não regravar sem mudança. */
function snapLinhas(ls: LinhaLote[]): string {
  return JSON.stringify(ls.map((l) => {
    const raw = (l.quantidade_contada ?? "").toString().replace(",", ".").trim();
    const q = raw === "" ? "" : String(Number(raw));
    return l.eh_nao_relacionado
      ? [true, (l.lote_manual_texto ?? "").trim(), l.data_validade_manual ?? null, q]
      : [false, l.lote ?? "", q];
  }));
}

const LinhaItem = memo(function LinhaItem({
  item, missao, lotesSist, linhasSalvas, isAdmin, mobile, onSaved, baixasAbertas, transito, transitoEstado,
}: {
  item: Item;
  missao: Missao;
  lotesSist: LoteSist[];
  linhasSalvas: any[];
  isAdmin: boolean;
  mobile?: boolean;
  onSaved: () => void;
  baixasAbertas?: BaixaAberta;
  transito?: TransitoMissao;
  transitoEstado?: string;
}) {
  // Endereço do WMS do código no almox da missão (código × lote × almox) para localizar o item na contagem.
  const wmsQ = useQuery({
    queryKey: ["missao-wms", missao.origem],
    queryFn: async () => {
      const { data } = await (supabase as any).rpc("wms_posicoes", { p_almox: missao.origem, p_codigos: null });
      const m = new Map<string, { ends: string[]; det: string[] }>();
      for (const p of (data ?? []) as { codigo_produto: string; lote: string; endereco: string; quantidade: number }[]) {
        const o = m.get(p.codigo_produto) ?? { ends: [], det: [] };
        if (!o.ends.includes(p.endereco)) o.ends.push(p.endereco);
        o.det.push(`${p.endereco} · lote ${p.lote || "(sem lote)"} · ${formatNum(Number(p.quantidade))}`);
        m.set(p.codigo_produto, o);
      }
      return m;
    },
    enabled: !!missao.origem,
    staleTime: 300_000,
  });
  const wms = wmsQ.data?.get(item.codigo_produto);
  const enderecoWms = wms ? <span className="mt-0.5 inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-900 dark:bg-amber-950/40 dark:text-amber-200" title={wms.det.join("\n")}><MapPin className="size-3" />{wms.ends.join(" · ")}</span> : null;
  // Semente inicial: se já tiver linhas salvas → usa; senão, cria uma linha vazia com sugestão FEFO
  // (primeiro lote com saldo > 0, ou o primeiro da lista, ou "não relacionado" se não houver lote algum).
  const buildSeed = (): LinhaLote[] => {
    if (linhasSalvas.length > 0) {
      const vistos = new Set<string>();
      return linhasSalvas
        .filter((r: any) => {
          if (r.eh_nao_relacionado) return true;
          const k = String(r.lote ?? "");
          if (vistos.has(k)) return false;
          vistos.add(k);
          return true;
        })
        .map((r: any) => ({
          id: r.id,
          key: r.id,
          lote: r.lote,
          lote_manual_texto: r.lote_manual_texto ?? "",
          data_validade_manual: r.data_validade_manual ?? null,
          eh_nao_relacionado: !!r.eh_nao_relacionado,
          quantidade_contada: String(r.quantidade_contada ?? ""),
          saldo_sistemico_lote: r.saldo_sistemico_lote != null ? Number(r.saldo_sistemico_lote) : null,
        }));
    }

    // Cada item da missão já representa UM lote específico (SKU + lote): a linha nasce com o próprio lote.
    if (item.lote) {
      const proprio = lotesSist.find((l) => l.lote === item.lote);
      return [{
        key: crypto.randomUUID(),
        lote: item.lote,
        eh_nao_relacionado: false,
        quantidade_contada: "",
        // Saldo congelado na geração da missão (quantidade_prevista); o estoque ao vivo só entra se não houver.
        saldo_sistemico_lote: item.quantidade_prevista != null ? Number(item.quantidade_prevista) : (proprio?.saldo ?? 0),
      }];
    }
    // Item legado sem lote definido: mantém a sugestão FEFO com seletor.
    const fefo = lotesSist.find((l) => l.saldo > 0) ?? lotesSist[0];
    if (fefo) {
      return [{
        key: crypto.randomUUID(),
        lote: fefo.lote || (item.lote ?? ""),
        eh_nao_relacionado: false,
        quantidade_contada: "",
        saldo_sistemico_lote: fefo.saldo,
      }];
    }
    return [{
      key: crypto.randomUUID(),
      lote: item.lote ?? "",
      eh_nao_relacionado: false,
      quantidade_contada: "",
      saldo_sistemico_lote: 0,
    }];
  };

  const [linhas, setLinhas] = useState<LinhaLote[]>(buildSeed);
  const [saving, setSaving] = useState(false);
  const [observacao, setObservacao] = useState(item.observacao ?? "");
  const dirtyRef = useRef(false);

  // ===== Salvamento automático =====
  // Cada alteração (quantidade, lote, lote manual, validade, observação) agenda o salvamento;
  // sair do campo ou Enter salva na hora. Linhas incompletas não são gravadas.
  type EstadoSalvamento = "idle" | "pendente" | "salvando" | "salvo" | "incompleto" | "erro";
  const [estadoSalvo, setEstadoSalvo] = useState<EstadoSalvamento>("idle");
  const versaoRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savingRef = useRef(false);
  const pendenteRef = useRef(false);
  const jaSalvouRef = useRef(false);
  const [snapInicial] = useState<string | null>(() => (linhasSalvas.length > 0 ? snapLinhas(buildSeed()) : null));
  const ultimoSnapRef = useRef<string | null>(snapInicial);
  const ultimaObsRef = useRef<string | null>((item.observacao ?? "").trim() || null);

  function agendarSalvamento(ms = 1000) {
    dirtyRef.current = true;
    versaoRef.current += 1;
    setEstadoSalvo("pendente");
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      void salvarRef.current(true);
    }, ms);
  }
  /** Antecipa um salvamento agendado (ao sair do campo). */
  function salvarAgora() {
    if (!timerRef.current) return;
    clearTimeout(timerRef.current);
    timerRef.current = null;
    void salvarRef.current(true);
  }

  function alterarObservacao(valor: string) {
    setObservacao(valor);
    agendarSalvamento(1200);
  }

  // Ressincroniza quando as linhas salvas chegam depois (fix do seed vazio) —
  // mas só se o usuário ainda não tocou nesta linha.
  const linhasSalvasKey = useMemo(
    () => linhasSalvas.map((r: any) => `${r.id}:${r.quantidade_contada}`).join("|"),
    [linhasSalvas],
  );
  useEffect(() => {
    // Depois do 1º salvamento local, o estado da tela é a fonte da verdade (evita perder o foco ao recarregar).
    if (dirtyRef.current || jaSalvouRef.current) return;
    if (linhasSalvas.length === 0) return;
    const seed = buildSeed();
    ultimoSnapRef.current = snapLinhas(seed);
    setLinhas(seed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linhasSalvasKey]);

  const totalSist = lotesSist.reduce((s, l) => s + (l.saldo || 0), 0);
  // Item com lote próprio: a linha é fixa nesse lote (sem seletor) e o "Sistema" é o saldo desse lote.
  const loteProprio = !!item.lote;
  const saldoProprio = loteProprio
    ? (item.quantidade_prevista != null
        ? Number(item.quantidade_prevista)
        : (lotesSist.find((l) => l.lote === item.lote)?.saldo ?? 0))
    : 0;
  const totalSistExibir = loteProprio ? saldoProprio : totalSist;
  const totalContado = linhas.reduce((s, l) => s + (Number(l.quantidade_contada.replace(",", ".")) || 0), 0);
  // "Total Sistema" (resumo do SKU) = soma do "Saldo Sistema" de cada linha do quadro.
  // Linha reconhecida → saldo do lote; linha manual (não relacionada) → 0 por definição.
  const totalSistemaLinhas = linhas.reduce((s, l) => {
    if (l.eh_nao_relacionado) return s;
    return s + saldoSistemaDoLote(l.lote, l.saldo_sistemico_lote);
  }, 0);
  // Motor de divergência agregado do SKU compara Total Contado × Total Sistema (faixa 95–105%).
  const sistemaParaDivergencia = totalSistemaLinhas;

  // Status por linha — vocabulário único (item 3 do spec).
  type StatusLinha = "PENDENTE" | "TOLERANCIA" | "DIV_NEG" | "DIV_POS" | "QUEBRA_FEFO";
  // Saldo do sistema CONGELADO no momento em que a missão foi gerada: na linha do próprio lote do item vale
  // a quantidade_prevista (foto do estoque na geração). O estoque ao vivo muda depois (vendas, ajustes,
  // reimportação) e nunca pode alterar o resultado de uma contagem já feita.
  function saldoSistemaDoLote(lote: string | null | undefined, salvo: number | null | undefined): number {
    if (item.lote && lote === item.lote && item.quantidade_prevista != null) return Number(item.quantidade_prevista);
    const live = lotesSist.find((x) => x.lote === lote);
    return live ? live.saldo : Number(salvo ?? 0);
  }
  function saldoDaLinha(l: LinhaLote): number {
    return saldoSistemaDoLote(l.lote, l.saldo_sistemico_lote);
  }
  function statusLinha(l: LinhaLote): StatusLinha {
    const q = Number((l.quantidade_contada ?? "").toString().replace(",", "."));
    if (l.eh_nao_relacionado) return q > 0 ? "QUEBRA_FEFO" : "PENDENTE";
    if (l.quantidade_contada === "" || Number.isNaN(q)) return "PENDENTE";
    const saldo = saldoDaLinha(l);
    if (saldo === 0) return q === 0 ? "TOLERANCIA" : "DIV_POS";
    const pct = (q / saldo) * 100;
    if (pct < 95) return "DIV_NEG";
    if (pct > 105) return "DIV_POS";
    return "TOLERANCIA";
  }
  const linhasAlerta = linhas.filter((l) => {
    const s = statusLinha(l);
    return s === "DIV_NEG" || s === "DIV_POS" || s === "QUEBRA_FEFO";
  });

  function addLinha() {
    dirtyRef.current = true;
    const usados = new Set(linhas.filter((l) => !l.eh_nao_relacionado).map((l) => l.lote));
    const prox = lotesSist.find((l) => !usados.has(l.lote));
    if (!prox) { toast.info("Todos os lotes deste SKU já foram adicionados"); return; }
    setLinhas([...linhas, { key: crypto.randomUUID(), lote: prox.lote, eh_nao_relacionado: false, quantidade_contada: "", saldo_sistemico_lote: prox.saldo }]);
    agendarSalvamento();
  }

  function addLinhaManual() {
    dirtyRef.current = true;
    setLinhas([...linhas, {
      key: crypto.randomUUID(),
      lote: null,
      lote_manual_texto: "",
      data_validade_manual: null,
      eh_nao_relacionado: true,
      quantidade_contada: "",
      saldo_sistemico_lote: 0,
    }]);
    agendarSalvamento();
  }
  function removerLinha(k: string) {
    setLinhas(linhas.filter((l) => l.key !== k));
    agendarSalvamento(300);
  }
  function alterarLote(k: string, valor: string) {
    dirtyRef.current = true;
    setLinhas(linhas.map((l) => {
      if (l.key !== k) return l;
      const s = lotesSist.find((x) => x.lote === valor);
      return { ...l, lote: valor, eh_nao_relacionado: false, saldo_sistemico_lote: s?.saldo ?? 0 };
    }));
    agendarSalvamento(300);
  }
  function alterarLoteManual(k: string, valor: string) {
    dirtyRef.current = true;
    setLinhas(linhas.map((l) => l.key === k ? { ...l, lote_manual_texto: valor } : l));
    agendarSalvamento(1200);
  }
  function alterarValidadeManual(k: string, valor: string | null) {
    dirtyRef.current = true;
    setLinhas(linhas.map((l) => l.key === k ? { ...l, data_validade_manual: valor } : l));
    agendarSalvamento(300);
  }
  function alterarQtd(k: string, valor: string) {
    dirtyRef.current = true;
    setLinhas(linhas.map((l) => l.key === k ? { ...l, quantidade_contada: valor } : l));
    agendarSalvamento(1000);
  }
  function onQtdKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (!timerRef.current) return;
    clearTimeout(timerRef.current);
    timerRef.current = null;
    void salvarRef.current(false);
  }

  function validarLinhas(): string | null {
    if (linhas.length === 0) return "Adicione ao menos uma linha de lote";
    for (const l of linhas) {
      const q = Number(l.quantidade_contada.replace(",", "."));
      if (l.quantidade_contada.trim() === "" || Number.isNaN(q) || q < 0) return "Informe a quantidade em todas as linhas";
      if (!l.eh_nao_relacionado && !l.lote) return "Selecione o lote em todas as linhas";
      if (l.eh_nao_relacionado && !(l.lote_manual_texto ?? "").trim()) return "Informe o código do lote manual";
    }
    // Sem lotes duplicados (ignorando não relacionado)
    const codigos = linhas.filter((l) => !l.eh_nao_relacionado).map((l) => l.lote);
    if (new Set(codigos).size !== codigos.length) return "Há lotes repetidos — junte as quantidades em uma única linha";
    return null;
  }

  /** Fila de salvamento: nunca grava duas vezes ao mesmo tempo; alterações feitas durante a gravação são salvas em seguida. */
  async function salvar(auto = false) {
    if (savingRef.current) { pendenteRef.current = true; return; }
    savingRef.current = true;
    const versao = versaoRef.current;
    try {
      await executarSalvamento(auto);
    } catch (e: any) {
      toast.error(e?.message ?? "Erro ao salvar a contagem");
      setEstadoSalvo("erro");
      setSaving(false);
    } finally {
      savingRef.current = false;
      if (pendenteRef.current || versaoRef.current !== versao) {
        pendenteRef.current = false;
        if (!timerRef.current) void salvarRef.current(true);
      } else {
        dirtyRef.current = false;
      }
    }
  }

  async function executarSalvamento(auto: boolean) {
    if (missao.status === "CANCELADA") {
      if (!auto) toast.error("Missão encerrada — não aceita novas contagens");
      setEstadoSalvo("idle");
      return;
    }
    const obsAtual = observacao.trim() || null;
    const snap = snapLinhas(linhas);
    const erro = validarLinhas();
    const linhasMudaram = snap !== ultimoSnapRef.current;

    // Linhas incompletas ou sem mudança: grava só a observação (se mudou).
    if (erro || !linhasMudaram) {
      if (erro && !auto) { toast.error(erro); sounds.error(); }
      if (obsAtual !== ultimaObsRef.current) {
        setEstadoSalvo("salvando");
        const { error: eObs } = await (supabase as any).from("missoes_itens")
          .update({ observacao: obsAtual }).eq("id", item.id);
        if (eObs) { toast.error(eObs.message); setEstadoSalvo("erro"); return; }
        ultimaObsRef.current = obsAtual;
        onSaved();
      }
      setEstadoSalvo(erro ? "incompleto" : "salvo");
      return;
    }

    const t0 = Date.now();
    setSaving(true);
    setEstadoSalvo("salvando");

    const userId = (await supabase.auth.getUser()).data.user?.id ?? "";

    // Substitui as linhas persistidas por essas
    await (supabase as any).from("itens_missao_lotes").delete().eq("item_missao_id", item.id);
    const payloadLinhas = linhas.map((l) => ({
      item_missao_id: item.id,
      lote: l.eh_nao_relacionado ? null : l.lote,
      lote_manual_texto: l.eh_nao_relacionado ? (l.lote_manual_texto ?? "").trim() : null,
      data_validade_manual: l.eh_nao_relacionado ? (l.data_validade_manual ?? null) : null,
      eh_nao_relacionado: l.eh_nao_relacionado,
      quantidade_contada: Number(l.quantidade_contada.replace(",", ".")),
      saldo_sistemico_lote: l.saldo_sistemico_lote ?? null,
      usuario: userId || null,
    }));
    const { error: eIns } = await (supabase as any).from("itens_missao_lotes").insert(payloadLinhas);
    if (eIns) { toast.error(eIns.message); sounds.error(); setSaving(false); setEstadoSalvo("erro"); return; }

    // === Análise nível SKU (agregado, faixa 95–105%) ===
    const { classe, percentual } = classificarFaixa(totalContado, sistemaParaDivergencia);

    // === Quebra de FEFO — SOMENTE de linhas de Lote Não Relacionado com qtd > 0 ===
    // Lotes reconhecidos com contagem ≠ saldo nunca disparam Quebra de FEFO;
    // são apenas Divergência de linha (visual) e entram na análise agregada.
    const detalhesQuebra: Array<{ lote: string | null; sistemico: number; contado: number; eh_nao_relacionado: boolean; percentual: number | null }> = [];
    let contadoNaoRelacionado = 0;
    for (const l of linhas) {
      if (!l.eh_nao_relacionado) continue;
      const q = Number(l.quantidade_contada.replace(",", "."));
      if (q > 0) {
        contadoNaoRelacionado += q;
        detalhesQuebra.push({
          lote: (l.lote_manual_texto ?? "").trim() || null,
          sistemico: 0, contado: q, eh_nao_relacionado: true, percentual: null,
        });
      }
    }
    const temQuebraFefo = contadoNaoRelacionado > 0;

    // status_item: QUEBRA_FEFO tem precedência; senão, pior linha; senão, faixa agregada.
    const temDivNeg = linhas.some((l) => statusLinha(l) === "DIV_NEG");
    const temDivPos = linhas.some((l) => statusLinha(l) === "DIV_POS");
    const status_item: string = temQuebraFefo
      ? "QUEBRA_FEFO"
      : temDivNeg ? "DIVERGENCIA_NEGATIVA"
      : temDivPos ? "DIVERGENCIA_POSITIVA"
      : classe;



    // Atualiza item da missão (mantém quantidade_contada agregada para compatibilidade)
    const { error: eUp } = await (supabase as any).from("missoes_itens")
      .update({ quantidade_contada: totalContado, status_item, observacao: observacao.trim() || null }).eq("id", item.id);
    if (eUp) { toast.error(eUp.message); sounds.error(); setSaving(false); setEstadoSalvo("erro"); return; }

    // === Persistência de derivados ===
    // Se OK/QUEBRA_FEFO → não vai pra recontagem; mas se QUEBRA_FEFO cria ocorrência.
    // Se DIVERGENCIA_* → vai pra recontagem (fila existente), como já era.

    // Limpa possível quebra_fefo/recontagem prévia deste item para evitar duplicação
    await (supabase as any).from("quebras_fefo").delete().eq("item_missao_id", item.id).eq("status", "PENDENTE");

    if (temQuebraFefo) {
      await (supabase as any).from("quebras_fefo").insert({
        missao_id: missao.id,
        item_missao_id: item.id,
        codigo_produto: item.codigo_produto,
        descricao: item.descricao ?? "",
        origem: missao.origem ?? "",
        id_local: missao.id_local ?? (lotesSist[0]?.id_local ?? ""),
        total_sistemico: totalSist,
        total_contado: totalContado,
        detalhes: detalhesQuebra,
        status: "PENDENTE",
        usuario: userId || null,
      });
    }

    // Recontagem — qualquer linha com Divergência (−/+) ou Quebra de FEFO entra na fila (margem Alta)
    const precisaRecontagem = linhasAlerta.length > 0;
    const primeiroLote = linhas.find((l) => !l.eh_nao_relacionado)?.lote ?? item.lote ?? "";
    const motivoRec = temQuebraFefo ? "Quebra de FEFO — margem Alta" : "Divergência de contagem — margem Alta";
    if (item.recontagem_origem_id) {
      const { data: origem } = await (supabase as any).from("recontagem")
        .select("*").eq("id", item.recontagem_origem_id).maybeSingle();
      if (origem) {
        if (!precisaRecontagem) {
          await aprovarRecontagem({ ...(origem as RecontagemRow), contagem: totalContado, acuracidade: percentual });
        } else {
          await (supabase as any).from("recontagem").update({
            contagem: totalContado, acuracidade: percentual, saldo_sistema: sistemaParaDivergencia,
            status: "PENDENTE_RECONTAGEM", motivo: motivoRec, usuario: userId,
          }).eq("id", origem.id);
        }
      }
    } else {
      const { data: recExistente } = await (supabase as any).from("recontagem")
        .select("id").eq("item_missao_id", item.id).maybeSingle();
      if (precisaRecontagem) {
        const recPayload = {
          missao_id: missao.id,
          item_missao_id: item.id,
          codigo_produto: item.codigo_produto,
          lote: primeiroLote,
          descricao: item.descricao ?? "",
          id_local: missao.id_local ?? (lotesSist[0]?.id_local ?? ""),
          origem: missao.origem ?? "",
          saldo_sistema: sistemaParaDivergencia,
          contagem: totalContado,
          acuracidade: percentual,
          motivo: motivoRec,
          status: "PENDENTE_RECONTAGEM",
          usuario: userId,
        };
        if (recExistente) await (supabase as any).from("recontagem").update(recPayload).eq("id", recExistente.id);
        else await (supabase as any).from("recontagem").insert(recPayload);
      } else if (recExistente) {
        await (supabase as any).from("recontagem").update({
          status: "APROVADO", aprovado_por: userId, aprovado_em: new Date().toISOString(),
          contagem: totalContado, acuracidade: percentual,
        }).eq("id", recExistente.id);
      }
    }

    // Transições de status da missão
    if (missao.status === "PLANEJADA") {
      await (supabase as any).from("missoes").update({
        status: "EM_ANDAMENTO",
        responsavel_id: missao.responsavel_id ?? userId,
      }).eq("id", missao.id);
    }
    const { data: todosItens } = await (supabase as any).from("missoes_itens")
      .select("id, status_item").eq("missao_id", missao.id);
    const restantes = (todosItens ?? []).filter(
      (r: any) => !r.status_item || !CONCLUIDO_STATUSES.includes(r.status_item),
    );
    if (restantes.length === 0) {
      await (supabase as any).from("missoes").update({ status: "CONCLUIDA" }).eq("id", missao.id);
    }

    // === Auditoria detalhada por lote ===
    await (supabase as any).from("auditoria").insert({
      entidade: "missoes_itens",
      entidade_id: item.id,
      acao: "CONTAGEM_MISSAO",
      usuario: userId || null,
      dados_depois: {
        missao_id: missao.id,
        codigo_produto: item.codigo_produto,
        total_contado: totalContado,
        total_sistema: sistemaParaDivergencia,
        percentual,
        resultado: status_item,
        tempo_conferencia_s: Math.round((Date.now() - t0) / 1000),
        linhas: linhas.map((l) => {
          const q = Number(l.quantidade_contada.replace(",", "."));
          const saldo = l.eh_nao_relacionado ? 0 : saldoDaLinha(l);
          return {
            lote: l.eh_nao_relacionado ? (l.lote_manual_texto ?? "").trim() : l.lote,
            lote_manual: l.eh_nao_relacionado,
            quantidade_informada: q,
            quantidade_sistemica: saldo,
            percentual: l.eh_nao_relacionado || saldo === 0 ? null : Math.round((q / saldo) * 1000) / 10,
            resultado: statusLinha(l),
          };
        }),
      },
      observacao: `Contagem da missão ${missao.titulo} — ${status_item}`,
    });

    // Feedback: som de alerta apenas em divergência ou quebra de FEFO
    if (precisaRecontagem) {
      const msg = temQuebraFefo
        ? "Quebra de FEFO — enviado para recontagem"
        : "Divergência — enviado para recontagem";
      toast.warning(msg);
      sounds.divergente();
    } else {
      toast.success("Dentro da Tolerância");
      sounds.success();
    }

    setSaving(false);
    ultimoSnapRef.current = snap;
    ultimaObsRef.current = obsAtual;
    jaSalvouRef.current = true;
    setEstadoSalvo("salvo");
    onSaved();
  }
  const salvarRef = useRef(salvar);
  salvarRef.current = salvar;
  // Ao sair da tela (ou o item sair do filtro) com algo agendado, grava antes de desmontar.
  useEffect(() => () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
      void salvarRef.current(true);
    }
  }, []);

  const indicadorSalvamento = (() => {
    const base = "inline-flex items-center gap-1 text-[10px] whitespace-nowrap";
    if (saving || estadoSalvo === "salvando")
      return <span className={cn(base, "text-muted-foreground")}><Loader2 className="size-3 animate-spin" /> Salvando…</span>;
    if (estadoSalvo === "pendente") return <span className={cn(base, "text-muted-foreground")}>Salvando em instantes…</span>;
    if (estadoSalvo === "salvo") return <span className={cn(base, "text-success")}><Check className="size-3" /> Salvo</span>;
    if (estadoSalvo === "incompleto") return <span className={cn(base, "text-warning-foreground")}>Preencha para salvar</span>;
    if (estadoSalvo === "erro") return <span className={cn(base, "text-destructive")}>Não salvou — tente de novo</span>;
    return null;
  })();

  // Status consolidado do SKU (após salvar)
  const concluido = !!item.status_item && CONCLUIDO_STATUSES.includes(item.status_item);
  const pctSku = concluido
    ? classificarFaixa(Number(item.quantidade_contada ?? 0), sistemaParaDivergencia).percentual
    : null;
  const cor = acuracidadeColor(pctSku);
  const skuAcuradoExato = pctSku != null && Math.abs(pctSku - 100) < 0.01;
  const badge = !concluido
    ? "bg-muted text-muted-foreground"
    : item.status_item === "QUEBRA_FEFO"
      ? "bg-warning/25 text-warning-foreground"
      : item.status_item === "OK" || item.status_item === "CONTADO"
        ? (skuAcuradoExato ? "bg-success/15 text-success" : "bg-warning/20 text-warning-foreground")
        : `${cor.bg} ${cor.text}`;
  const badgeLabel =
    !concluido ? "Pendente"
    : item.status_item === "QUEBRA_FEFO" ? "Quebra de FEFO"
    : item.status_item === "OK" || item.status_item === "CONTADO"
      ? (skuAcuradoExato ? "Acurado" : "Acurado com Tolerância")
    : item.status_item === "DIVERGENCIA_NEGATIVA" || item.status_item === "DIVERGENCIA_POSITIVA" || item.status_item === "DIVERGENTE"
      ? "Divergente"
    : statusLabel(item.status_item!).label;


  // opções de lote no dropdown: todos os lotes sistêmicos do SKU (mesmo com saldo 0)
  const opcoesLote = lotesSist;


  const unidade = (lotesSist[0]?.unidade ?? "UN").toUpperCase();
  const destacar = unidade === "KG" || unidade === "LT" || unidade === "L";
  const unidadeBadgeClass = destacar
    ? "bg-warning/40 text-warning-foreground border-warning/60"
    : "bg-muted text-muted-foreground border-border";

  // ===== Layout mobile: card empilhado por item =====
  if (mobile) {
    return (
      <div className={cn("p-3 space-y-2.5", destacar && "bg-warning/10")}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-xs font-semibold">{item.codigo_produto}</span>
              <span className={cn("inline-flex items-center rounded border px-1.5 py-0 text-[10px] font-bold uppercase", unidadeBadgeClass)}>
                {unidade}
              </span>
            </div>
            <div className="text-sm font-medium leading-snug mt-0.5">{item.descricao}</div>
            {enderecoWms}
            <div className="mt-1 text-[11px] text-muted-foreground">
              Estoque em trânsito: <TransitoInfo transito={transito} estado={transitoEstado} />
            </div>
            {baixasAbertas && (
              <div className="mt-1 text-[11px] text-warning">
                Baixa em aprovação: <BaixasAbertasInfo b={baixasAbertas} inline />
              </div>
            )}
          </div>
          {isAdmin && (
            <div className="shrink-0 text-right">
              <div className="text-[10px] uppercase text-muted-foreground">Sistema</div>
              <div className="text-sm font-semibold tabular-nums">{formatNum(totalSistExibir)}</div>
              {!loteProprio && opcoesLote.length > 0 && (
                <div className="text-[10px] text-muted-foreground">{opcoesLote.length} lote(s)</div>
              )}
            </div>
          )}
        </div>

        {linhas.map((l) => (
          <div key={l.key} className="rounded-md border bg-muted/20 p-2 space-y-2">
            {l.eh_nao_relacionado ? (
              <>
                <Input
                  type="text"
                  className="h-9 text-xs font-mono"
                  value={l.lote_manual_texto ?? ""}
                  onChange={(e) => alterarLoteManual(l.key, e.target.value)}
                  onBlur={salvarAgora}
                  placeholder="Lote físico (manual)…"
                />
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      type="button" variant="outline" size="sm"
                      className={cn("h-8 justify-start text-xs font-normal gap-1.5",
                        !l.data_validade_manual && "text-muted-foreground")}
                    >
                      <CalendarIcon className="size-3.5" />
                      {l.data_validade_manual
                        ? format(parseISO(l.data_validade_manual), "dd/MM/yyyy")
                        : "Validade"}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      mode="single"
                      selected={l.data_validade_manual ? parseISO(l.data_validade_manual) : undefined}
                      onSelect={(d) => alterarValidadeManual(l.key, d ? format(d, "yyyy-MM-dd") : null)}
                      className="p-3 pointer-events-auto"
                    />
                  </PopoverContent>
                </Popover>
              </>
            ) : loteProprio ? (
              <div className="h-9 flex items-center rounded-md border bg-muted/40 px-3 font-mono text-xs" title="Lote desta linha">{l.lote || "(sem lote)"}</div>
            ) : (
              <Select value={l.lote ?? ""} onValueChange={(v) => alterarLote(l.key, v)}>
                <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Lote…" /></SelectTrigger>
                <SelectContent>
                  {opcoesLote.length === 0 && (
                    <div className="px-2 py-1.5 text-xs text-muted-foreground">
                      Nenhum lote no sistema para este SKU
                    </div>
                  )}
                  {opcoesLote
                    .filter((o) => o.lote === l.lote || !linhas.some((x) => !x.eh_nao_relacionado && x.key !== l.key && x.lote === o.lote))
                    .map((o) => (
                      <SelectItem key={o.lote} value={o.lote} className="text-xs">
                        <span className="font-mono">{o.lote || "(sem lote)"}</span>
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            )}
            <div className="flex items-center gap-2">
              <Input
                type="number" inputMode="decimal" step="0.001" min="0"
                className="h-9 w-24 tabular-nums text-sm"
                value={l.quantidade_contada}
                onChange={(e) => alterarQtd(l.key, e.target.value)}
                onKeyDown={onQtdKeyDown}
                onBlur={salvarAgora}
                placeholder="0"
              />
              {(() => {
                const saldo = l.eh_nao_relacionado ? null : saldoSistemaDoLote(l.lote, l.saldo_sistemico_lote);
                const st = statusLinha(l);
                const stClass =
                  st === "TOLERANCIA" ? "bg-success/15 text-success" :
                  st === "DIV_NEG" || st === "DIV_POS" ? "bg-destructive/15 text-destructive" :
                  st === "QUEBRA_FEFO" ? "bg-warning/25 text-warning-foreground" :
                  "bg-muted text-muted-foreground";
                const stLabel =
                  st === "TOLERANCIA" ? "Tolerância" :
                  st === "DIV_NEG" ? "Div. (−)" :
                  st === "DIV_POS" ? "Div. (+)" :
                  st === "QUEBRA_FEFO" ? "Quebra de FEFO" :
                  "Pendente";
                return (
                  <>
                    {isAdmin && saldo != null && (
                      <span className="text-[10px] text-muted-foreground tabular-nums whitespace-nowrap">
                        Saldo: <span className="font-semibold text-foreground">{formatNum(saldo)}</span>
                      </span>
                    )}
                    <span className={cn("inline-flex px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase whitespace-nowrap", stClass)}>
                      {stLabel}
                    </span>
                  </>
                );
              })()}
              <Button
                type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0 ml-auto"
                onClick={() => removerLinha(l.key)} disabled={linhas.length === 1}
                title="Remover linha"
              >
                <Trash2 className="size-3.5" />
              </Button>
            </div>
          </div>
        ))}

        <div className="flex flex-wrap gap-1.5">
          {!loteProprio && (
            <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={addLinha}>
              <Plus className="size-3 mr-1" /> Adicionar lote
            </Button>
          )}
          <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={addLinhaManual}>
            <Plus className="size-3 mr-1" /> Lote manual
          </Button>
        </div>

        <div className="text-xs text-muted-foreground">
          Total contado: <span className="tabular-nums font-semibold">{formatNum(totalContado)}</span>
          {isAdmin && (
            <>
              {" · "}Total Sistema: <span className="tabular-nums font-semibold">{formatNum(totalSistemaLinhas)}</span>
            </>
          )}
        </div>

        <Input
          value={observacao}
          onChange={(e) => alterarObservacao(e.target.value)}
          onBlur={salvarAgora}
          placeholder="Observação desta linha (opcional)…"
          className="h-9 text-xs"
        />

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className={`inline-flex px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${badge}`}>
            {badgeLabel}
          </span>
          {indicadorSalvamento}
        </div>
      </div>
    );
  }

  return (
    <TableRow className={destacar ? "bg-warning/10 hover:bg-warning/15" : undefined}>
      <TableCell className="font-mono text-xs align-top">
        <div className="flex items-center gap-1.5">
          <span>{item.codigo_produto}</span>
          <span className={cn("inline-flex items-center rounded border px-1.5 py-0 text-[10px] font-bold uppercase", unidadeBadgeClass)}>
            {unidade}
          </span>
        </div>
      </TableCell>
      <TableCell className="max-w-xs align-top"><div className="truncate">{item.descricao}</div>{enderecoWms}</TableCell>
      <TableCell className="text-right tabular-nums align-top"><TransitoInfo transito={transito} estado={transitoEstado} /></TableCell>
      <TableCell className="text-right tabular-nums align-top"><BaixasAbertasInfo b={baixasAbertas} /></TableCell>
      {isAdmin && (
        <TableCell className="text-right tabular-nums align-top">
          <div>{formatNum(totalSistExibir)}</div>
          {!loteProprio && opcoesLote.length > 0 && (
            <div className="text-[10px] text-muted-foreground">{opcoesLote.length} lote(s)</div>
          )}
        </TableCell>
      )}
      <TableCell className="align-top">
        <div className="space-y-1.5">
          {linhas.map((l) => (
            <div key={l.key} className="flex flex-wrap items-center gap-1.5">
              {l.eh_nao_relacionado ? (
                <>
                  <Input
                    type="text"
                    className="h-8 text-xs flex-1 min-w-[140px] font-mono"
                    value={l.lote_manual_texto ?? ""}
                    onChange={(e) => alterarLoteManual(l.key, e.target.value)}
                  onBlur={salvarAgora}
                    placeholder="Lote físico (manual)…"
                  />
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        type="button" variant="outline" size="sm"
                        className={cn("h-8 justify-start text-xs font-normal gap-1.5",
                          !l.data_validade_manual && "text-muted-foreground")}
                      >
                        <CalendarIcon className="size-3.5" />
                        {l.data_validade_manual
                          ? format(parseISO(l.data_validade_manual), "dd/MM/yyyy")
                          : "Validade"}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="single"
                        selected={l.data_validade_manual ? parseISO(l.data_validade_manual) : undefined}
                        onSelect={(d) => alterarValidadeManual(l.key, d ? format(d, "yyyy-MM-dd") : null)}
                        className="p-3 pointer-events-auto"
                      />
                    </PopoverContent>
                  </Popover>
                </>
              ) : loteProprio ? (
                <div className="h-8 flex-1 min-w-[160px] flex items-center rounded-md border bg-muted/40 px-2.5 font-mono text-xs" title="Lote desta linha">{l.lote || "(sem lote)"}</div>
              ) : (
                <Select
                  value={l.lote ?? ""}
                  onValueChange={(v) => alterarLote(l.key, v)}
                >
                  <SelectTrigger className="h-8 text-xs flex-1 min-w-[160px]"><SelectValue placeholder="Lote…" /></SelectTrigger>
                  <SelectContent>
                    {opcoesLote.length === 0 && (
                      <div className="px-2 py-1.5 text-xs text-muted-foreground">
                        Nenhum lote no sistema para este SKU
                      </div>
                    )}
                    {opcoesLote
                      .filter((o) => o.lote === l.lote || !linhas.some((x) => !x.eh_nao_relacionado && x.key !== l.key && x.lote === o.lote))
                      .map((o) => (
                
                      <SelectItem key={o.lote} value={o.lote} className="text-xs">
                        <span className="font-mono">{o.lote || "(sem lote)"}</span>
                      </SelectItem>
                    ))}

                  </SelectContent>
                </Select>
              )}
              <Input
                type="number" inputMode="decimal" step="0.001" min="0"
                className="h-8 w-24 tabular-nums text-xs"
                value={l.quantidade_contada}
                onChange={(e) => alterarQtd(l.key, e.target.value)}
                onKeyDown={onQtdKeyDown}
                onBlur={salvarAgora}
                placeholder="0"
                title="Salva automaticamente"
              />
              {(() => {
                const saldo = l.eh_nao_relacionado ? null : saldoSistemaDoLote(l.lote, l.saldo_sistemico_lote);
                const st = statusLinha(l);
                const stClass =
                  st === "TOLERANCIA" ? "bg-success/15 text-success" :
                  st === "DIV_NEG" || st === "DIV_POS" ? "bg-destructive/15 text-destructive" :
                  st === "QUEBRA_FEFO" ? "bg-warning/25 text-warning-foreground" :
                  "bg-muted text-muted-foreground";
                const stLabel =
                  st === "TOLERANCIA" ? "Dentro da Tolerância" :
                  st === "DIV_NEG" ? "Divergência (−)" :
                  st === "DIV_POS" ? "Divergência (+)" :
                  st === "QUEBRA_FEFO" ? "Quebra de FEFO" :
                  "Pendente";

                return (
                  <>
                    {isAdmin && (
                      <span className="text-[10px] text-muted-foreground tabular-nums whitespace-nowrap">
                        Saldo Sistema: <span className="font-semibold text-foreground">{saldo == null ? "—" : formatNum(saldo)}</span>
                      </span>
                    )}
                    <span className={cn("inline-flex px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase whitespace-nowrap", stClass)}>
                      {stLabel}
                    </span>
                  </>
                );

              })()}
              <Button
                type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0"
                onClick={() => removerLinha(l.key)} disabled={linhas.length === 1}
                title="Remover linha"
              >
                <Trash2 className="size-3.5" />
              </Button>
            </div>
          ))}
          <div className="flex flex-wrap gap-1">
            {!loteProprio && (
              <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={addLinha}>
                <Plus className="size-3 mr-1" /> Adicionar lote
              </Button>
            )}
            <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={addLinhaManual}>
              <Plus className="size-3 mr-1" /> Adicionar lote manual
            </Button>
          </div>
          <div className="text-[10px] text-muted-foreground">
            Total contado: <span className="tabular-nums font-semibold">{formatNum(totalContado)}</span>
            {isAdmin && (
              <>
                {" · "}Total Sistema: <span className="tabular-nums font-semibold">{formatNum(totalSistemaLinhas)}</span>
                {!loteProprio && totalSistemaLinhas !== totalSist && (
                  <span className="text-muted-foreground/70"> (SKU total: {formatNum(totalSist)})</span>
                )}
              </>
            )}
          </div>
          <Input
            value={observacao}
            onChange={(e) => alterarObservacao(e.target.value)}
          onBlur={salvarAgora}
            placeholder="Observação desta linha (opcional)…"
            className="h-8 text-xs"
          />

        </div>
      </TableCell>
      <TableCell className="align-top">
        <div className="flex flex-col items-start gap-1">
          <span className={`inline-flex px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${badge}`}>
            {badgeLabel}
          </span>
          {indicadorSalvamento}
        </div>
      </TableCell>
    </TableRow>
  );
});
