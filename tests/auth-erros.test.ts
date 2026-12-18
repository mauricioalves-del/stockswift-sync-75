import { describe, expect, it } from "vitest";
import { comNovaTentativa, ehFalhaDeRede, mensagemAuth, MSG_SEM_CONEXAO } from "../src/lib/auth-erros";

describe("erros de acesso", () => {
  it("troca 'Failed to fetch' por aviso de conexão em português", () => {
    expect(mensagemAuth({ message: "Failed to fetch", name: "AuthRetryableFetchError", status: 0 })).toBe(MSG_SEM_CONEXAO);
    expect(ehFalhaDeRede({ message: "Load failed" })).toBe(true);
  });

  it("senha errada não é falha de conexão", () => {
    const e = { message: "Invalid login credentials", name: "AuthApiError", status: 400 };
    expect(ehFalhaDeRede(e)).toBe(false);
    expect(mensagemAuth(e)).toBe("E-mail ou senha incorretos.");
  });

  it("tenta de novo quando a conexão falha e entra quando ela volta", async () => {
    let n = 0;
    const r = await comNovaTentativa(async () => (++n < 3 ? { error: { message: "Failed to fetch", name: "AuthRetryableFetchError" } } : { error: null }), { esperaMs: 1 });
    expect(n).toBe(3);
    expect(r.error).toBeNull();
  });

  it("não repete quando o servidor recusa a senha", async () => {
    let n = 0;
    const r = await comNovaTentativa(async () => { n++; return { error: { message: "Invalid login credentials", name: "AuthApiError" } }; }, { esperaMs: 1 });
    expect(n).toBe(1);
    expect(r.error?.message).toBe("Invalid login credentials");
  });

  it("desiste após três falhas de conexão, inclusive quando a chamada lança erro", async () => {
    let n = 0;
    const r = await comNovaTentativa<{ error: null }>(async () => { n++; throw new TypeError("Failed to fetch"); }, { esperaMs: 1 });
    expect(n).toBe(3);
    expect(mensagemAuth(r.error)).toBe(MSG_SEM_CONEXAO);
  });
});
