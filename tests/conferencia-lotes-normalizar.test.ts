import { describe, expect, it } from "bun:test";
import { normalizarLotes, totalLotes } from "../src/lib/conferencia-movimentados-lotes";

describe("normalizarLotes", () => {
  it("completa lotes gravados no servidor (sem chave e enderecosWms)", () => {
    const l = normalizarLotes([
      { lote: "L1", validade: "2027-01-01", endereco: "D5", sistema: 100, contagem: 90, novo: false },
      { lote: "X9", validade: null, endereco: "", sistema: 0, contagem: 3, novo: true },
    ])!;
    expect(l[0]).toMatchObject({ chave: "sis:L1", enderecosWms: ["D5"], contagem: 90 });
    expect(l[1]).toMatchObject({ chave: "novo:1", enderecosWms: [], novo: true });
    expect(totalLotes(l)).toBe(93);
  });
  it("chaves únicas e entrada inválida", () => {
    const l = normalizarLotes([{ lote: "A" }, { lote: "A" }])!;
    expect(new Set(l.map((x) => x.chave)).size).toBe(2);
    expect(l[0].contagem).toBeNull();
    expect(normalizarLotes(null)).toBeNull();
  });
});
