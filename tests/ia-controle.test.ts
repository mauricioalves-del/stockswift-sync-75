import { describe, expect, test } from "bun:test";
import {
  detectarAnomaliaBaixas, detectarBaixasParadas, detectarDivergencias, detectarMissoesAtrasadas, detectarRuptura, detectarShelf,
  detectarTarefasVencidas, escoreRobusto, pesosAprendidos, priorizar, regressao, addDias,
} from "../supabase/functions/ia-controle-radar/detectores";
import { TABELAS_IA, agregar, aplicarFiltros, serieComTendencia, validarColuna, validarTabela } from "../src/lib/ia-controle";

const HOJE = "2026-12-18";

describe("Radar: detectores determinísticos", () => {
  test("Shelf: vencidos e vencendo em 30 dias, com valor por custo contábil (fallback custo unitário)", () => {
    const p = detectarShelf([
      { id_produto: "A", descricao: "Ovo", origem: "Alm_SP_Loja", lote: "L1", quantidade: 10, custo_unitario: 5, custo_contabil: 0, data_validade: "2026-12-10" },
      { id_produto: "B", descricao: "Panettone", origem: "Alm_Eldorado", lote: "L2", quantidade: 4, custo_unitario: 20, custo_contabil: 30, data_validade: "2026-12-26" },
      { id_produto: "C", descricao: "Barra", origem: "Alm_SP_Loja", lote: "L3", quantidade: 1, custo_unitario: 9, custo_contabil: null, data_validade: "2027-06-01" },
    ], HOJE);
    expect(p.map((x) => x.chave)).toEqual(["shelf.vencidos", "shelf.vencendo30"]);
    expect((p[0].metrica as any).valor).toBe(50);
    expect((p[1].metrica as any).valor).toBe(120);
  });

  test("Baixas paradas só contam status pendentes acima do limite", () => {
    const p = detectarBaixasParadas([
      { id: 1, status: "PENDENTE", data_solicitacao: "2026-12-01", solicitante_nome: "x" },
      { id: 2, status: "AGUARDANDO_ADMIN", data_solicitacao: "2026-12-17", solicitante_nome: "y" },
      { id: 3, status: "APROVADA", data_solicitacao: "2026-11-01", solicitante_nome: "z" },
    ], HOJE);
    expect(p).toHaveLength(1);
    expect((p[0].metrica as any).quantidade).toBe(1);
    expect(p[0].severidade).toBe(3); // 17 dias parada
  });

  test("Anomalia de baixas: dispara com pico real e não dispara sem histórico", () => {
    const itens = Array.from({ length: 60 }, (_, k) => ({ data_solicitacao: addDias("2026-12-17", -k - 1), quantidade: 1, custo_unitario: 100 + (k % 7) * 5 }));
    expect(detectarAnomaliaBaixas([...itens, { data_solicitacao: "2026-12-17", quantidade: 1, custo_unitario: 2000 }], HOJE)).toHaveLength(1);
    expect(detectarAnomaliaBaixas([...itens, { data_solicitacao: "2026-12-17", quantidade: 1, custo_unitario: 110 }], HOJE)).toHaveLength(0);
    expect(detectarAnomaliaBaixas([{ data_solicitacao: "2026-12-17", quantidade: 1, custo_unitario: 9999 }], HOJE)).toHaveLength(0);
  });

  test("Divergências, missões e tarefas atrasadas", () => {
    expect(detectarDivergencias([{ id: 1, status: "Aberta", data_deteccao: "2026-11-01", valor_estimado: -300, divergencia_qtd: -3, almoxarifado: "Fab" }, { id: 2, status: "Resolvida", data_deteccao: "2026-11-01", valor_estimado: 10, divergencia_qtd: 1, almoxarifado: "Fab" }], HOJE)[0].metrica)
      .toMatchObject({ abertas: 1, mais_de_15_dias: 1, valor: 300 });
    expect(detectarMissoesAtrasadas([{ id: "m", titulo: "Loja X", status: "PLANEJADA", data_execucao: "2026-12-17" }, { id: "n", titulo: "Hoje", status: "PLANEJADA", data_execucao: HOJE }], HOJE)[0].metrica).toMatchObject({ atrasadas: 1 });
    expect(detectarTarefasVencidas([{ id: "t", titulo: "x", status: "Pendente", data_prevista: "2026-12-10", prioridade: "Alta", responsavel_label: "Ana" }, { id: "u", titulo: "y", status: "Concluida", data_prevista: "2026-12-01", prioridade: "Alta", responsavel_label: "Ana" }], HOJE)[0].metrica)
      .toMatchObject({ vencidas: 1, prioridade_alta: 1 });
  });

  test("Ruptura: acima da meta vira alerta; dentro da meta com tendência de alta vira previsão", () => {
    const linhas = (dia: string, rup: number) => Array.from({ length: 100 }, (_, i) => ({ data: dia, elegivel: true, em_ruptura: i < rup, venda_perdida_rs: 10, loja: i % 2 ? "Jesuíno" : "Paulista" }));
    const acima = detectarRuptura(linhas(HOJE, 8), HOJE);
    expect(acima[0].chave).toBe("abastecimento.ruptura_acima_meta");
    const subindo = Array.from({ length: 10 }, (_, k) => linhas(addDias(HOJE, k - 9), [0, 0, 1, 1, 1, 2, 2, 2, 3, 3][k])).flat();
    expect(detectarRuptura(subindo, HOJE).map((p) => p.chave)).toEqual(["abastecimento.previsao_ruptura"]);
  });

  test("Estatística: escore robusto e regressão", () => {
    expect(escoreRobusto(100, [10, 11, 9, 10, 12, 10])).toBeGreaterThan(3.5);
    expect(regressao([{ x: 0, y: 1 }, { x: 1, y: 3 }, { x: 2, y: 5 }, { x: 3, y: 7 }, { x: 4, y: 9 }])).toEqual({ a: 1, b: 2 });
  });
});

describe("Aprendizado por feedback", () => {
  test("👍 aumenta e 👎 reduz o peso, com limites", () => {
    const p = pesosAprendidos([
      ...Array(6).fill({ chave: "shelf.vencidos", nota: 1 }),
      ...Array(6).fill({ chave: "baixas.anomalia_valor", nota: -1 }),
    ]);
    expect(p.get("shelf.vencidos")!).toBeGreaterThan(1);
    expect(p.get("baixas.anomalia_valor")!).toBeLessThan(1);
    expect(pesosAprendidos(Array(500).fill({ chave: "x", nota: -1 })).get("x")).toBeGreaterThanOrEqual(0.3);
  });
  test("priorização usa severidade × peso", () => {
    const base = { pilar: "", titulo: "", descricao: "", origem: "regra" as const, metrica: {}, link: "" };
    const ord = priorizar([{ ...base, chave: "a", severidade: 3 }, { ...base, chave: "b", severidade: 2 }], new Map([["a", 0.5], ["b", 1.5]]));
    expect(ord.map((p) => p.chave)).toEqual(["b", "a"]);
  });
});

describe("Chat analista: segurança e contas", () => {
  test("só tabelas da lista e colunas válidas", () => {
    expect(() => validarTabela("profiles")).toThrow();
    expect(() => validarTabela("user_roles")).toThrow();
    expect(validarTabela("estoque_sistemico")).toBe("estoque_sistemico");
    expect(() => validarColuna("id; drop table x")).toThrow();
    expect(() => validarColuna("a,b")).toThrow();
    expect(Object.keys(TABELAS_IA)).not.toContain("app_config");
  });
  test("filtros viram chamadas do supabase-js; operador inválido é recusado", () => {
    const chamadas: string[] = [];
    const q: any = new Proxy({}, { get: (_t, k) => (...a: unknown[]) => { chamadas.push(`${String(k)}(${JSON.stringify(a)})`); return q; } });
    aplicarFiltros(q, [{ coluna: "status", op: "eq", valor: "Aberta" }, { coluna: "descricao", op: "ilike", valor: "pane%" }]);
    expect(chamadas).toEqual(['eq(["status","Aberta"])', 'ilike(["descricao","%pane%"])']);
    expect(() => aplicarFiltros(q, [{ coluna: "x", op: "rpc" as never }])).toThrow();
  });
  test("agregação: soma de quantidade × custo por grupo", () => {
    const r = agregar([
      { origem: "A", quantidade: 2, custo_unitario: 10 }, { origem: "A", quantidade: 1, custo_unitario: 5 }, { origem: "B", quantidade: 3, custo_unitario: 1 },
    ], ["origem"], { op: "sum", coluna: "quantidade", multiplicar_por: "custo_unitario" });
    expect(r.grupos).toEqual([{ origem: "A", valor: 25, linhas: 2 }, { origem: "B", valor: 3, linhas: 1 }]);
    expect(r.total).toBe(28);
  });
  test("tendência: série diária, inclinação e projeção não negativa", () => {
    const linhas = Array.from({ length: 10 }, (_, k) => ({ dia: addDias("2026-12-01", k), v: 100 - k * 10 }));
    const t = serieComTendencia(linhas, "dia", { op: "sum", coluna: "v" }, 5) as any;
    expect(t.tendencia.direcao).toBe("caindo");
    expect(t.tendencia.inclinacao_por_dia).toBe(-10);
    expect(t.projecao.every((p: any) => p.valor >= 0)).toBe(true);
    expect((serieComTendencia(linhas.slice(0, 3), "dia", { op: "count" }) as any).tendencia).toBeNull();
  });
});
