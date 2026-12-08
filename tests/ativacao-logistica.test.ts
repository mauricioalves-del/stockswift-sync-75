import { describe, expect, it } from "bun:test";
import { kmPrevistoEvento, pendenciasLogistica } from "../src/lib/ativacao-logistica";

describe("kmPrevistoEvento", () => {
  it("ida e volta em duas viagens (abastecimento e retirada) × R$/km", () => {
    expect(kmPrevistoEvento(18.4, 19.1, 4)).toEqual({ km: 75, valorKm: 4, valor: 300 });
    expect(kmPrevistoEvento(10.05, 10.05, 0).valor).toBe(0);
  });
});

describe("pendenciasLogistica", () => {
  const ok = { local: "Expo", entrega_cep: "02055-000", entrega_endereco: "Rua X", entrega_numero: "10", entrega_cidade: "São Paulo", entrega_uf: "SP", contato_nome: "Ana", contato_telefone: "(11) 98888-7777", data_inicio: "2027-01-10", data_fim: "2027-01-12", data_entrega: "2027-01-09", data_retirada: "2027-01-12" };
  it("completo não tem pendência", () => expect(pendenciasLogistica(ok)).toEqual([]));
  it("aponta o que falta e datas fora do evento", () => {
    const p = pendenciasLogistica({ ...ok, entrega_cep: "0205", contato_telefone: "9888", data_entrega: "2027-01-11", data_retirada: "2027-01-11" });
    expect(p).toEqual(["CEP", "telefone do contato com DDD", "entrega até o início do evento", "retirada no fim do evento ou depois"]);
  });
});
