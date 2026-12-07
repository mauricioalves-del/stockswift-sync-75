import { expect, test } from "bun:test";
import { faixaValidade, montarSuprimentos, type DadosSuprimentos } from "../src/lib/suprimentos-dash";

const HOJE = "2026-12-07";
const base = (): DadosSuprimentos => ({
  estoque: [
    { origem: "Alm_SP_Fabrica", id_produto: "A", quantidade: 10, custo_unitario: 5, data_validade: "2026-12-20" },
    { origem: "Alm_SP_Fabrica", id_produto: "B", quantidade: 2, custo_unitario: 100, data_validade: "2027-12-01" },
    { origem: "Alm_SP_Loja", id_produto: "A", quantidade: 1, custo_unitario: 5, data_validade: "2026-12-01" },
    { origem: "", id_produto: "C", quantidade: 9, custo_unitario: 9, data_validade: null }, // sem almoxarifado: fora
    { origem: "Alm_SP_Loja", id_produto: "D", quantidade: 0, custo_unitario: 9, data_validade: null }, // zerado: fora
  ],
  reqs: [
    { numero: "R1", created_at: "2026-12-02T10:00:00Z", status: "ATENDIDA", valor_total: 100, origem_solicitante: "LJ", origem_fornecedora: "CD", solicitante: "x" },
    { numero: "R2", created_at: "2026-12-03T10:00:00Z", status: "ENVIADA", valor_total: 50, origem_solicitante: "LJ", origem_fornecedora: "CD", solicitante: "x" },
    { numero: "R3", created_at: "2026-12-04T10:00:00Z", status: "CANCELADA", valor_total: 70, origem_solicitante: "LJ", origem_fornecedora: "CD", solicitante: "x" },
    { numero: "R4", created_at: "2026-10-01T10:00:00Z", status: "ATENDIDA", valor_total: 10, origem_solicitante: "LJ", origem_fornecedora: "CD", solicitante: "x" },
  ],
  fefo: [
    { data: "2026-12-02", destino: "Loja", status: "⚠️ QUEBRA DE FEFO", quebra: true, id_produto: "A", grupo: "Barras" },
    { data: "2026-12-02", destino: "Loja", status: "OK", quebra: false, id_produto: "A", grupo: "Barras" },
    { data: "2026-12-03", destino: "Loja", status: "⚠️ QUEBRA DE FEFO", quebra: true, id_produto: "E", grupo: "Embalagem" }, // embalagem: fora
    { data: "2026-12-03", destino: "X", status: "Destino (não auditado)", quebra: false, id_produto: "A", grupo: "Barras" }, // não auditado: fora
  ],
  nfs: [
    { nr_nf: "10", dt_emissao: "2026-11-27", empresa: "Fábrica", almox: "Loja", vt_total_item: 30 },
    { nr_nf: "10", dt_emissao: "2026-11-27", empresa: "Fábrica", almox: "Loja", vt_total_item: 20 },
    { nr_nf: "11", dt_emissao: "2026-12-04", empresa: "Fábrica", almox: "Loja", vt_total_item: 5 },
  ],
  transf: [{ numero_requisicao: "T1", data: "2026-12-01" }, { numero_requisicao: "T1", data: "2026-12-02" }, { numero_requisicao: "T2", data: "2026-12-05" }],
  confs: [{ numero_requisicao: "T1", data: "2026-12-02", inconforme: true }],
  wmsEnd: [{ id: "e1", almoxarifado: "Alm_SP_Fabrica", ativo: true }, { id: "e2", almoxarifado: "Alm_SP_Fabrica", ativo: true }, { id: "e3", almoxarifado: "Alm_SP_Fabrica", ativo: false }],
  wmsSaldos: [{ endereco_id: "e1", codigo_produto: "A", quantidade: 3 }, { endereco_id: "e3", codigo_produto: "B", quantidade: 1 }],
  origens: new Map([["LJ", "Loja Eldorado"], ["CD", "CD São Paulo"]]),
});

test("Faixas de validade", () => {
  expect(faixaValidade(null, HOJE)).toBe("Sem validade");
  expect(faixaValidade("2026-12-06", HOJE)).toBe("Vencido");
  expect(faixaValidade("2027-01-06", HOJE)).toBe("Até 30 dias");
  expect(faixaValidade("2027-02-05", HOJE)).toBe("31 a 60 dias");
});

test("Indicadores consolidados seguem as regras de cada módulo", () => {
  const r = montarSuprimentos(base(), "mes_atual", HOJE);
  expect(r.kpi.valorEstoque).toBe(255);
  expect(r.kpi.skusEstoque).toBe(2);
  expect(r.estoqueAlmox.map((a) => a.almox)).toEqual(["Alm_SP_Fabrica", "Alm_SP_Loja"]);
  expect(r.kpi.vencer30).toBe(50);
  expect(r.kpi.vencido).toBe(5);
  expect(r.kpi.reqAbertas).toBe(1);
  expect(r.abertas[0]).toMatchObject({ numero: "R2", de: "Loja Eldorado", para: "CD São Paulo", dias: 4 });
  expect(r.kpi.atendimento).toBe(50); // 1 atendida de 2 válidas (a cancelada sai)
  expect(r.kpi.fefoAuditadas).toBe(2);
  expect(r.kpi.fefoTaxa).toBe(50);
  expect(r.kpi.nfsPendentes).toBe(2);
  expect(r.nfs[0]).toMatchObject({ nr_nf: "10", itens: 2, valor: 50, diasUteis: 6 });
  expect(r.semConfirmacao.map((t) => t.numero)).toEqual(["T2"]);
  expect(r.kpi.inconformes).toBe(1);
  expect(r.kpi.wmsAtivos).toBe(2);
  expect(r.kpi.wmsOcup).toBe(1);
  expect(r.kpi.wmsSkus).toBe(1);
});

test("Todo o histórico agrupa requisições por mês", () => {
  const r = montarSuprimentos(base(), "tudo", HOJE);
  expect(r.reqSerie.map((s) => s.rotulo)).toEqual(["10/26", "12/26"]);
  expect(r.kpi.atendimento).toBe(66.7);
});
