import { createFileRoute } from '@tanstack/react-router'

// Notas pendentes — enviadas pela automação (Enviar_NotasPendentes_API.ps1) a partir de Recebimento_SP.xlsx:
//   recebimento: aba "Recebimento" (notas pendentes de recebimento/lançamento)
//   faturamento: aba "Faturamento Pendente" (pedidos pendentes de integração/faturamento)
// Cada lista enviada é a foto atual: o que não veio de novo é marcado como resolvido.
// Uma lista ausente do corpo não é alterada (dá para mandar só uma delas).

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, x-import-key',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
}

function txt(v: unknown): string {
  return v === undefined || v === null ? '' : String(v).trim()
}

// Datas: número serial do Excel, dd/mm/aaaa ou ISO → aaaa-mm-dd.
function toIsoDate(v: unknown): string {
  if (v == null || v === '') return ''
  if (typeof v === 'number' || /^\d+(\.\d+)?$/.test(String(v).trim())) {
    const n = Number(v)
    const d = new Date(Math.round((n - 25569) * 86400_000))
    return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10)
  }
  const s = String(v).trim()
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/)
  if (br) return `${br[3]}-${br[2]}-${br[1]}`
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (iso) return iso[0].slice(0, 10)
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10)
}

// Números do Excel chegam como 6161 ou 6161.0; NF/série mantêm os zeros à esquerda (são texto na planilha).
function inteiro(v: unknown): string {
  const s = txt(v)
  return /^\d+\.0+$/.test(s) ? s.replace(/\.0+$/, '') : s
}

function num(v: unknown): string {
  const s = txt(v).replace(',', '.')
  return s === '' || Number.isNaN(Number(s)) ? '' : s
}

type Rec = Record<string, unknown>

export const Route = createFileRoute('/api/public/import-notas-pendentes')({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),
      GET: async () => json({ error: 'método não permitido' }, 405),
      PUT: async () => json({ error: 'método não permitido' }, 405),
      DELETE: async () => json({ error: 'método não permitido' }, 405),
      PATCH: async () => json({ error: 'método não permitido' }, 405),
      POST: async ({ request }) => {
        const chave = process.env['IMPORT_API_KEY']
        const header = request.headers.get('x-import-key')
        if (!chave || !header || header !== chave) return json({ error: 'não autorizado' }, 401)

        let body: { recebimento?: Rec[]; faturamento?: Rec[] }
        try {
          body = (await request.json()) as typeof body
        } catch {
          return json({ error: 'JSON inválido' }, 400)
        }
        const temReceb = Array.isArray(body?.recebimento)
        const temFat = Array.isArray(body?.faturamento)
        if (!temReceb && !temFat) return json({ error: 'envie "recebimento" e/ou "faturamento" (arrays)' }, 400)

        const recebimento = temReceb
          ? body.recebimento!.map((r) => ({
              status: txt(r.status ?? r['Status']),
              lanc_interno: inteiro(r.lanc_interno ?? r['LancInterno']),
              nr_nf: txt(r.nr_nf ?? r['Nr_NF']),
              serie: txt(r.serie ?? r['Serie']),
              rsocial: txt(r.rsocial ?? r['Rsocial']),
              dt_emissao: toIsoDate(r.dt_emissao ?? r['Dt_Emissao']),
              comentario: txt(r.comentario ?? r['Comentario']),
              dias_em_aberto: inteiro(num(r.dias_em_aberto ?? r['Dias em Aberto'])),
            }))
          : null
        const faturamento = temFat
          ? body.faturamento!.map((r) => ({
              comentario: txt(r.comentario ?? r['Comentario']),
              descricao: txt(r.descricao ?? r['Descricao']),
              id_pedido: inteiro(r.id_pedido),
              cliente: txt(r.cliente),
              produto: inteiro(r.produto),
              qtd: num(r.qtd),
            }))
          : null

        try {
          const { supabaseAdmin } = await import('@/integrations/supabase/client.server')
          const resultado: Record<string, unknown> = {}
          if (recebimento) {
            const { data, error } = await (supabaseAdmin as any).rpc('notas_pendentes_aplicar', { p_tipo: 'recebimento', p_linhas: recebimento })
            if (error) throw error
            resultado.recebimento = data
          }
          if (faturamento) {
            const { data, error } = await (supabaseAdmin as any).rpc('notas_pendentes_aplicar', { p_tipo: 'faturamento', p_linhas: faturamento })
            if (error) throw error
            resultado.faturamento = data
          }
          return json(resultado)
        } catch (e) {
          console.error('[import-notas-pendentes]', e)
          return json({ error: (e as Error).message ?? 'erro interno' }, 500)
        }
      },
    },
  },
})
