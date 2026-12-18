// Montagem das mensagens da Trend diária de Shelf dos Panettones (puro, sem APIs do Deno).
// Usado pela Edge Function trend-panettone-diario e pelos testes (bun).

export type Sem = "verde" | "amarelo" | "vermelho";
export const BOLA: Record<Sem, string> = { verde: "🟢", amarelo: "🟡", vermelho: "🔴" };

export type Prioridade = { id_produto: string; descricao: string | null; faixa: string; doi_dias: number };
export type LinhaEstoque = {
  id_produto: string; origem: string | null; quantidade: number | string | null;
  custo_unitario: number | string | null; data_validade: string | null;
};
export type Limites = { amarelo: number; vermelho: number };

export type LinhaPainel = { origem: string; validade: string; qtd: number; custo: number; dias: number; shelf: number; sem: Sem };
export type SkuPainel = { id: string; descricao: string; faixa: string; doi: number; linhas: LinhaPainel[]; qtd: number; custo: number };

export function diasAte(validadeISO: string, hojeISO: string): number {
  const u = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  return Math.round((u(validadeISO) - u(hojeISO)) / 86400000);
}

/** Mesma regra do Dashboard Premium: Shelf = 1 − dias para vencer ÷ DOI. */
export function classificar(dias: number, doi: number, lim: Limites): { sem: Sem; shelf: number } {
  const shelf = 1 - dias / doi;
  if (dias < 0 || shelf > lim.vermelho) return { sem: "vermelho", shelf };
  if (shelf >= lim.amarelo) return { sem: "amarelo", shelf };
  return { sem: "verde", shelf };
}

export function shelfTxt(shelf: number): string {
  const p = Math.round(shelf * 100);
  return p > 100 ? ">100%" : `${Math.max(p, 0)}%`;
}

export function brl(v: number): string {
  return "R$ " + v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function num(v: number): string {
  return v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}

export function dataBR(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

/** Remove acentos e caixa, para comparar nomes e termos. */
export function normalizar(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** O SKU entra na Trend se a descrição contém algum dos termos (ex.: "panettone", "panetone"). */
export function ehDoFiltro(descricao: string | null, termos: string[]): boolean {
  const d = normalizar(descricao ?? "");
  return termos.some((t) => t.trim() && d.includes(normalizar(t)));
}

/** Agrupa o estoque por origem + validade (como a tabela do Dashboard Premium) e calcula o Shelf. */
export function montarPainel(prios: Prioridade[], estoque: LinhaEstoque[], hoje: string, lim: Limites): SkuPainel[] {
  const ordem = (f: string) => (f === "Atenção" ? 0 : 1);
  return [...prios]
    .sort((a, b) => ordem(a.faixa) - ordem(b.faixa) || String(a.descricao ?? a.id_produto).localeCompare(String(b.descricao ?? b.id_produto)))
    .map((p) => {
      const grupos = new Map<string, { origem: string; validade: string; qtd: number; custo: number }>();
      for (const e of estoque) {
        if (e.id_produto !== p.id_produto || !(Number(e.quantidade) > 0) || !e.data_validade) continue;
        const origem = e.origem ?? "—";
        const validade = String(e.data_validade).slice(0, 10);
        const qtd = Number(e.quantidade) || 0;
        const k = origem + "|" + validade;
        const g = grupos.get(k) ?? { origem, validade, qtd: 0, custo: 0 };
        g.qtd += qtd;
        g.custo += qtd * (Number(e.custo_unitario) || 0);
        grupos.set(k, g);
      }
      const linhas = [...grupos.values()]
        .map((g) => {
          const dias = diasAte(g.validade, hoje);
          const c = classificar(dias, p.doi_dias, lim);
          return { ...g, dias, shelf: c.shelf, sem: c.sem };
        })
        .sort((a, b) => a.validade.localeCompare(b.validade) || a.origem.localeCompare(b.origem));
      const qtd = linhas.reduce((s, l) => s + l.qtd, 0);
      const custo = linhas.reduce((s, l) => s + l.custo, 0);
      return { id: p.id_produto, descricao: p.descricao ?? p.id_produto, faixa: p.faixa, doi: p.doi_dias, linhas, qtd, custo };
    });
}

export function resumir(skus: SkuPainel[]) {
  const linhas = skus.flatMap((s) => s.linhas);
  return {
    skus: skus.length,
    qtd: skus.reduce((s, x) => s + x.qtd, 0),
    custo: Math.round(skus.reduce((s, x) => s + x.custo, 0) * 100) / 100,
    vermelho: linhas.filter((l) => l.sem === "vermelho").length,
    amarelo: linhas.filter((l) => l.sem === "amarelo").length,
    sem_estoque: skus.filter((s) => s.linhas.length === 0).map((s) => s.descricao),
  };
}

function pad(s: string, n: number, dir: "l" | "r" = "r") {
  const t = s.length > n ? s.slice(0, n - 1) + "…" : s;
  return dir === "r" ? t.padEnd(n) : t.padStart(n);
}

/** Tabela monoespaçada de um SKU (bloco de código no Slack), no formato do painel. */
export function tabelaSku(s: SkuPainel): string {
  const cab = `${pad("Origem", 18)} ${pad("Validade", 10)} ${pad("Qtd", 6, "l")} ${pad("Dias", 5, "l")}  Shelf`;
  const linhas = s.linhas.map((l) =>
    `${pad(l.origem, 18)} ${pad(dataBR(l.validade), 10)} ${pad(num(l.qtd), 6, "l")} ${pad(l.dias < 0 ? "venc." : String(l.dias), 5, "l")}  ${BOLA[l.sem]} ${shelfTxt(l.shelf)}`);
  const total = `${pad("Total", 18)} ${pad("", 10)} ${pad(num(s.qtd), 6, "l")}        ${brl(s.custo)}`;
  return "```\n" + [cab, "-".repeat(cab.length + 4), ...linhas, "-".repeat(cab.length + 4), total].join("\n") + "\n```";
}

export const TITULO_PADRAO = "[Shelf Premium - Panettone Chocolate :gift:]";

/** Mensagem principal (a Trend). */
export function textoTrend(titulo: string, numero: number | null, hoje: string, modo: "diaria" | "continua" = "diaria"): string {
  const n = numero ? ` #${numero}` : "";
  const t = titulo.trim() || TITULO_PADRAO;
  if (modo === "diaria") return `*${t}* - ${dataBR(hoje)}${n}\nShelf dos panettones do dia: tabela, link do sistema e responsáveis na conversa :point_down:`;
  return `*${t}*${n}\nAcompanhamento diário de Shelf dos panettones · aberta em ${dataBR(hoje)}. As atualizações saem nesta conversa.`;
}

/** Respostas do dia: cabeçalho com link e responsáveis + uma tabela por produto (cada parte cabe numa mensagem). */
export function respostasDoDia(skus: SkuPainel[], hoje: string, link: string, mencoes: string[], lim: Limites): string[] {
  const r = resumir(skus);
  const alerta = r.vermelho > 0 ? `${r.vermelho} 🔴` : "";
  const atencao = r.amarelo > 0 ? `${r.amarelo} 🟡` : "";
  const alertas = [alerta, atencao].filter(Boolean).join(" · ") || "nenhum 🟢";
  const cabecalho = [
    `:bar_chart: *Atualização de Shelf — ${dataBR(hoje)}*`,
    `<${link}|Abrir acompanhamento no sistema (Dashboard Premium · Panettones)>`,
    mencoes.length ? `cc: ${mencoes.join(" ")}` : "",
    `*${r.skus} produto(s) · ${num(r.qtd)} un · ${brl(r.custo)}* · lotes em alerta: ${alertas}`,
    r.sem_estoque.length ? `:warning: Sem estoque: ${r.sem_estoque.join("; ")}` : "",
  ].filter(Boolean).join("\n");

  const partes: string[] = [cabecalho];
  for (const s of skus) {
    const cab = `*${s.descricao}* :gift:  _${s.faixa} · DOI ${s.doi} dias_`;
    partes.push(s.linhas.length ? `${cab}\n${tabelaSku(s)}` : `${cab}\n:warning: Sem estoque em nenhum almoxarifado.`);
  }
  partes.push(`_🟢 Shelf abaixo de ${Math.round(lim.amarelo * 100)}% · 🟡 de ${Math.round(lim.amarelo * 100)}% a ${Math.round(lim.vermelho * 100)}% · 🔴 acima de ${Math.round(lim.vermelho * 100)}% ou vencido. Shelf = 1 − dias para vencer ÷ DOI._`);

  // Junta as partes em mensagens de até ~3.500 caracteres (limite prático do Slack por mensagem).
  const msgs: string[] = [];
  let atual = "";
  for (const p of partes) {
    if (atual && (atual.length + p.length + 2) > 3500) { msgs.push(atual); atual = p; }
    else atual = atual ? `${atual}\n\n${p}` : p;
  }
  if (atual) msgs.push(atual);
  return msgs;
}

/** Link do sistema já filtrado nos panettones. */
export function linkSistema(base: string, skus: string[]): string {
  const u = base.replace(/\/+$/, "");
  return skus.length ? `${u}?produtos=${encodeURIComponent(skus.join(","))}` : u;
}

/** Tipo de entrada da lista de responsáveis: ID do Slack, e-mail ou nome. */
export function tipoResponsavel(v: string): "id" | "email" | "nome" {
  const t = v.trim();
  if (/^[UW][A-Z0-9]{6,}$/.test(t)) return "id";
  if (t.includes("@")) return "email";
  return "nome";
}
