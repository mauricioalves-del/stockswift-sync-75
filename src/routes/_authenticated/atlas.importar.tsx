import { createFileRoute, redirect } from "@tanstack/react-router";

// Os importadores do Atlas agora ficam nos módulos que eles alimentam: movimentação, livro-caixa, custos e dados de contexto
// na Contagem Cíclica Fabril (botão "Importar dados"), e o inventário sistêmico no Mapeamento de Passivos.
// Links antigos para esta tela abrem o diálogo de importação da Contagem Cíclica Fabril.
export const Route = createFileRoute("/_authenticated/atlas/importar")({
  beforeLoad: () => { throw redirect({ to: "/atlas/painel", search: { importar: true }, replace: true }); },
});
