import { describe, expect, it } from "bun:test";
import { embalagemSchema } from "../src/lib/logistica-embalagens";
const base = { nome: "Isopor", tipo: "isopor", capacidade_kg: "", custo: "19,90", ativo: true };
describe("cadastro de embalagens", () => {
  it("valida inclusão com custo decimal e capacidade opcional", () => { expect(embalagemSchema.parse(base)).toEqual({ ...base, capacidade_kg: null, custo: 19.9 }); });
  it("valida edição e preserva identificação e status", () => { const id = "404553aa-3306-42d3-aafb-5a62a8731933"; expect(embalagemSchema.parse({ ...base, id, capacidade_kg: "8,5", ativo: false })).toEqual({ ...base, id, capacidade_kg: 8.5, custo: 19.9, ativo: false }); });
  it("recusa nome vazio", () => { expect(embalagemSchema.safeParse({ ...base, nome: "  " }).success).toBe(false); });
  it("recusa custos inválidos", () => { for (const custo of ["", "abc", "-1", Infinity]) expect(embalagemSchema.safeParse({ ...base, custo }).success).toBe(false); });
  it("recusa capacidade não positiva ou inválida", () => { for (const capacidade_kg of ["0", "-1", "abc"]) expect(embalagemSchema.safeParse({ ...base, capacidade_kg }).success).toBe(false); });
  it("recusa tipos não cadastrados", () => { expect(embalagemSchema.safeParse({ ...base, tipo: "invalido" }).success).toBe(false); });
});
