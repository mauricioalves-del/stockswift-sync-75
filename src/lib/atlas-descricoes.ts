import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

const sb = supabase as any;

/** Descrições genéricas (grupo do item, "Desconhecido") que não identificam o produto. */
const GENERICAS = new Set(["", "desconhecido", "embalagem", "subconjunto", "produto acabado", "materia prima", "matéria prima", "matéria-prima", "insumo", "outros"]);
const semZeros = (s: string) => s.replace(/^0+(?=.)/, "");
/** Descrição do SKU no mapa, com ou sem zeros à esquerda. */
export const descricaoDe = (m: Map<string, string> | undefined, sku: unknown) => {
  const s = String(sku ?? "").trim();
  return m?.get(s) ?? m?.get(semZeros(s));
};
export const descricaoUtil = (d: string | null | undefined) => !!d && !GENERICAS.has(d.trim().toLowerCase());

async function paginas(tabela: string, colunas: string, ordem: string): Promise<any[]> {
  const out: any[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb.from(tabela).select(colunas).order(ordem).range(de, de + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

/**
 * Descrição de cada SKU, na mesma fonte da tela de Estoque (estoque_sistemico, importado do ERP).
 * Quando o item não está no estoque atual, usa o cadastro do Atlas (atlas_produtos), desde que não seja só o grupo.
 */
export async function carregarDescricoes(): Promise<Map<string, string>> {
  const [est, cad] = await Promise.all([
    paginas("estoque_sistemico", "id, id_produto, descricao", "id").catch(() => []),
    paginas("atlas_produtos", "sku, descricao", "sku").catch(() => []),
  ]);
  const m = new Map<string, string>();
  // Indexa o código nativo e o código sem zeros à esquerda: o Atlas grava parte dos SKUs sem os zeros (ex.: 5004003 × 05004003).
  const add = (sku: string, d: string) => {
    if (!sku || !descricaoUtil(d)) return;
    if (!m.has(sku)) m.set(sku, d);
    const k = semZeros(sku);
    if (k && !m.has(k)) m.set(k, d);
  };
  for (const e of est) add(String(e.id_produto ?? "").trim(), String(e.descricao ?? "").trim());
  for (const c of cad) add(String(c.sku ?? "").trim(), String(c.descricao ?? "").trim());
  return m;
}

/** Mapa SKU → descrição compartilhado entre as telas do Atlas (cache de 10 min). */
export function useDescricoesProdutos() {
  return useQuery({ queryKey: ["atlas-descricoes-produtos"], queryFn: carregarDescricoes, staleTime: 600000 });
}
