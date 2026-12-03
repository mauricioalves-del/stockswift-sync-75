import { expect, test } from "bun:test";
import { destinoRecontagem, participaRecontagem, recontagemValida, validarPlanejamentoAuditado } from "../src/lib/inventario-recontagem";

const a = { key: "a", nome: "Dupla A", conta: true, reconta: false, recontadaPor: "", membro2: "u2" };
const b = { key: "b", nome: "Dupla B", conta: true, reconta: false, recontadaPor: "" };

test("Sem escolha a recontagem é automática (outra dupla livre)", () => {
  expect(destinoRecontagem(a)).toBe("");
  expect(recontagemValida(a, [a, b])).toBe(true);
  expect(recontagemValida(a, [a])).toBe(false);
});

test("A própria dupla só reconta no modo dividir a dupla, com 2 integrantes", () => {
  const propria = { ...a, recontadaPor: "a" };
  expect(recontagemValida(propria, [propria, b], "outra_dupla")).toBe(false);
  expect(recontagemValida(propria, [propria], "dividir_dupla")).toBe(true);
  expect(recontagemValida({ ...b, recontadaPor: "b" }, [b], "dividir_dupla")).toBe(false);
});

test("Outra dupla definida no planejamento passa a participar da recontagem", () => {
  const externa = { ...a, recontadaPor: "b" };
  expect(destinoRecontagem(externa)).toBe("b");
  expect(recontagemValida(externa, [externa, b])).toBe(true);
  expect(participaRecontagem(b, [externa, b])).toBe(true);
  expect(recontagemValida({ ...a, recontadaPor: "z" }, [a, b])).toBe(false);
});

test("Planejamento auditado valida número de duplas e responsável da 3ª", () => {
  expect(validarPlanejamentoAuditado([a], "outra_dupla", "")).toMatch(/2 duplas/);
  expect(validarPlanejamentoAuditado([a], "dividir_dupla", "")).toBeNull();
  expect(validarPlanejamentoAuditado([a, b], "outra_dupla", "b")).toBeNull();
  expect(validarPlanejamentoAuditado([a, b], "outra_dupla", "x")).toMatch(/3ª/);
});
