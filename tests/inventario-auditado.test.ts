import { expect, test } from "bun:test";
import { conciliarInventario, etapasPorSku, resumir, type ItemAud } from "../src/lib/inventario-auditado";

const inv = { id: "i", numero: 9, titulo: "Fábrica", almoxarifado: "Alm_SP_Fabrica", tolerancia_pct: 5, data_geracao: "2026-11-26", finalizado_em: null, justificativa_finalizacao: null };
const it = (sku: string, lote: string, p: Partial<ItemAud>): ItemAud => ({ id: `${sku}-${lote}`, inventario_id: "i", codigo_produto: sku, descricao: sku, grupo: null, unidade: "UN", lote, qtd_sistema: 10, qtd_contagem: 10, qtd_recontagem: null, qtd_terceira: null, qtd_final: 10, qtd_faturada: 0, custo_unitario: 2, divergente: false, etapa_auditoria: "CONFORME", ...p });

test("Conciliação justifica divergência confirmada, 3ª replicada e diferença com o fechamento", () => {
  const itens = [
    it("A", "1", {}),
    it("B", "1", { qtd_contagem: 7, qtd_recontagem: 7, qtd_final: 7, divergente: true, etapa_auditoria: "DIVERGENCIA_CONFIRMADA", origem_c2: "replicado" }),
    it("C", "1", { qtd_contagem: 6, qtd_recontagem: 8, qtd_terceira: 8, qtd_final: 8, divergente: true, etapa_auditoria: "RESOLVIDO_TERCEIRA", origem_c3: "replicado" }),
  ];
  const fech = [{ sku: "0A", qtd_sistema: 10, qtd_contagem: 10 }, { sku: "B", qtd_sistema: 10, qtd_contagem: 7, divergencia_id: 5 }, { sku: "C", qtd_sistema: 10, qtd_contagem: 9 }];
  const linhas = conciliarInventario(inv, itens, fech, new Map([[5, { id: 5, status: "Aberta", hipotese_confirmada: null, solucao_aplicada: null, resolvido_em: null }]]), new Map([["C-1", 1]]));
  const por = new Map(linhas.map((l) => [l.sku, l]));
  expect(por.get("A")!.categoria).toBe("Sem diferença");
  expect(por.get("A")!.fechamentoQtd).toBe(10);
  expect(por.get("B")!.categoria).toBe("Divergência real confirmada");
  expect(por.get("B")!.justificativa).toContain("2ª replicada");
  expect(por.get("B")!.justificativa).toContain("Atlas: Aberta");
  expect(por.get("B")!.valor).toBe(-6);
  expect(por.get("C")!.categoria).toBe("1ª ≠ 2ª — decisão histórica");
  expect(por.get("C")!.difFechamento).toBe(1);
  expect(por.get("C")!.justificativa).toContain("manual(is) do Administrador");
  const r = resumir(inv, linhas);
  expect(r.confirmadas).toBe(1); expect(r.terceira).toBe(1); expect(r.difFechamento).toBe(1); expect(r.divAbertas).toBe(1); expect(r.acuracia).toBe(33.3);
});

test("Etapas por SKU ignoram lotes ainda pendentes quando outro lote já avançou", () => {
  expect(etapasPorSku([{ codigo_produto: "A", etapa_auditoria: null }, { codigo_produto: "A", etapa_auditoria: "AGUARDANDO_RECONTAGEM" }, { codigo_produto: "B", etapa_auditoria: "CONFORME" }])).toEqual({ AGUARDANDO_RECONTAGEM: 1, CONFORME: 1 });
});
