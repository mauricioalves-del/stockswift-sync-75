import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  LayoutDashboard, ClipboardList, ScanLine, RotateCcw, FileBarChart2,
  Users as UsersIcon, ScrollText, Settings as SettingsIcon, LogOut, Menu, X,
  Sun, Moon, Wifi, WifiOff, RefreshCw, Layers, FolderTree, Package, BarChart3,
  Leaf, ChevronDown, ChevronRight, PackageMinus, Target, TrendingUp, Warehouse, Mail,
  Compass, Sparkles, Settings2, Boxes, Truck, AlertTriangle, PanelLeftClose, PanelLeftOpen,
  Factory, GitCompareArrows, CalendarClock, Bell, ArrowRightLeft, CalendarCheck, PackageX, Tags,
  PackageCheck, Hourglass, Gem, SearchCheck, Store, FileSpreadsheet,
 TrendingDown,
 ReceiptText,
 SlidersHorizontal, UserPlus, Orbit, Scale, ListChecks, Gauge, Upload, ClipboardCheck, MapPin, PartyPopper, Wrench, BrainCircuit, ShieldCheck } from "lucide-react";
import oncaIcono from "@/assets/onca-icono.png";
import { supabase } from "@/integrations/supabase/client";
import { useRole } from "@/hooks/useRole";
import { usePermissions } from "@/hooks/usePermissions";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { useTheme } from "@/hooks/useTheme";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { listPendingCounts } from "@/lib/idb";
import { syncPendingCounts } from "@/lib/sync";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MobileBottomNav } from "@/components/app/MobileBottomNav";

type Access = "any" | "write" | "admin" | "gestor" | "somenteAdmin";
type NavItem = { to: string; label: string; icon: React.ComponentType<{ className?: string }>; role: Access };
type NavSubGroup = { id: string; label: string; items: NavItem[] };
type NavGroup = { id: string; label: string; icon: React.ComponentType<{ className?: string }>; items: (NavItem | NavSubGroup)[]; role?: Access };

const NAV: (NavItem | NavGroup)[] = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, role: "any" } as NavItem,
  {
    id: "inventario", label: "Inventário", icon: Package, role: "any",
    items: [
      // Módulos do antigo pilar Atlas (solicitação de 13/11/2026), na ordem pedida:
      { to: "/atlas/inicio", label: "Início", icon: Orbit, role: "any" },
      { to: "/atlas/acuracia-ponderada", label: "Resultado de Inventário", icon: Scale, role: "any" },
      { to: "/atlas/painel", label: "Contagem Cíclica Fabril", icon: LayoutDashboard, role: "any" },
      { to: "/inventario-geral", label: "Contagem de Inventário", icon: ClipboardCheck, role: "any" },
      { to: "/missoes", label: "Contagem Cíclica Lojas", icon: Target, role: "admin" },
      { to: "/atlas/mapeamento-passivos", label: "Mapeamento de Passivos", icon: AlertTriangle, role: "any" },
      // Ocultados do menu (solicitação de 13/11/2026) — rotas preservadas:
      // { to: "/contar", label: "Contagem", icon: ClipboardList, role: "write" },
      // { to: "/scanner", label: "Scanner", icon: ScanLine, role: "write" },
      // { to: "/recontagem", label: "Recontagem", icon: RotateCcw, role: "write" },
      // { to: "/quebras-fefo", label: "Quebras de FEFO", icon: AlertTriangle, role: "write" },
    ],
  },
  {
    id: "suprimentos", label: "Suprimentos", icon: Truck, role: "any",
    items: [
      { to: "/suprimentos/dashboard", label: "Dashboard Suprimentos", icon: LayoutDashboard, role: "any" },
      { to: "/suprimentos/estoque", label: "Posição de Estoque", icon: Boxes, role: "any" },
      { to: "/suprimentos/fefo", label: "Controle FEFO", icon: ArrowRightLeft, role: "any" },
      { to: "/suprimentos/requisicoes", label: "Requisições", icon: ClipboardList, role: "write" },
      // Ocultados do menu (solicitação de 14/10/2026) — rotas preservadas:
      // { to: "/abastecimento/planejamento", label: "Abastecimento", icon: Compass, role: "write" },
      // { to: "/abastecimento/demandas", label: "Demandas Extras", icon: Sparkles, role: "write" },
      { to: "/producao/confirmacao-recebimento", label: "Confirmação de Recebimento", icon: PackageCheck, role: "any" },
      { to: "/suprimentos/farol-recebimento", label: "Farol de Recebimento Pendente", icon: Truck, role: "any" },
      { to: "/suprimentos/notas-pendentes", label: "Notas Pendentes (recebimento e faturamento)", icon: ClipboardList, role: "any" },
      { to: "/suprimentos/imobilizados", label: "Imobilizados (máquinas e equipamentos)", icon: Wrench, role: "any" },
      { to: "/wms", label: "Endereçamento WMS", icon: MapPin, role: "any" },
    ],
  },
  {
    id: "abastecimento", label: "Abastecimento", icon: Store, role: "gestor",
    items: [
      { to: "/abastecimento/dashboard", label: "Dashboard de Disponibilidade", icon: LayoutDashboard, role: "gestor" },
      { to: "/abastecimento/estoque", label: "Visão Geral de Estoque", icon: Boxes, role: "gestor" },
      { to: "/abastecimento/reposicao", label: "Reposição de Lojas", icon: Store, role: "gestor" },
      { to: "/abastecimento/pedidos", label: "Pedidos", icon: ClipboardList, role: "gestor" },
      { to: "/abastecimento/validacao", label: "Validação do Gestor", icon: Tags, role: "gestor" },
      {
        id: "abastecimento-parametros", label: "Parâmetros",
        items: [
          { to: "/abastecimento/portfolio", label: "Portfólio e Classificação", icon: Tags, role: "gestor" },
          { to: "/abastecimento/caixaria", label: "Caixaria e Exposição", icon: Boxes, role: "gestor" },
          { to: "/abastecimento/cobertura", label: "Cobertura e parâmetros", icon: SlidersHorizontal, role: "gestor" },
          // Ocultados do menu (solicitação de 22/10/2026) — rotas preservadas:
          // { to: "/abastecimento/carga", label: "Carga de dados", icon: FileSpreadsheet, role: "admin" },
          // { to: "/abastecimento/faturamento", label: "Carga de faturamento", icon: ReceiptText, role: "admin" },
//          { to: "/abastecimento/consumo", label: "Importar Consumo", icon: TrendingUp, role: "write" },
          // { to: "/config/sazonalidade", label: "Sazonalidade", icon: Sparkles, role: "admin" },
        ],
      },
    ],
  },
  {
    // Pilar Ativação (08/12/2026): abastecimento dos eventos de ativação nos almox rotativos, por perfil P/M/G.
    id: "ativacao", label: "Ativação", icon: PartyPopper, role: "any",
    items: [
      { to: "/ativacao", label: "Eventos e Pedidos", icon: PartyPopper, role: "any" },
      { to: "/ativacao/perfis", label: "Perfis de Abastecimento", icon: Tags, role: "gestor" },
    ],
  },
  {
    id: "producao", label: "Produção", icon: Factory, role: "any",
    items: [
      { to: "/abastecimento/projecao-cd", label: "PCP · Projeção e Plano", icon: TrendingDown, role: "gestor" },
      { to: "/producao/pcp", label: "Análise de Ruptura", icon: Factory, role: "any" },
      { to: "/producao/solicitacao-materiais", label: "Solicitação de Materiais", icon: ClipboardList, role: "write" },
      { to: "/producao/indicador", label: "Indicador de Produção", icon: Gauge, role: "any" },
      { to: "/producao/dispersao", label: "Dispersão de Lote", icon: GitCompareArrows, role: "any" },
      { to: "/producao/testes-industriais", label: "Testes Industriais", icon: Factory, role: "any" },

      { to: "/producao/auditoria-ft", label: "Auditoria de Ficha Técnica", icon: ClipboardList, role: "write" },
    ],
  },
  {
    id: "shelf-life", label: "Shelf Life", icon: CalendarClock, role: "gestor",
    items: [
      { to: "/shelf-life/risco", label: "Mapeamento de Risco", icon: AlertTriangle, role: "gestor" },
      { to: "/shelf-life/precos", label: "Cadastro de Preço", icon: Target, role: "gestor" },
      { to: "/shelf-life/premium", label: "Dashboard Premium", icon: Gem, role: "gestor" },
      { to: "/shelf-life/doi", label: "Cadastro de DOI", icon: Hourglass, role: "gestor" },
      { to: "/shelf-life/acoes", label: "Ações de Lote", icon: Target, role: "gestor" },
      { to: "/shelf-life/farol", label: "Farol de Shelf", icon: BarChart3, role: "gestor" },
      { to: "/shelf-life/varejo", label: "Controle Shelf Varejo", icon: ShieldCheck, role: "gestor" },
      { to: "/shelf-life/dashboard", label: "Dashboard Shelf Life", icon: BarChart3, role: "gestor" },
    ],
  },
  {
    id: "obsoletos", label: "Obsoletos", icon: PackageX, role: "gestor",
    items: [
      { to: "/suprimentos/risco-obsoletos", label: "Risco Obsoletos", icon: PackageX, role: "any" },
      { to: "/obsoletos/risco", label: "Mapeamento de Risco", icon: AlertTriangle, role: "gestor" },
      { to: "/obsoletos/acoes", label: "Ações de Obsoletos", icon: Target, role: "gestor" },
      { to: "/obsoletos/dashboard", label: "Dashboard de Recuperação", icon: BarChart3, role: "gestor" },
    ],
  },
  {
    id: "logistica", label: "Controle Logístico", icon: Truck, role: "somenteAdmin",
    items: [
      // Oculto para todos, exceto Administrador (ignora a matriz de permissões).
      { to: "/logistica", label: "Painel Logístico", icon: Truck, role: "somenteAdmin" },
      { to: "/logistica/cotacoes", label: "Cotações", icon: ListChecks, role: "somenteAdmin" },
      { to: "/logistica/lotes", label: "Cotação em lote", icon: FileSpreadsheet, role: "somenteAdmin" },
      { to: "/logistica/ordens", label: "Follow-up de entregas", icon: Gauge, role: "somenteAdmin" },
      { to: "/logistica/prestador", label: "Portal do prestador", icon: Upload, role: "somenteAdmin" },
      { to: "/logistica/cadastros", label: "Cadastros de transporte", icon: SlidersHorizontal, role: "somenteAdmin" },
    ],
  },
  {
    id: "gestao", label: "Gestão", icon: TrendingUp, role: "any",
    items: [
      { to: "/gestao/minhas-tarefas", label: "Minhas Tarefas", icon: ClipboardList, role: "any" },
      { to: "/ia-controle", label: "IA de Controle", icon: BrainCircuit, role: "somenteAdmin" },
      { to: "/gestao/planejamento", label: "Planejamento", icon: Target, role: "write" },
      { to: "/gestao/modelos-checklist", label: "Modelos de Checklist", icon: FolderTree, role: "write" },
      { to: "/gestao/plano-integracao", label: "Plano de Integração", icon: UserPlus, role: "any" },
      { to: "/baixas", label: "Baixas Operacionais", icon: PackageMinus, role: "write" },
      { to: "/abc", label: "Classificação ABC", icon: BarChart3, role: "admin" },
    ],
  },
  {
    id: "relatorios", label: "Relatórios", icon: BarChart3, role: "any",
    items: [
      { to: "/dashboard", label: "Dashboard Executivo", icon: LayoutDashboard, role: "any" },
      { to: "/fechamento-mensal", label: "Fechamento Mensal", icon: CalendarCheck, role: "any" },
      { to: "/relatorios", label: "Relatório de Inventário", icon: FileBarChart2, role: "any" },
      { to: "/relatorios/pacote-baixas", label: "Pacote de Baixas", icon: PackageMinus, role: "any" },
      { to: "/atlas/mbr", label: "MBR", icon: FileBarChart2, role: "any" },
    ],
  },
  // { to: "/emails", label: "Cadastro de E-mails", icon: Mail, role: "admin" } as NavItem,
  {
    id: "configuracoes", label: "Configurações", icon: SettingsIcon, role: "admin",
    items: [
      // Antigo pilar Cadastro (solicitação de 13/11/2026):
      {
        id: "cadastro", label: "Cadastro",
        items: [
          { to: "/origens", label: "Almox", icon: Warehouse, role: "write" },
          { to: "/motivos-baixa", label: "Motivos de Baixa", icon: PackageMinus, role: "write" },
          { to: "/contextos-baixa", label: "Áreas e Operações de Baixa", icon: Tags, role: "write" },
          { to: "/emails", label: "E-mails", icon: Mail, role: "admin" },
          { to: "/importar", label: "Sincronização de Estoque", icon: RefreshCw, role: "write" },
          { to: "/custo-contabil", label: "Investigação de Custo", icon: SearchCheck, role: "write" },
          { to: "/importar-familias", label: "Importador de Famílias", icon: Leaf, role: "write" },
          { to: "/grupos", label: "Importador de Grupos", icon: Layers, role: "write" },
          { to: "/categorias", label: "Cadastro de Categoria", icon: Tags, role: "write" },
        ],
      },
      { to: "/config", label: "Configurações", icon: SettingsIcon, role: "admin" },
      { to: "/logs", label: "Auditoria", icon: ScrollText, role: "admin" },
      { to: "/usuarios", label: "Usuários", icon: UsersIcon, role: "admin" },
    ],
  },
];

function isGroup(n: NavItem | NavGroup): n is NavGroup { return (n as NavGroup).items !== undefined; }
function isSubGroup(i: NavItem | NavSubGroup): i is NavSubGroup { return (i as NavSubGroup).items !== undefined; }
const subTemAtivo = (i: NavItem | NavSubGroup, pathname: string) => isSubGroup(i) ? i.items.some((x) => pathname.startsWith(x.to)) : pathname.startsWith(i.to);
// Todos os destinos do menu: um item só fica destacado se nenhum outro mais específico também casar com a página.
const TODOS_DESTINOS: string[] = NAV.flatMap((n) => (isGroup(n) ? n.items.flatMap((i) => (isSubGroup(i) ? i.items.map((x) => x.to) : [i.to])) : [n.to]));
const casa = (to: string, pathname: string) => pathname === to || (to !== "/dashboard" && pathname.startsWith(to + "/"));
const itemAtivo = (to: string, pathname: string) => casa(to, pathname) && !TODOS_DESTINOS.some((o) => o.length > to.length && o.startsWith(to + "/") && casa(o, pathname));
const subPodeVer = (i: NavItem | NavSubGroup, canSee: (x: NavItem) => boolean) => isSubGroup(i) ? i.items.some(canSee) : canSee(i);

const PORTAL_PARCEIRO = "/logistica/prestador";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { role, isAdmin, canWrite, loading: roleCarregando } = useRole();
  const perms = usePermissions();
  const isCoord = role === "COORDENADOR_CONTROLE";
  const navigate = useNavigate();

  const approvalQ = useQuery({
    queryKey: ["me-approval"],
    queryFn: async () => {
      const uid = (await supabase.auth.getUser()).data.user?.id;
      if (!uid) return { aprovado: true, email: "" };
      const { data } = await (supabase as any).from("profiles").select("aprovado, email, nome").eq("id", uid).maybeSingle();
      return { aprovado: data?.aprovado !== false, email: data?.email ?? "", nome: data?.nome ?? "" };
    },
    refetchInterval: 5 * 60_000,
  });

  const online = useOnlineStatus();
  const { isDark, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem("magio.sidebar.collapsed") === "1";
  });
  useEffect(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem("magio.sidebar.collapsed", collapsed ? "1" : "0");
    }
  }, [collapsed]);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const qc = useQueryClient();

  const tarefasQ = useQuery({
    queryKey: ["minhas-tarefas-pendentes"],
    queryFn: async () => {
      const uid = (await supabase.auth.getUser()).data.user?.id;
      if (!uid) return 0;
      const { count } = await (supabase as any)
        .from("tarefas_operacionais")
        .select("id", { count: "exact", head: true })
        .eq("responsavel_id", uid)
        .in("status", ["Pendente", "EmAndamento", "Atrasada"]);
      return count ?? 0;
    },
    refetchInterval: 60000,
  });

  const pendingQ = useQuery({
    queryKey: ["pending-counts"],
    queryFn: async () => (await listPendingCounts()).length,
    refetchInterval: 5000,
  });

  useEffect(() => {
    if (online) {
      syncPendingCounts().then(() => {
        qc.invalidateQueries({ queryKey: ["pending-counts"] });
        qc.invalidateQueries({ queryKey: ["inventario"] });
      });
    }
  }, [online, qc]);

  async function handleLogout() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  const parceiroQ = useQuery({ queryKey: ["meu-prestador"], queryFn: async () => ((await supabase.rpc("log_meu_prestador" as any)).data as string | null) ?? null, staleTime: 5 * 60_000 });
  // Parceiro = vinculado a um prestador e não é gestão. Só decide depois que o papel chegou:
  // se a consulta do prestador responder antes da do papel, o gestor era empurrado para o portal.
  const gestor = isAdmin || role === "GERENTE";
  const parceiro = !roleCarregando && !gestor && !!parceiroQ.data;
  const pathAtual = useRouterState({ select: (s) => s.location.pathname });
  useEffect(() => { if (parceiro && pathAtual !== PORTAL_PARCEIRO) navigate({ to: PORTAL_PARCEIRO, replace: true }); }, [parceiro, pathAtual, navigate]);

  // Fallback por papel — usado apenas quando o item não estiver mapeado na matriz.
  const isGerente = role === "GERENTE";
  const canByRole = (r: Access) =>
    r === "any" || (r === "write" && canWrite) || (r === "admin" && (isAdmin || isCoord)) ||
    (r === "gestor" && (isAdmin || isCoord || isGerente));

  const canSee = (item: NavItem) => {
    if (isAdmin) return true;
    // Parceiro (usuário vinculado a um prestador): acesso exclusivo ao Portal do prestador.
    if (parceiro) return item.to === PORTAL_PARCEIRO;
    if (item.role === "somenteAdmin") return false;
    if (perms.isMapped(item.to)) return perms.canView(item.to);
    return canByRole(item.role);
  };

  const visible = useMemo(() => NAV
    .filter((n) => isGroup(n) ? n.items.some((i) => subPodeVer(i, canSee)) : canSee(n))
    .map((n) => isGroup(n) ? {
      ...n,
      items: n.items
        .map((i) => isSubGroup(i) ? { ...i, items: i.items.filter((x) => canSee(x)) } : i)
        .filter((i) => subPodeVer(i, canSee)),
    } : n),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canWrite, isAdmin, isCoord, perms.loading, perms.canView, parceiro]);

  if (approvalQ.data && approvalQ.data.aprovado === false) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-6">
        <div className="max-w-md w-full rounded-xl border border-border bg-card p-8 text-center shadow-lg space-y-4">
          <div className="mx-auto size-14 rounded-full bg-warning/20 flex items-center justify-center">
            <UsersIcon className="size-7 text-warning-foreground" />
          </div>
          <h1 className="text-xl font-bold">Cadastro aguardando aprovação</h1>
          <p className="text-sm text-muted-foreground">
            Olá{approvalQ.data.nome ? `, ${approvalQ.data.nome}` : ""}. Seu cadastro foi recebido e está aguardando
            aprovação de um administrador. Você receberá acesso ao sistema assim que for aprovado.
          </p>
          <Button
            variant="outline"
            onClick={async () => {
              await supabase.auth.signOut();
              navigate({ to: "/auth", replace: true });
            }}
          >
            <LogOut className="size-4 mr-1.5" /> Sair
          </Button>
        </div>
      </div>
    );
  }

  return (

    <div className="min-h-screen flex bg-background">
      <aside className={cn(
        "hidden lg:flex flex-col bg-sidebar text-sidebar-foreground border-r border-sidebar-border transition-[width] duration-200",
        collapsed ? "w-16" : "w-64",
      )}>
        <SidebarContent items={visible} pathname={pathname} collapsed={collapsed} onExpand={() => setCollapsed(false)} />
      </aside>

      {open && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <aside className="relative w-72 bg-sidebar text-sidebar-foreground border-r border-sidebar-border flex flex-col">
            <button className="absolute top-3 right-3 p-2 text-sidebar-foreground/70" onClick={() => setOpen(false)} aria-label="Fechar">
              <X className="size-5" />
            </button>
            <SidebarContent items={visible} pathname={pathname} onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-40 bg-card/95 backdrop-blur border-b border-border">
          <div className="flex items-center gap-2 px-4 lg:px-6 h-14">
            <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setOpen(true)}>
              <Menu className="size-5" />
            </Button>
            <Button
              variant="ghost" size="icon"
              className="hidden lg:inline-flex"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
              title={collapsed ? "Expandir menu" : "Recolher menu"}
            >
              {collapsed ? <PanelLeftOpen className="size-5" /> : <PanelLeftClose className="size-5" />}
            </Button>

            <div className="lg:hidden flex items-center gap-2 mr-auto">
              <div className="size-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center">
                <img src={oncaIcono} alt="Onça" className="h-full w-full rounded-full object-cover" />
              </div>
              <span className="font-semibold">Mágio</span>
            </div>

            <div className="ml-auto flex items-center gap-2">
              <Link to="/gestao/minhas-tarefas" title="Minhas tarefas pendentes">
                <Button variant="ghost" size="icon" className="relative">
                  <Bell className="size-5" />
                  {(tarefasQ.data ?? 0) > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold flex items-center justify-center">
                      {(tarefasQ.data ?? 0) > 99 ? "99+" : tarefasQ.data}
                    </span>
                  )}
                </Button>
              </Link>
              {(pendingQ.data ?? 0) > 0 && (
                <Button size="sm" variant="outline" onClick={async () => { await syncPendingCounts(); qc.invalidateQueries(); }} disabled={!online} className="gap-1.5">
                  <RefreshCw className="size-3.5" /> Sincronizar
                  <Badge variant="secondary" className="ml-1">{pendingQ.data}</Badge>
                </Button>
              )}

              <div className={cn("flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium",
                online ? "bg-success/15 text-success" : "bg-destructive/15 text-destructive")}>
                <span className={cn("size-2 rounded-full pulse-dot", online ? "bg-success" : "bg-destructive")} />
                {online ? <><Wifi className="size-3.5" /> Online</> : <><WifiOff className="size-3.5" /> Offline</>}
              </div>

              <Button variant="ghost" size="icon" onClick={toggle} aria-label="Alternar tema claro/escuro">
                {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
              </Button>

              {role && <Badge variant="outline" className="hidden sm:inline-flex">{role}</Badge>}

              <Button variant="ghost" size="icon" onClick={handleLogout} aria-label="Sair">
                <LogOut className="size-4" />
              </Button>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 min-w-0 pb-24 lg:pb-6">{children}</main>
        <MobileBottomNav onOpenMenu={() => setOpen(true)} />
      </div>
    </div>
  );
}

function SidebarContent({
  items, pathname, onNavigate, collapsed, onExpand,
}: {
  items: (NavItem | NavGroup)[];
  pathname: string;
  onNavigate?: () => void;
  collapsed?: boolean;
  onExpand?: () => void;
}) {
  // Estado de grupos abertos — default: o grupo que contém a rota ativa
  const initialOpen = useMemo(() => {
    const open: Record<string, boolean> = {};
    items.forEach((n) => {
      if (isGroup(n) && n.items.some((i) => subTemAtivo(i, pathname))) open[n.id] = true;
    });
    return open;
  }, [items, pathname]);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(initialOpen);

  return (
    <>
      <div className={cn("flex items-center gap-3 border-b border-sidebar-border h-16", collapsed ? "px-3 justify-center" : "px-5")}>
        <div className="size-10 rounded-full flex items-center justify-center shrink-0"
           style={{ background: "var(--gradient-gold)" }}>
          <img src={oncaIcono} alt="Onça" className="h-full w-full rounded-full object-cover" />
        </div>
        {!collapsed && (
          <div>
            <div className="font-semibold leading-tight tracking-tight">Mágio Chocolates</div>
            <div className="text-[10px] text-sidebar-foreground/60 leading-tight uppercase tracking-widest">Inventário</div>
          </div>
        )}
      </div>
      <nav className="flex-1 overflow-y-auto py-3 space-y-0.5">
        {items.map((n) => {
          if (!isGroup(n)) return <NavLeaf key={n.to} item={n} pathname={pathname} onNavigate={onNavigate} collapsed={collapsed} />;
          const opened = openGroups[n.id] ?? false;
          const Icon = n.icon;
          const anyActive = n.items.some((i) => subTemAtivo(i, pathname));
          if (collapsed) {
            return (
              <button
                key={n.id} title={n.label} aria-label={n.label}
                onClick={() => { onExpand?.(); setOpenGroups((s) => ({ ...s, [n.id]: true })); }}
                className={cn("w-full flex items-center justify-center my-0.5 py-2 rounded-md transition-colors",
                  anyActive ? "text-sidebar-foreground bg-sidebar-accent" : "text-sidebar-foreground/80 hover:bg-sidebar-accent")}
              >
                <Icon className="size-4" />
              </button>
            );
          }
          return (
            <div key={n.id}>
              <button onClick={() => setOpenGroups((s) => ({ ...s, [n.id]: !opened }))}
                className={cn("w-full flex items-center gap-3 mx-2 my-0.5 px-3 py-2 rounded-md text-sm transition-colors",
                  anyActive ? "text-sidebar-foreground" : "text-sidebar-foreground/80 hover:bg-sidebar-accent")}>
                <Icon className="size-4" />
                <span className="flex-1 text-left font-medium">{n.label}</span>
                {opened ? <ChevronDown className="size-3.5 opacity-60" /> : <ChevronRight className="size-3.5 opacity-60" />}
              </button>
              {opened && (
                <div className="mx-2 ml-5 pl-3 border-l border-sidebar-border/60 space-y-0.5 mb-1">
                  {n.items.map((i) => isSubGroup(i)
                    ? <NavSubGroupBlock key={i.id} group={i} pathname={pathname} onNavigate={onNavigate} />
                    : <NavLeaf key={i.to + i.label} item={i} pathname={pathname} onNavigate={onNavigate} compact />)}
                </div>
              )}
            </div>
          );
        })}
      </nav>
      {!collapsed && (
        <div className="p-3 text-[10px] text-sidebar-foreground/50 border-t border-sidebar-border">
          © {new Date().getFullYear()} · Mágio Chocolates · Inventário
        </div>
      )}
    </>
  );
}

function NavSubGroupBlock({ group, pathname, onNavigate }: { group: NavSubGroup; pathname: string; onNavigate?: () => void }) {
  const anyActive = group.items.some((i) => pathname.startsWith(i.to));
  const [openSub, setOpenSub] = useState(anyActive);
  return (
    <div>
      <button
        onClick={() => setOpenSub((s) => !s)}
        className="w-full flex items-center gap-2 px-3 py-1.5 rounded-md text-[11px] font-semibold uppercase tracking-wider text-sidebar-foreground/55 hover:text-sidebar-foreground transition-colors"
      >
        <span className="flex-1 text-left">{group.label}</span>
        {openSub ? <ChevronDown className="size-3 opacity-60" /> : <ChevronRight className="size-3 opacity-60" />}
      </button>
      {openSub && (
        <div className="ml-3 pl-2 border-l border-sidebar-border/60 space-y-0.5">
          {group.items.map((i) => <NavLeaf key={i.to + i.label} item={i} pathname={pathname} onNavigate={onNavigate} compact />)}
        </div>
      )}
    </div>
  );
}

function NavLeaf({ item, pathname, onNavigate, compact, collapsed }: { item: NavItem; pathname: string; onNavigate?: () => void; compact?: boolean; collapsed?: boolean }) {
  const Icon = item.icon;
  const active = itemAtivo(item.to, pathname);
  if (collapsed) {
    return (
      <Link to={item.to} onClick={onNavigate} title={item.label} aria-label={item.label}
        className={cn("flex items-center justify-center py-2 mx-2 rounded-md transition-colors",
          active
            ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-sm"
            : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground")}>
        <Icon className="size-4" />
      </Link>
    );
  }
  return (
    <Link to={item.to} onClick={onNavigate}
      className={cn("flex items-center gap-2.5 px-3 py-2 rounded-md text-sm transition-colors",
        compact ? "mx-0" : "mx-2",
        active
          ? "bg-sidebar-primary text-sidebar-primary-foreground font-medium shadow-sm"
          : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground")}>
      <Icon className="size-4" />
      {item.label}
    </Link>
  );
}
