import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

const sb = supabase as any;

/** Descrições genéricas (grupo do item, "Desconhecido") que não identificam o produto. */
const GENERICAS = new Set(["", "desconhecido", "embalagem", "subconjunto", "produto acabado", "materia prima", "matéria prima", "matéria-prima", "insumo", "outros"]);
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
  for (const e of est) { const sku = String(e.id_produto ?? "").trim(); const d = String(e.descricao ?? "").trim(); if (sku && descricaoUtil(d) && !m.has(sku)) m.set(sku, d); }
  for (const c of cad) { const sku = String(c.sku ?? "").trim(); const d = String(c.descricao ?? "").trim(); if (sku && descricaoUtil(d) && !m.has(sku)) m.set(sku, d); }
  return m;
}

/** Mapa SKU → descrição compartilhado entre as telas do Atlas (cache de 10 min). */
export function useDescricoesProdutos() {
  return useQuery({ queryKey: ["atlas-descricoes-produtos"], queryFn: carregarDescricoes, staleTime: 600000 });
}
