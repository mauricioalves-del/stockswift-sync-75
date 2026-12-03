import { expect, test } from "bun:test";
import { achadosPreInventario, type DadosAuditoriaPre } from "../src/lib/pre-inventario-auditoria";
import { notaChegaNoAlmox } from "../src/lib/missao-transito";

const base: DadosAuditoriaPre = { bases: {}, estoque_atualizado_em: "2026-12-02T10:00:00Z", fonte_producao: "atlas_ordens_producao", transito: [],
  estoque: { linhas: 10, skus: 8, negativos: 0, sem_custo: 0, sem_lote: 0, vencidos: 0, valor: 100 }, faturamento_pendente: { linhas: 0, qtd: 0, importado_em: null, por_comentario: {}, itens: [] },
  saldo_erp: { comparado: false, diferentes: 0, itens: [] }, producao: { ops: 5, abertas: 2, abertas_atrasadas: 1, registro_tardio: 1, atraso_medio_registro: 2.5, desvio_10: 1, sobreproducao: 1, subproducao: 0, previsto_invalido: 0, lista_abertas: [], lista_desvios: [] },
  consumo: { linhas: 4, desvio_10: 2, nao_congeladas: 0, impacto_rs: 0, por_mes: [], top: [] }, baixas_pendentes: { qtd: 0, valor: 0 } };

test("Processo: OP aberta é crítica e trânsito antigo também", () => {
  const a = achadosPreInventario(base, "Alm_SP_Processo", [{ almox: "Fabrica SP", nr_nf: "1", emissao: "2026-11-27", itens: 2, qtd: 3, valor: 10, dias: 5 }], new Date("2026-12-02T12:00:00Z"));
  expect(a[0].nivel).toBe("critico");
  expect(a.some((x) => x.area === "Produção" && x.nivel === "critico" && x.titulo.includes("2 OP"))).toBe(true);
  expect(a.some((x) => x.area === "Entradas" && x.nivel === "critico")).toBe(true);
});

test("Loja não recebe achados de produção e sem trânsito fica ok", () => {
  const a = achadosPreInventario(base, "Alm_SP_Loja", [], new Date("2026-12-02T12:00:00Z"));
  expect(a.some((x) => x.area === "Produção")).toBe(false);
  expect(a.find((x) => x.area === "Entradas")?.nivel).toBe("ok");
});

test("Faturamento pendente é crítico na Fábrica", () => {
  const a = achadosPreInventario({ ...base, faturamento_pendente: { linhas: 3, qtd: 5, importado_em: null, por_comentario: { "(Patio) Faturamento": 3 }, itens: [] } }, "Alm_SP_Fabrica", [], new Date("2026-12-02T12:00:00Z"));
  expect(a.find((x) => x.area === "Faturamento")?.nivel).toBe("critico");
});

test("Nota chega ao almox pelo nome direto ou pelo destino da loja", () => {
  expect(notaChegaNoAlmox("Alm_SP_Loja", "Alm_SP_Loja", [], "Alm_SP_Fabrica")).toBe(true);
  expect(notaChegaNoAlmox("qualquer", "Alm_SP_Loja", [], "Alm_SP_Fabrica")).toBe(false);
});
