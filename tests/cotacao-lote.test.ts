import { describe, expect, it } from "bun:test";
import { cepPlanilha, melhorOpcao, prepararLote, resumoLote } from "../src/lib/cotacao-lote";

describe("prepararLote", () => {
  it("lê a planilha de endereços e recupera o zero do CEP", () => {
    const l = prepararLote([
      { Endereço: "RUA OCTAVIO DE MORAES LOP", Numero: 71, Bairro: "JARDIM SARAH", UF: "SP", CEP: 5382070 },
      { Endereço: "RUA DAS TARUMAS", Numero: 0, Bairro: "JARDINS LISBOA", UF: "GO", CEP: 74357042 },
      { Endereço: "", Numero: "", Bairro: "", UF: "SP", CEP: 123 },
    ]);
    expect(l[0]).toMatchObject({ cep: "05382070", numero: "71", uf: "SP", erros: [] });
    expect(l[1]).toMatchObject({ cep: "74357042", numero: null, uf: "GO" });
    expect(l[2].erros).toContain("sem endereço");
    expect(cepPlanilha("04544-050")).toBe("04544050");
  });
});

describe("melhorOpcao e resumo", () => {
  it("escolhe o mais barato válido e soma por SP / fora / fonte", () => {
    const m = melhorOpcao([
      { fonte: "MELHOR_ENVIO", servico: "PAC", transportadora: "Correios", preco: 30, prazo: 5, erro: null },
      { fonte: "LALAMOVE", servico: "Moto", transportadora: "Lalamove", preco: 22, prazo: 0, erro: null },
      { fonte: "MELHOR_ENVIO", servico: "X", transportadora: "Y", preco: null, prazo: null, erro: "indisponível" },
    ]);
    expect(m?.fonte).toBe("LALAMOVE");
    const r = resumoLote([
      { uf: "SP", status: "COTADO", escolha_fonte: "LALAMOVE", escolha_preco: 22 },
      { uf: "RJ", status: "COTADO", escolha_fonte: "MELHOR_ENVIO", escolha_preco: 41.5 },
      { uf: "SP", status: "ERRO", escolha_fonte: null, escolha_preco: null },
    ]);
    expect(r).toMatchObject({ entregas: 3, cotadas: 2, erros: 1, total: 63.5, sp: { n: 1, total: 22 }, fora: { n: 1, total: 41.5 } });
    expect(r.porFonte.MELHOR_ENVIO).toEqual({ n: 1, total: 41.5 });
  });
});

import { lerParametros, precoCobrar } from "../src/lib/cotacao-lote";
describe("frete a cobrar", () => {
  it("aplica margem e arredondamento sobre o frete real", () => {
    expect(precoCobrar(12.07, { margem_pct: 0, arredondar: 0 })).toBe(12.07);
    expect(precoCobrar(12.07, { margem_pct: 10, arredondar: 0 })).toBe(13.28);
    expect(precoCobrar(12.07, { margem_pct: 10, arredondar: 1 })).toBe(14);
    expect(precoCobrar(12, { margem_pct: 0, arredondar: 1 })).toBe(12);
    expect(precoCobrar(null, { margem_pct: 10 })).toBeNull();
  });
  it("lê os parâmetros com vírgula e aceita margem zero", () => {
    const p = lerParametros({ valor_declarado: "250,50", peso_kg: "0,8", margem_pct: "0", arredondar: "1", altura: "" });
    expect(p).toMatchObject({ valor_declarado: 250.5, peso_kg: 0.8, margem_pct: 0, arredondar: 1, altura: 15 });
  });
});
