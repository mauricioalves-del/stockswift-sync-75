// Tradução dos erros de acesso e nova tentativa automática quando a conexão falha.

type ErroAuth = { message?: string; name?: string; status?: number } | null | undefined;

const REDE = /failed to fetch|load failed|networkerror|network request failed|fetch failed|err_network|timeout|timed out/i;

/** Falha de conexão (o pedido não chegou ao servidor), e não recusa do servidor. */
export function ehFalhaDeRede(erro: ErroAuth): boolean {
  if (!erro) return false;
  if (erro.name === "AuthRetryableFetchError" || erro.name === "TypeError") return true;
  return REDE.test(erro.message ?? "");
}

export const MSG_SEM_CONEXAO =
  "Não foi possível conectar ao servidor. Verifique sua internet, desative bloqueador de anúncios ou VPN e tente novamente.";

/** Mensagem em português para o erro devolvido no acesso. */
export function mensagemAuth(erro: ErroAuth): string {
  if (ehFalhaDeRede(erro)) return MSG_SEM_CONEXAO;
  const m = erro?.message ?? "";
  if (/invalid login credentials/i.test(m)) return "E-mail ou senha incorretos.";
  if (/email not confirmed/i.test(m)) return "E-mail ainda não confirmado. Abra o link enviado para a sua caixa de entrada.";
  if (/user already registered/i.test(m)) return "Este e-mail já está cadastrado. Use a aba Entrar.";
  if (/rate limit|too many requests/i.test(m) || erro?.status === 429) return "Muitas tentativas seguidas. Aguarde um minuto e tente de novo.";
  if (/password should be at least/i.test(m)) return "A senha é muito curta.";
  return m || "Não foi possível concluir o acesso. Tente novamente.";
}

const esperar = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

/**
 * Repete a chamada só quando a falha é de conexão; recusas do servidor
 * (senha errada, e-mail não confirmado) voltam na primeira resposta.
 */
export async function comNovaTentativa<T extends { error: ErroAuth }>(
  chamar: () => Promise<T>,
  opcoes: { tentativas?: number; esperaMs?: number } = {},
): Promise<{ error: ErroAuth; resultado?: T }> {
  const tentativas = opcoes.tentativas ?? 3;
  const esperaMs = opcoes.esperaMs ?? 800;
  let ultimo: ErroAuth = null;
  for (let i = 0; i < tentativas; i++) {
    if (i > 0) await esperar(esperaMs * i);
    try {
      const resultado = await chamar();
      if (!ehFalhaDeRede(resultado.error)) return { error: resultado.error, resultado };
      ultimo = resultado.error;
    } catch (e) {
      ultimo = e instanceof Error ? { message: e.message, name: e.name } : { message: String(e) };
      if (!ehFalhaDeRede(ultimo)) return { error: ultimo };
    }
  }
  return { error: ultimo };
}
