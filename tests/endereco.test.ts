import { describe, expect, test } from "bun:test";
import { auditarEndereco, semelhancaRua } from "../src/lib/endereco";

describe("auditoria de endereço × CEP", () => {
  test("abreviação, nome cortado, acento e erro pequeno batem com o CEP", () => {
    expect(semelhancaRua("RUA HUNGRIA", "Rua Hungria")).toBe(1);
    expect(semelhancaRua("RUA OCTAVIO DE MORAES LOP", "Rua Octávio de Moraes Lopes")).toBe(1);
    expect(semelhancaRua("R DR LUIZ G PINTO SARAIVA", "Rua Doutor Luiz Gomes Pinto Saraiva")).toBeGreaterThanOrEqual(0.8);
    expect(semelhancaRua("CEL. ARTUR DE P FERREIRA", "Rua Coronel Artur de Paula Ferreira")).toBeGreaterThanOrEqual(0.8);
    expect(semelhancaRua("alameda Afonso Schimidt", "Alameda Afonso Schmidt")).toBe(1);
    expect(semelhancaRua("CALIFORNIA", "Rua Califórnia")).toBe(1);
    expect(semelhancaRua("AV IBIRAPUERA EMP EVORA", "Avenida Ibirapuera")).toBe(1);
  });
  test("rua diferente do CEP é apontada", () => {
    expect(semelhancaRua("Rua Augusta", "Rua Hungria")).toBe(0);
    const a = auditarEndereco({ endereco: "Rua Augusta", cidade: "São Paulo" }, { logradouro: "Rua Hungria", bairro: "Jardim Europa", cidade: "São Paulo", uf: "SP" });
    expect(a.status).toBe("DIVERGENTE");
  });
  test("confere: localiza pelo nome oficial do CEP", () => {
    const a = auditarEndereco({ endereco: "R DOS GUAXINS", cidade: "SAO PAULO" }, { logradouro: "Rua dos Guaxins", bairro: "Planalto Paulista", cidade: "São Paulo", uf: "SP" });
    expect(a.status).toBe("OK"); expect(a.rua).toBe("Rua dos Guaxins");
    expect(auditarEndereco({ endereco: "x", cidade: "Campinas" }, { logradouro: "Rua A", bairro: null, cidade: "São Paulo", uf: "SP" }).status).toBe("CIDADE_DIVERGENTE");
    expect(auditarEndereco({ endereco: "x" }, null).status).toBe("CEP_INVALIDO");
    expect(auditarEndereco({ endereco: "Rua B", cidade: "Salto" }, { logradouro: null, bairro: null, cidade: "Salto", uf: "SP" }).status).toBe("CEP_GERAL");
  });
});
