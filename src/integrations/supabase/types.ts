export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      abast_cargas: {
        Row: {
          arquivo: string | null
          criado_em: string
          id: string
          payload: Json | null
          resumo: Json | null
          usuario: string | null
        }
        ComputedFields: never
        Insert: {
          arquivo?: string | null
          criado_em?: string
          id?: string
          payload?: Json | null
          resumo?: Json | null
          usuario?: string | null
        }
        Update: {
          arquivo?: string | null
          criado_em?: string
          id?: string
          payload?: Json | null
          resumo?: Json | null
          usuario?: string | null
        }
        Relationships: []
      }
      abast_cd_ajustes: {
        Row: {
          acao: string
          ativo: boolean
          categoria: string | null
          classe: string | null
          criado_em: string
          criado_nome: string | null
          criado_por: string | null
          descricao: string | null
          desfeito_em: string | null
          desfeito_nome: string | null
          desfeito_por: string | null
          id: string
          motivo: string
          sku: string
        }
        ComputedFields: never
        Insert: {
          acao: string
          ativo?: boolean
          categoria?: string | null
          classe?: string | null
          criado_em?: string
          criado_nome?: string | null
          criado_por?: string | null
          descricao?: string | null
          desfeito_em?: string | null
          desfeito_nome?: string | null
          desfeito_por?: string | null
          id?: string
          motivo: string
          sku: string
        }
        Update: {
          acao?: string
          ativo?: boolean
          categoria?: string | null
          classe?: string | null
          criado_em?: string
          criado_nome?: string | null
          criado_por?: string | null
          descricao?: string | null
          desfeito_em?: string | null
          desfeito_nome?: string | null
          desfeito_por?: string | null
          id?: string
          motivo?: string
          sku?: string
        }
        Relationships: []
      }
      abast_classificacoes_portfolio: {
        Row: {
          arquivo: string | null
          autor_id: string
          classe: string
          classe_anterior: string | null
          descricao: string
          id: string
          importacao_id: string
          inicio_inovacao: string | null
          registrado_em: string
          sku: string
          vigencia: string
        }
        ComputedFields: never
        Insert: {
          arquivo?: string | null
          autor_id: string
          classe: string
          classe_anterior?: string | null
          descricao: string
          id?: string
          importacao_id: string
          inicio_inovacao?: string | null
          registrado_em?: string
          sku: string
          vigencia: string
        }
        Update: {
          arquivo?: string | null
          autor_id?: string
          classe?: string
          classe_anterior?: string | null
          descricao?: string
          id?: string
          importacao_id?: string
          inicio_inovacao?: string | null
          registrado_em?: string
          sku?: string
          vigencia?: string
        }
        Relationships: []
      }
      abast_config: {
        Row: {
          atualizado_em: string
          chave: string
          valor: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          chave: string
          valor: string
        }
        Update: {
          atualizado_em?: string
          chave?: string
          valor?: string
        }
        Relationships: []
      }
      abast_consenso: {
        Row: {
          arquivo: string | null
          canal: string
          carregado_em: string
          id_produto: string
          linha: string | null
          loja: string
          mes: string
          produto: string | null
          tipo: string | null
          unidades: number
        }
        ComputedFields: never
        Insert: {
          arquivo?: string | null
          canal?: string
          carregado_em?: string
          id_produto: string
          linha?: string | null
          loja: string
          mes: string
          produto?: string | null
          tipo?: string | null
          unidades: number
        }
        Update: {
          arquivo?: string | null
          canal?: string
          carregado_em?: string
          id_produto?: string
          linha?: string | null
          loja?: string
          mes?: string
          produto?: string | null
          tipo?: string | null
          unidades?: number
        }
        Relationships: [
          {
            foreignKeyName: "abast_consenso_loja_fkey"
            columns: ["loja"]
            isOneToOne: false
            referencedRelation: "abast_lojas"
            referencedColumns: ["codigo"]
          },
        ]
      }
      abast_disp_arquivo_20261014: {
        Row: {
          a_caminho: number | null
          abaixo_exposicao: boolean | null
          categoria: string | null
          causa: string | null
          classe: string | null
          data: string | null
          demanda_dia: number | null
          descricao: string | null
          elegivel: boolean | null
          em_ruptura: boolean | null
          estoque: number | null
          exposicao: number | null
          familia: string | null
          id_produto: string | null
          loja: string | null
          preco: number | null
          registrado_em: string | null
          saldo_cd: number | null
          venda_perdida_rs: number | null
          venda_perdida_un: number | null
          vendas_dia: number | null
        }
        ComputedFields: never
        Insert: {
          a_caminho?: number | null
          abaixo_exposicao?: boolean | null
          categoria?: string | null
          causa?: string | null
          classe?: string | null
          data?: string | null
          demanda_dia?: number | null
          descricao?: string | null
          elegivel?: boolean | null
          em_ruptura?: boolean | null
          estoque?: number | null
          exposicao?: number | null
          familia?: string | null
          id_produto?: string | null
          loja?: string | null
          preco?: number | null
          registrado_em?: string | null
          saldo_cd?: number | null
          venda_perdida_rs?: number | null
          venda_perdida_un?: number | null
          vendas_dia?: number | null
        }
        Update: {
          a_caminho?: number | null
          abaixo_exposicao?: boolean | null
          categoria?: string | null
          causa?: string | null
          classe?: string | null
          data?: string | null
          demanda_dia?: number | null
          descricao?: string | null
          elegivel?: boolean | null
          em_ruptura?: boolean | null
          estoque?: number | null
          exposicao?: number | null
          familia?: string | null
          id_produto?: string | null
          loja?: string | null
          preco?: number | null
          registrado_em?: string | null
          saldo_cd?: number | null
          venda_perdida_rs?: number | null
          venda_perdida_un?: number | null
          vendas_dia?: number | null
        }
        Relationships: []
      }
      abast_disponibilidade_diaria: {
        Row: {
          a_caminho: number | null
          abaixo_exposicao: boolean
          categoria: string | null
          causa: string | null
          classe: string | null
          data: string
          demanda_dia: number | null
          descricao: string | null
          elegivel: boolean
          em_ruptura: boolean
          estoque: number
          exposicao: number | null
          familia: string | null
          id_produto: string
          loja: string
          preco: number | null
          registrado_em: string
          saldo_cd: number | null
          venda_perdida_rs: number | null
          venda_perdida_un: number | null
          vendas_dia: number | null
        }
        ComputedFields: never
        Insert: {
          a_caminho?: number | null
          abaixo_exposicao: boolean
          categoria?: string | null
          causa?: string | null
          classe?: string | null
          data: string
          demanda_dia?: number | null
          descricao?: string | null
          elegivel?: boolean
          em_ruptura: boolean
          estoque: number
          exposicao?: number | null
          familia?: string | null
          id_produto: string
          loja: string
          preco?: number | null
          registrado_em?: string
          saldo_cd?: number | null
          venda_perdida_rs?: number | null
          venda_perdida_un?: number | null
          vendas_dia?: number | null
        }
        Update: {
          a_caminho?: number | null
          abaixo_exposicao?: boolean
          categoria?: string | null
          causa?: string | null
          classe?: string | null
          data?: string
          demanda_dia?: number | null
          descricao?: string | null
          elegivel?: boolean
          em_ruptura?: boolean
          estoque?: number
          exposicao?: number | null
          familia?: string | null
          id_produto?: string
          loja?: string
          preco?: number | null
          registrado_em?: string
          saldo_cd?: number | null
          venda_perdida_rs?: number | null
          venda_perdida_un?: number | null
          vendas_dia?: number | null
        }
        Relationships: []
      }
      abast_lojas: {
        Row: {
          almoxarifado: string
          ativo: boolean
          codigo: string
          created_at: string
          empresa_erp: string | null
          janela_dias: number
          nome: string
          ordem: number
          vendedores: string[]
        }
        ComputedFields: never
        Insert: {
          almoxarifado: string
          ativo?: boolean
          codigo: string
          created_at?: string
          empresa_erp?: string | null
          janela_dias?: number
          nome: string
          ordem?: number
          vendedores?: string[]
        }
        Update: {
          almoxarifado?: string
          ativo?: boolean
          codigo?: string
          created_at?: string
          empresa_erp?: string | null
          janela_dias?: number
          nome?: string
          ordem?: number
          vendedores?: string[]
        }
        Relationships: []
      }
      abast_materiais_consumo: {
        Row: {
          ativo: boolean
          categoria: string
          criado_em: string
          descricao: string
          id: number
          ordem: number
          sku: string | null
          subcategoria: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          categoria: string
          criado_em?: string
          descricao: string
          id?: number
          ordem?: number
          sku?: string | null
          subcategoria: string
        }
        Update: {
          ativo?: boolean
          categoria?: string
          criado_em?: string
          descricao?: string
          id?: number
          ordem?: number
          sku?: string | null
          subcategoria?: string
        }
        Relationships: []
      }
      abast_param_cobertura: {
        Row: {
          atualizado_em: string
          dias_ideal: number | null
          dias_max: number | null
          dias_min: number | null
          dias_seguranca: number | null
          escopo: string
          valor: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          dias_ideal?: number | null
          dias_max?: number | null
          dias_min?: number | null
          dias_seguranca?: number | null
          escopo: string
          valor: string
        }
        Update: {
          atualizado_em?: string
          dias_ideal?: number | null
          dias_max?: number | null
          dias_min?: number | null
          dias_seguranca?: number | null
          escopo?: string
          valor?: string
        }
        Relationships: []
      }
      abast_pedido_itens: {
        Row: {
          aceito: boolean | null
          caixa: number | null
          descricao: string | null
          id: string
          id_produto: string
          origem: string
          pedido_id: string
          qtd_pedida: number
          qtd_separada: number | null
          qtd_sugerida: number | null
        }
        ComputedFields: never
        Insert: {
          aceito?: boolean | null
          caixa?: number | null
          descricao?: string | null
          id?: string
          id_produto: string
          origem?: string
          pedido_id: string
          qtd_pedida: number
          qtd_separada?: number | null
          qtd_sugerida?: number | null
        }
        Update: {
          aceito?: boolean | null
          caixa?: number | null
          descricao?: string | null
          id?: string
          id_produto?: string
          origem?: string
          pedido_id?: string
          qtd_pedida?: number
          qtd_separada?: number | null
          qtd_sugerida?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "abast_pedido_itens_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "abast_pedidos"
            referencedColumns: ["id"]
          },
        ]
      }
      abast_pedidos: {
        Row: {
          aprov_comercial_em: string | null
          aprov_comercial_nome: string | null
          aprov_comercial_obs: string | null
          aprov_comercial_por: string | null
          aprov_comercial_resultado: string | null
          aprov_diretor_decisao: string | null
          aprov_diretor_em: string | null
          aprov_diretor_nome: string | null
          aprov_diretor_obs: string | null
          aprov_diretor_por: string | null
          atualizado_em: string
          atualizado_por: string | null
          base_demanda: string | null
          cancelado_em: string | null
          cancelado_nome: string | null
          cancelado_por: string | null
          criado_em: string
          criado_por: string | null
          edicoes: NonNullable<Json>
          historico_status: NonNullable<Json>
          id: string
          loja: string
          loja_origem: string | null
          numero: number
          observacao: string | null
          requisicao_id: string | null
          requisicao_numero: string | null
          status: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          aprov_comercial_em?: string | null
          aprov_comercial_nome?: string | null
          aprov_comercial_obs?: string | null
          aprov_comercial_por?: string | null
          aprov_comercial_resultado?: string | null
          aprov_diretor_decisao?: string | null
          aprov_diretor_em?: string | null
          aprov_diretor_nome?: string | null
          aprov_diretor_obs?: string | null
          aprov_diretor_por?: string | null
          atualizado_em?: string
          atualizado_por?: string | null
          base_demanda?: string | null
          cancelado_em?: string | null
          cancelado_nome?: string | null
          cancelado_por?: string | null
          criado_em?: string
          criado_por?: string | null
          edicoes?: NonNullable<Json>
          historico_status?: NonNullable<Json>
          id?: string
          loja: string
          loja_origem?: string | null
          numero?: never
          observacao?: string | null
          requisicao_id?: string | null
          requisicao_numero?: string | null
          status?: string
          tipo?: string
        }
        Update: {
          aprov_comercial_em?: string | null
          aprov_comercial_nome?: string | null
          aprov_comercial_obs?: string | null
          aprov_comercial_por?: string | null
          aprov_comercial_resultado?: string | null
          aprov_diretor_decisao?: string | null
          aprov_diretor_em?: string | null
          aprov_diretor_nome?: string | null
          aprov_diretor_obs?: string | null
          aprov_diretor_por?: string | null
          atualizado_em?: string
          atualizado_por?: string | null
          base_demanda?: string | null
          cancelado_em?: string | null
          cancelado_nome?: string | null
          cancelado_por?: string | null
          criado_em?: string
          criado_por?: string | null
          edicoes?: NonNullable<Json>
          historico_status?: NonNullable<Json>
          id?: string
          loja?: string
          loja_origem?: string | null
          numero?: never
          observacao?: string | null
          requisicao_id?: string | null
          requisicao_numero?: string | null
          status?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "abast_pedidos_loja_fkey"
            columns: ["loja"]
            isOneToOne: false
            referencedRelation: "abast_lojas"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "abast_pedidos_requisicao_id_fkey"
            columns: ["requisicao_id"]
            isOneToOne: false
            referencedRelation: "requisicoes"
            referencedColumns: ["id"]
          },
        ]
      }
      abast_produto: {
        Row: {
          atualizado_em: string
          descricao: string | null
          full_case: number | null
          id_produto: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          descricao?: string | null
          full_case?: number | null
          id_produto: string
        }
        Update: {
          atualizado_em?: string
          descricao?: string | null
          full_case?: number | null
          id_produto?: string
        }
        Relationships: []
      }
      abast_produto_loja: {
        Row: {
          ativo_sortimento: boolean
          atualizado_em: string
          categoria: string | null
          exposicao: number | null
          id_produto: string
          loja: string
          malha_mes: string | null
          pedido_planilha: number | null
          tipo_produto: string | null
          venda_dia: number | null
          venda_malha: number | null
          vendas_30d: number | null
        }
        ComputedFields: never
        Insert: {
          ativo_sortimento?: boolean
          atualizado_em?: string
          categoria?: string | null
          exposicao?: number | null
          id_produto: string
          loja: string
          malha_mes?: string | null
          pedido_planilha?: number | null
          tipo_produto?: string | null
          venda_dia?: number | null
          venda_malha?: number | null
          vendas_30d?: number | null
        }
        Update: {
          ativo_sortimento?: boolean
          atualizado_em?: string
          categoria?: string | null
          exposicao?: number | null
          id_produto?: string
          loja?: string
          malha_mes?: string | null
          pedido_planilha?: number | null
          tipo_produto?: string | null
          venda_dia?: number | null
          venda_malha?: number | null
          vendas_30d?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "abast_produto_loja_loja_fkey"
            columns: ["loja"]
            isOneToOne: false
            referencedRelation: "abast_lojas"
            referencedColumns: ["codigo"]
          },
        ]
      }
      abast_signatarios: {
        Row: {
          ativo: boolean
          designado_em: string
          designado_por: string | null
          funcao: string
          nome: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          designado_em?: string
          designado_por?: string | null
          funcao: string
          nome?: string | null
          user_id: string
        }
        Update: {
          ativo?: boolean
          designado_em?: string
          designado_por?: string | null
          funcao?: string
          nome?: string | null
          user_id?: string
        }
        Relationships: []
      }
      abast_validacoes_portfolio: {
        Row: {
          aprovado_em: string
          aprovador_id: string
          aprovador_nome: string | null
          competencia: string
          desfeita_em: string | null
          desfeita_por: string | null
          diff: NonNullable<Json>
          id: string
          itens: NonNullable<Json>
          loja: string
          motivo_desfazer: string | null
          observacao: string | null
          origem_upload: NonNullable<Json>
          status: string
          totais: NonNullable<Json>
          versao: number
        }
        ComputedFields: never
        Insert: {
          aprovado_em?: string
          aprovador_id: string
          aprovador_nome?: string | null
          competencia: string
          desfeita_em?: string | null
          desfeita_por?: string | null
          diff?: NonNullable<Json>
          id?: string
          itens: NonNullable<Json>
          loja: string
          motivo_desfazer?: string | null
          observacao?: string | null
          origem_upload?: NonNullable<Json>
          status?: string
          totais: NonNullable<Json>
          versao: number
        }
        Update: {
          aprovado_em?: string
          aprovador_id?: string
          aprovador_nome?: string | null
          competencia?: string
          desfeita_em?: string | null
          desfeita_por?: string | null
          diff?: NonNullable<Json>
          id?: string
          itens?: NonNullable<Json>
          loja?: string
          motivo_desfazer?: string | null
          observacao?: string | null
          origem_upload?: NonNullable<Json>
          status?: string
          totais?: NonNullable<Json>
          versao?: number
        }
        Relationships: []
      }
      acoes_obsoleto: {
        Row: {
          almoxarifado: string | null
          concluido_em: string | null
          created_at: string
          criado_por: string | null
          custo_unitario: number
          data_acao: string
          descricao: string | null
          dias_sem_mov: number | null
          faixa: string | null
          id: string
          id_produto: string
          lote: string | null
          observacao: string | null
          quantidade: number
          responsavel_id: string | null
          responsavel_label: string | null
          saving_recuperado: number
          status: string
          tipo_acao_id: string | null
          updated_at: string
          valor_em_risco: number
          valor_recuperado: number
        }
        ComputedFields: never
        Insert: {
          almoxarifado?: string | null
          concluido_em?: string | null
          created_at?: string
          criado_por?: string | null
          custo_unitario?: number
          data_acao?: string
          descricao?: string | null
          dias_sem_mov?: number | null
          faixa?: string | null
          id?: string
          id_produto: string
          lote?: string | null
          observacao?: string | null
          quantidade?: number
          responsavel_id?: string | null
          responsavel_label?: string | null
          saving_recuperado?: number
          status?: string
          tipo_acao_id?: string | null
          updated_at?: string
          valor_em_risco?: number
          valor_recuperado?: number
        }
        Update: {
          almoxarifado?: string | null
          concluido_em?: string | null
          created_at?: string
          criado_por?: string | null
          custo_unitario?: number
          data_acao?: string
          descricao?: string | null
          dias_sem_mov?: number | null
          faixa?: string | null
          id?: string
          id_produto?: string
          lote?: string | null
          observacao?: string | null
          quantidade?: number
          responsavel_id?: string | null
          responsavel_label?: string | null
          saving_recuperado?: number
          status?: string
          tipo_acao_id?: string | null
          updated_at?: string
          valor_em_risco?: number
          valor_recuperado?: number
        }
        Relationships: [
          {
            foreignKeyName: "acoes_obsoleto_tipo_acao_id_fkey"
            columns: ["tipo_acao_id"]
            isOneToOne: false
            referencedRelation: "tipos_acao_obsoleto"
            referencedColumns: ["id"]
          },
        ]
      }
      alertas_assinatura_envios: {
        Row: {
          data_ref: string
          email: string
          enviado_em: string
          erro: string | null
          fechamentos: number[]
          id: number
          ok: boolean
          tipo: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          data_ref: string
          email: string
          enviado_em?: string
          erro?: string | null
          fechamentos?: number[]
          id?: number
          ok: boolean
          tipo?: string
          user_id?: string | null
        }
        Update: {
          data_ref?: string
          email?: string
          enviado_em?: string
          erro?: string | null
          fechamentos?: number[]
          id?: number
          ok?: boolean
          tipo?: string
          user_id?: string | null
        }
        Relationships: []
      }
      app_config: {
        Row: {
          chave: string
          updated_at: string
          updated_by: string | null
          valor: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          chave: string
          updated_at?: string
          updated_by?: string | null
          valor: NonNullable<Json>
        }
        Update: {
          chave?: string
          updated_at?: string
          updated_by?: string | null
          valor?: NonNullable<Json>
        }
        Relationships: []
      }
      ativ_catalogo_ajustes: {
        Row: {
          acao: string
          chave: string
          descricao: string | null
          em: string
          id_produto: string
          por_nome: string | null
          unidade: string | null
        }
        ComputedFields: never
        Insert: {
          acao: string
          chave: string
          descricao?: string | null
          em?: string
          id_produto: string
          por_nome?: string | null
          unidade?: string | null
        }
        Update: {
          acao?: string
          chave?: string
          descricao?: string | null
          em?: string
          id_produto?: string
          por_nome?: string | null
          unidade?: string | null
        }
        Relationships: []
      }
      ativ_conferencia_itens: {
        Row: {
          conferencia_id: string
          descricao: string | null
          id: string
          id_produto: string
          observacao: string | null
          qtd_contada: number
          qtd_referencia: number
        }
        ComputedFields: never
        Insert: {
          conferencia_id: string
          descricao?: string | null
          id?: string
          id_produto: string
          observacao?: string | null
          qtd_contada: number
          qtd_referencia?: number
        }
        Update: {
          conferencia_id?: string
          descricao?: string | null
          id?: string
          id_produto?: string
          observacao?: string | null
          qtd_contada?: number
          qtd_referencia?: number
        }
        Relationships: [
          {
            foreignKeyName: "ativ_conferencia_itens_conferencia_id_fkey"
            columns: ["conferencia_id"]
            isOneToOne: false
            referencedRelation: "ativ_conferencias"
            referencedColumns: ["id"]
          },
        ]
      }
      ativ_conferencias: {
        Row: {
          conferente_id: string | null
          conferente_nome: string | null
          conferido_em: string
          divergentes: number
          evento_id: string
          id: string
          itens_conferidos: number
          observacao: string | null
          pedido_id: string | null
          tipo: string
        }
        ComputedFields: never
        Insert: {
          conferente_id?: string | null
          conferente_nome?: string | null
          conferido_em?: string
          divergentes?: number
          evento_id: string
          id?: string
          itens_conferidos?: number
          observacao?: string | null
          pedido_id?: string | null
          tipo: string
        }
        Update: {
          conferente_id?: string | null
          conferente_nome?: string | null
          conferido_em?: string
          divergentes?: number
          evento_id?: string
          id?: string
          itens_conferidos?: number
          observacao?: string | null
          pedido_id?: string | null
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "ativ_conferencias_evento_id_fkey"
            columns: ["evento_id"]
            isOneToOne: false
            referencedRelation: "ativ_eventos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ativ_conferencias_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "ativ_pedidos"
            referencedColumns: ["id"]
          },
        ]
      }
      ativ_eventos: {
        Row: {
          almoxarifado: string
          atualizado_em: string
          cancelado_motivo: string | null
          cliente: string | null
          contato_email: string | null
          contato_nome: string | null
          contato_telefone: string | null
          criado_em: string
          criado_por: string | null
          criado_por_nome: string | null
          data_entrega: string | null
          data_fim: string
          data_inicio: string
          data_retirada: string | null
          duracao_min: number | null
          entrega_bairro: string | null
          entrega_cep: string | null
          entrega_cidade: string | null
          entrega_complemento: string | null
          entrega_endereco: string | null
          entrega_lat: number | null
          entrega_lng: number | null
          entrega_numero: string | null
          entrega_uf: string | null
          id: string
          instrucoes_acesso: string | null
          janela_entrega: string | null
          janela_retirada: string | null
          km_ida: number | null
          km_previsto: number | null
          km_volta: number | null
          local: string | null
          nome: string
          numero: number
          observacao: string | null
          perfil: string
          responsavel: string | null
          rota_calculada_em: string | null
          rota_erro: string | null
          status: string
          valor_estimado: number | null
          valor_km: number | null
        }
        ComputedFields: never
        Insert: {
          almoxarifado: string
          atualizado_em?: string
          cancelado_motivo?: string | null
          cliente?: string | null
          contato_email?: string | null
          contato_nome?: string | null
          contato_telefone?: string | null
          criado_em?: string
          criado_por?: string | null
          criado_por_nome?: string | null
          data_entrega?: string | null
          data_fim: string
          data_inicio: string
          data_retirada?: string | null
          duracao_min?: number | null
          entrega_bairro?: string | null
          entrega_cep?: string | null
          entrega_cidade?: string | null
          entrega_complemento?: string | null
          entrega_endereco?: string | null
          entrega_lat?: number | null
          entrega_lng?: number | null
          entrega_numero?: string | null
          entrega_uf?: string | null
          id?: string
          instrucoes_acesso?: string | null
          janela_entrega?: string | null
          janela_retirada?: string | null
          km_ida?: number | null
          km_previsto?: number | null
          km_volta?: number | null
          local?: string | null
          nome: string
          numero?: never
          observacao?: string | null
          perfil: string
          responsavel?: string | null
          rota_calculada_em?: string | null
          rota_erro?: string | null
          status?: string
          valor_estimado?: number | null
          valor_km?: number | null
        }
        Update: {
          almoxarifado?: string
          atualizado_em?: string
          cancelado_motivo?: string | null
          cliente?: string | null
          contato_email?: string | null
          contato_nome?: string | null
          contato_telefone?: string | null
          criado_em?: string
          criado_por?: string | null
          criado_por_nome?: string | null
          data_entrega?: string | null
          data_fim?: string
          data_inicio?: string
          data_retirada?: string | null
          duracao_min?: number | null
          entrega_bairro?: string | null
          entrega_cep?: string | null
          entrega_cidade?: string | null
          entrega_complemento?: string | null
          entrega_endereco?: string | null
          entrega_lat?: number | null
          entrega_lng?: number | null
          entrega_numero?: string | null
          entrega_uf?: string | null
          id?: string
          instrucoes_acesso?: string | null
          janela_entrega?: string | null
          janela_retirada?: string | null
          km_ida?: number | null
          km_previsto?: number | null
          km_volta?: number | null
          local?: string | null
          nome?: string
          numero?: never
          observacao?: string | null
          perfil?: string
          responsavel?: string | null
          rota_calculada_em?: string | null
          rota_erro?: string | null
          status?: string
          valor_estimado?: number | null
          valor_km?: number | null
        }
        Relationships: []
      }
      ativ_pedido_itens: {
        Row: {
          descricao: string | null
          id: string
          id_produto: string
          observacao: string | null
          origem: string
          pedido_id: string
          qtd_padrao: number
          qtd_pedida: number
          saldo_almox: number
          unidade: string | null
        }
        ComputedFields: never
        Insert: {
          descricao?: string | null
          id?: string
          id_produto: string
          observacao?: string | null
          origem?: string
          pedido_id: string
          qtd_padrao?: number
          qtd_pedida: number
          saldo_almox?: number
          unidade?: string | null
        }
        Update: {
          descricao?: string | null
          id?: string
          id_produto?: string
          observacao?: string | null
          origem?: string
          pedido_id?: string
          qtd_padrao?: number
          qtd_pedida?: number
          saldo_almox?: number
          unidade?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ativ_pedido_itens_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "ativ_pedidos"
            referencedColumns: ["id"]
          },
        ]
      }
      ativ_pedidos: {
        Row: {
          aprovado_em: string | null
          aprovado_por: string | null
          aprovado_por_nome: string | null
          atualizado_em: string
          cancelado_motivo: string | null
          criado_em: string
          criado_por: string | null
          criado_por_nome: string | null
          enviado_aprovacao_em: string | null
          enviado_em: string | null
          enviado_por_nome: string | null
          evento_id: string
          id: string
          numero: number
          obs_comercial: string | null
          observacao: string | null
          prazo_entrega: string
          recebido_em: string | null
          requisicao_id: string | null
          requisicao_numero: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          aprovado_em?: string | null
          aprovado_por?: string | null
          aprovado_por_nome?: string | null
          atualizado_em?: string
          cancelado_motivo?: string | null
          criado_em?: string
          criado_por?: string | null
          criado_por_nome?: string | null
          enviado_aprovacao_em?: string | null
          enviado_em?: string | null
          enviado_por_nome?: string | null
          evento_id: string
          id?: string
          numero?: never
          obs_comercial?: string | null
          observacao?: string | null
          prazo_entrega: string
          recebido_em?: string | null
          requisicao_id?: string | null
          requisicao_numero?: string | null
          status?: string
        }
        Update: {
          aprovado_em?: string | null
          aprovado_por?: string | null
          aprovado_por_nome?: string | null
          atualizado_em?: string
          cancelado_motivo?: string | null
          criado_em?: string
          criado_por?: string | null
          criado_por_nome?: string | null
          enviado_aprovacao_em?: string | null
          enviado_em?: string | null
          enviado_por_nome?: string | null
          evento_id?: string
          id?: string
          numero?: never
          obs_comercial?: string | null
          observacao?: string | null
          prazo_entrega?: string
          recebido_em?: string | null
          requisicao_id?: string | null
          requisicao_numero?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "ativ_pedidos_evento_id_fkey"
            columns: ["evento_id"]
            isOneToOne: false
            referencedRelation: "ativ_eventos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ativ_pedidos_requisicao_id_fkey"
            columns: ["requisicao_id"]
            isOneToOne: false
            referencedRelation: "requisicoes"
            referencedColumns: ["id"]
          },
        ]
      }
      ativ_perfis_importacoes: {
        Row: {
          arquivo: string | null
          id: string
          importado_em: string
          importado_por: string | null
          importado_por_nome: string | null
          linhas: number
          perfis: string[]
        }
        ComputedFields: never
        Insert: {
          arquivo?: string | null
          id?: string
          importado_em?: string
          importado_por?: string | null
          importado_por_nome?: string | null
          linhas?: number
          perfis?: string[]
        }
        Update: {
          arquivo?: string | null
          id?: string
          importado_em?: string
          importado_por?: string | null
          importado_por_nome?: string | null
          linhas?: number
          perfis?: string[]
        }
        Relationships: []
      }
      ativ_perfis_itens: {
        Row: {
          ativo: boolean
          atualizado_em: string | null
          atualizado_por_nome: string | null
          criado_em: string
          descricao: string | null
          id: string
          id_produto: string
          importacao_id: string | null
          perfil: string
          quantidade: number
          unidade: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          atualizado_em?: string | null
          atualizado_por_nome?: string | null
          criado_em?: string
          descricao?: string | null
          id?: string
          id_produto: string
          importacao_id?: string | null
          perfil: string
          quantidade: number
          unidade?: string | null
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string | null
          atualizado_por_nome?: string | null
          criado_em?: string
          descricao?: string | null
          id?: string
          id_produto?: string
          importacao_id?: string | null
          perfil?: string
          quantidade?: number
          unidade?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ativ_perfis_itens_importacao_id_fkey"
            columns: ["importacao_id"]
            isOneToOne: false
            referencedRelation: "ativ_perfis_importacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      atlas_acoes_pos_inventario: {
        Row: {
          acao_descricao: string | null
          almoxarifado: string | null
          checklist: Json | null
          concluido_em: string | null
          criado_em: string | null
          criado_por: string | null
          descricao_produto: string | null
          fechamento_id: number | null
          id: number
          item_fechamento_id: number | null
          observacao_conclusao: string | null
          origem_automatica: boolean | null
          prazo: string | null
          responsavel: string | null
          sku: string | null
          status: string | null
        }
        ComputedFields: never
        Insert: {
          acao_descricao?: string | null
          almoxarifado?: string | null
          checklist?: Json | null
          concluido_em?: string | null
          criado_em?: string | null
          criado_por?: string | null
          descricao_produto?: string | null
          fechamento_id?: number | null
          id?: number
          item_fechamento_id?: number | null
          observacao_conclusao?: string | null
          origem_automatica?: boolean | null
          prazo?: string | null
          responsavel?: string | null
          sku?: string | null
          status?: string | null
        }
        Update: {
          acao_descricao?: string | null
          almoxarifado?: string | null
          checklist?: Json | null
          concluido_em?: string | null
          criado_em?: string | null
          criado_por?: string | null
          descricao_produto?: string | null
          fechamento_id?: number | null
          id?: number
          item_fechamento_id?: number | null
          observacao_conclusao?: string | null
          origem_automatica?: boolean | null
          prazo?: string | null
          responsavel?: string | null
          sku?: string | null
          status?: string | null
        }
        Relationships: []
      }
      atlas_ajustes_inventario_oficial: {
        Row: {
          ajuste_qtd: number | null
          almoxarifado: string | null
          almoxarifado_origem: string | null
          arquivo_origem: string | null
          categoria_produto: string | null
          conta_como_ajuste_inventario: boolean | null
          criado_em: string | null
          criado_por: string | null
          custo_unitario: number | null
          descricao_produto: string | null
          dt_invent: string | null
          id: number
          id_invent: number | null
          id_lote: string | null
          inventario_flag_bruto: string | null
          lote_id: number | null
          observacao: string | null
          qtd_contagem: number | null
          qtd_sistema: number | null
          sku: string | null
          status: string | null
          valor_total: number | null
        }
        ComputedFields: never
        Insert: {
          ajuste_qtd?: number | null
          almoxarifado?: string | null
          almoxarifado_origem?: string | null
          arquivo_origem?: string | null
          categoria_produto?: string | null
          conta_como_ajuste_inventario?: boolean | null
          criado_em?: string | null
          criado_por?: string | null
          custo_unitario?: number | null
          descricao_produto?: string | null
          dt_invent?: string | null
          id?: number
          id_invent?: number | null
          id_lote?: string | null
          inventario_flag_bruto?: string | null
          lote_id?: number | null
          observacao?: string | null
          qtd_contagem?: number | null
          qtd_sistema?: number | null
          sku?: string | null
          status?: string | null
          valor_total?: number | null
        }
        Update: {
          ajuste_qtd?: number | null
          almoxarifado?: string | null
          almoxarifado_origem?: string | null
          arquivo_origem?: string | null
          categoria_produto?: string | null
          conta_como_ajuste_inventario?: boolean | null
          criado_em?: string | null
          criado_por?: string | null
          custo_unitario?: number | null
          descricao_produto?: string | null
          dt_invent?: string | null
          id?: number
          id_invent?: number | null
          id_lote?: string | null
          inventario_flag_bruto?: string | null
          lote_id?: number | null
          observacao?: string | null
          qtd_contagem?: number | null
          qtd_sistema?: number | null
          sku?: string | null
          status?: string | null
          valor_total?: number | null
        }
        Relationships: []
      }
      atlas_almoxarifados: {
        Row: {
          ativo: boolean | null
          codigo: string
          codigo_origem: string | null
          nome_exibicao: string | null
          participa_contagem_diaria: boolean | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean | null
          codigo: string
          codigo_origem?: string | null
          nome_exibicao?: string | null
          participa_contagem_diaria?: boolean | null
        }
        Update: {
          ativo?: boolean | null
          codigo?: string
          codigo_origem?: string | null
          nome_exibicao?: string | null
          participa_contagem_diaria?: boolean | null
        }
        Relationships: []
      }
      atlas_anexos_justificativa: {
        Row: {
          conteudo: string
          enviado_em: string | null
          enviado_por: string | null
          id: number
          justificativa_id: number
          nome_arquivo: string
          tamanho_bytes: number | null
          tipo_conteudo: string | null
        }
        ComputedFields: never
        Insert: {
          conteudo: string
          enviado_em?: string | null
          enviado_por?: string | null
          id?: number
          justificativa_id: number
          nome_arquivo: string
          tamanho_bytes?: number | null
          tipo_conteudo?: string | null
        }
        Update: {
          conteudo?: string
          enviado_em?: string | null
          enviado_por?: string | null
          id?: number
          justificativa_id?: number
          nome_arquivo?: string
          tamanho_bytes?: number | null
          tipo_conteudo?: string | null
        }
        Relationships: []
      }
      atlas_auditorias_fefo: {
        Row: {
          almoxarifado: string | null
          arquivo_origem: string | null
          data: string
          descricao_produto: string | null
          fonte: string
          id: number
          importado_em: string | null
          importado_por: string | null
          lote_mais_antigo_disponivel: string | null
          lote_movimentado: string | null
          movimento: string | null
          qtd_lote_mais_antigo_disponivel: number | null
          qtd_lote_movimentado: number | null
          quebra_fefo: boolean | null
          sku: string | null
          status: string | null
          validade_lote_movimentado: string | null
          validade_mais_antiga_disponivel: string | null
        }
        ComputedFields: never
        Insert: {
          almoxarifado?: string | null
          arquivo_origem?: string | null
          data: string
          descricao_produto?: string | null
          fonte: string
          id?: number
          importado_em?: string | null
          importado_por?: string | null
          lote_mais_antigo_disponivel?: string | null
          lote_movimentado?: string | null
          movimento?: string | null
          qtd_lote_mais_antigo_disponivel?: number | null
          qtd_lote_movimentado?: number | null
          quebra_fefo?: boolean | null
          sku?: string | null
          status?: string | null
          validade_lote_movimentado?: string | null
          validade_mais_antiga_disponivel?: string | null
        }
        Update: {
          almoxarifado?: string | null
          arquivo_origem?: string | null
          data?: string
          descricao_produto?: string | null
          fonte?: string
          id?: number
          importado_em?: string | null
          importado_por?: string | null
          lote_mais_antigo_disponivel?: string | null
          lote_movimentado?: string | null
          movimento?: string | null
          qtd_lote_mais_antigo_disponivel?: number | null
          qtd_lote_movimentado?: number | null
          quebra_fefo?: boolean | null
          sku?: string | null
          status?: string | null
          validade_lote_movimentado?: string | null
          validade_mais_antiga_disponivel?: string | null
        }
        Relationships: []
      }
      atlas_baixas_operacionais: {
        Row: {
          almoxarifado: string | null
          almoxarifado_origem: string | null
          atualizado_em: string | null
          data_baixa: string | null
          divergencia_vinculada_id: number | null
          hipotese_aplicada: string | null
          ia_gen_analisado_em: string | null
          ia_gen_categoria: string | null
          ia_gen_prioridade: string | null
          ia_gen_resumo: string | null
          id: number
          motivo_baixa_bruto: string | null
          origem_id: string | null
          payload_bruto: Json | null
          quantidade: number | null
          recebido_em: string | null
          sku: string | null
          solicitante_nome: string | null
          status_fluxo: string | null
          valor_total: number | null
        }
        ComputedFields: never
        Insert: {
          almoxarifado?: string | null
          almoxarifado_origem?: string | null
          atualizado_em?: string | null
          data_baixa?: string | null
          divergencia_vinculada_id?: number | null
          hipotese_aplicada?: string | null
          ia_gen_analisado_em?: string | null
          ia_gen_categoria?: string | null
          ia_gen_prioridade?: string | null
          ia_gen_resumo?: string | null
          id?: number
          motivo_baixa_bruto?: string | null
          origem_id?: string | null
          payload_bruto?: Json | null
          quantidade?: number | null
          recebido_em?: string | null
          sku?: string | null
          solicitante_nome?: string | null
          status_fluxo?: string | null
          valor_total?: number | null
        }
        Update: {
          almoxarifado?: string | null
          almoxarifado_origem?: string | null
          atualizado_em?: string | null
          data_baixa?: string | null
          divergencia_vinculada_id?: number | null
          hipotese_aplicada?: string | null
          ia_gen_analisado_em?: string | null
          ia_gen_categoria?: string | null
          ia_gen_prioridade?: string | null
          ia_gen_resumo?: string | null
          id?: number
          motivo_baixa_bruto?: string | null
          origem_id?: string | null
          payload_bruto?: Json | null
          quantidade?: number | null
          recebido_em?: string | null
          sku?: string | null
          solicitante_nome?: string | null
          status_fluxo?: string | null
          valor_total?: number | null
        }
        Relationships: []
      }
      atlas_casos_ml_feedback: {
        Row: {
          almoxarifado: string | null
          categoria_produto: string | null
          criado_em: string | null
          data_deteccao: string | null
          divergencia_id: number | null
          divergencia_qtd: number | null
          hipotese_confirmada: string | null
          id: number
          sku: string | null
          valor_estimado: number | null
        }
        ComputedFields: never
        Insert: {
          almoxarifado?: string | null
          categoria_produto?: string | null
          criado_em?: string | null
          data_deteccao?: string | null
          divergencia_id?: number | null
          divergencia_qtd?: number | null
          hipotese_confirmada?: string | null
          id?: number
          sku?: string | null
          valor_estimado?: number | null
        }
        Update: {
          almoxarifado?: string | null
          categoria_produto?: string | null
          criado_em?: string | null
          data_deteccao?: string | null
          divergencia_id?: number | null
          divergencia_qtd?: number | null
          hipotese_confirmada?: string | null
          id?: number
          sku?: string | null
          valor_estimado?: number | null
        }
        Relationships: []
      }
      atlas_checagens_fefo: {
        Row: {
          almoxarifado_destino: string | null
          almoxarifado_origem: string | null
          calculado_em: string | null
          data_saida: string | null
          descricao_produto: string | null
          dias_uteis_em_aberto: number | null
          id: number
          lote_mais_antigo_sku: string | null
          quantidade_remanescente_lote_antigo: number | null
          quantidade_transferida: number | null
          resultado: string | null
          sku: string | null
          transferencia_id: number
          validade_lote_mais_antigo: string | null
        }
        ComputedFields: never
        Insert: {
          almoxarifado_destino?: string | null
          almoxarifado_origem?: string | null
          calculado_em?: string | null
          data_saida?: string | null
          descricao_produto?: string | null
          dias_uteis_em_aberto?: number | null
          id?: number
          lote_mais_antigo_sku?: string | null
          quantidade_remanescente_lote_antigo?: number | null
          quantidade_transferida?: number | null
          resultado?: string | null
          sku?: string | null
          transferencia_id: number
          validade_lote_mais_antigo?: string | null
        }
        Update: {
          almoxarifado_destino?: string | null
          almoxarifado_origem?: string | null
          calculado_em?: string | null
          data_saida?: string | null
          descricao_produto?: string | null
          dias_uteis_em_aberto?: number | null
          id?: number
          lote_mais_antigo_sku?: string | null
          quantidade_remanescente_lote_antigo?: number | null
          quantidade_transferida?: number | null
          resultado?: string | null
          sku?: string | null
          transferencia_id?: number
          validade_lote_mais_antigo?: string | null
        }
        Relationships: []
      }
      atlas_checagens_fefo_movimento: {
        Row: {
          almoxarifado_destino: string | null
          calculado_em: string | null
          data: string
          descricao_produto: string | null
          id: number
          lote_mais_antigo_disponivel: string | null
          lote_movimentado: string | null
          movimentacao_lote_diaria_id: number
          movimento: string | null
          qtd_lote_mais_antigo_disponivel: number | null
          qtd_lote_movimentado: number | null
          quebra_fefo: boolean | null
          sku: string | null
          status: string | null
          validade_lote_movimentado: string | null
          validade_mais_antiga_disponivel: string | null
        }
        ComputedFields: never
        Insert: {
          almoxarifado_destino?: string | null
          calculado_em?: string | null
          data: string
          descricao_produto?: string | null
          id?: number
          lote_mais_antigo_disponivel?: string | null
          lote_movimentado?: string | null
          movimentacao_lote_diaria_id: number
          movimento?: string | null
          qtd_lote_mais_antigo_disponivel?: number | null
          qtd_lote_movimentado?: number | null
          quebra_fefo?: boolean | null
          sku?: string | null
          status?: string | null
          validade_lote_movimentado?: string | null
          validade_mais_antiga_disponivel?: string | null
        }
        Update: {
          almoxarifado_destino?: string | null
          calculado_em?: string | null
          data?: string
          descricao_produto?: string | null
          id?: number
          lote_mais_antigo_disponivel?: string | null
          lote_movimentado?: string | null
          movimentacao_lote_diaria_id?: number
          movimento?: string | null
          qtd_lote_mais_antigo_disponivel?: number | null
          qtd_lote_movimentado?: number | null
          quebra_fefo?: boolean | null
          sku?: string | null
          status?: string | null
          validade_lote_movimentado?: string | null
          validade_mais_antiga_disponivel?: string | null
        }
        Relationships: []
      }
      atlas_conciliacoes_ciencia: {
        Row: {
          data_assinatura: string | null
          fechamento_id: number | null
          gestor_nome: string | null
          gestor_username: string | null
          id: number
          itens_divergentes_snapshot: Json | null
          observacao: string | null
          papel_assinatura: string | null
          resumo_acuracia_snapshot: Json | null
          total_itens_divergentes: number | null
          valor_total_divergente: number | null
        }
        ComputedFields: never
        Insert: {
          data_assinatura?: string | null
          fechamento_id?: number | null
          gestor_nome?: string | null
          gestor_username?: string | null
          id?: number
          itens_divergentes_snapshot?: Json | null
          observacao?: string | null
          papel_assinatura?: string | null
          resumo_acuracia_snapshot?: Json | null
          total_itens_divergentes?: number | null
          valor_total_divergente?: number | null
        }
        Update: {
          data_assinatura?: string | null
          fechamento_id?: number | null
          gestor_nome?: string | null
          gestor_username?: string | null
          id?: number
          itens_divergentes_snapshot?: Json | null
          observacao?: string | null
          papel_assinatura?: string | null
          resumo_acuracia_snapshot?: Json | null
          total_itens_divergentes?: number | null
          valor_total_divergente?: number | null
        }
        Relationships: []
      }
      atlas_conf_lotes: {
        Row: {
          almoxarifado: string
          atualizado_em: string
          confirmado_em: string | null
          confirmado_por: string | null
          confirmado_por_nome: string | null
          criado_em: string
          criado_por: string | null
          criado_por_nome: string | null
          descricao: string | null
          diferenca: number | null
          divergencia_ids: number[]
          divergencia_qtd: number
          id: number
          observacao: string | null
          origem_estoque: string
          sku: string
          status: string
          total_contado: number | null
          total_sistema: number | null
        }
        ComputedFields: never
        Insert: {
          almoxarifado: string
          atualizado_em?: string
          confirmado_em?: string | null
          confirmado_por?: string | null
          confirmado_por_nome?: string | null
          criado_em?: string
          criado_por?: string | null
          criado_por_nome?: string | null
          descricao?: string | null
          diferenca?: number | null
          divergencia_ids?: number[]
          divergencia_qtd?: number
          id?: number
          observacao?: string | null
          origem_estoque: string
          sku: string
          status?: string
          total_contado?: number | null
          total_sistema?: number | null
        }
        Update: {
          almoxarifado?: string
          atualizado_em?: string
          confirmado_em?: string | null
          confirmado_por?: string | null
          confirmado_por_nome?: string | null
          criado_em?: string
          criado_por?: string | null
          criado_por_nome?: string | null
          descricao?: string | null
          diferenca?: number | null
          divergencia_ids?: number[]
          divergencia_qtd?: number
          id?: number
          observacao?: string | null
          origem_estoque?: string
          sku?: string
          status?: string
          total_contado?: number | null
          total_sistema?: number | null
        }
        Relationships: []
      }
      atlas_conf_lotes_itens: {
        Row: {
          atualizado_em: string
          conferencia_id: number
          endereco: string | null
          id: number
          lote: string
          lote_novo: boolean
          qtd_contada: number | null
          qtd_sistema: number
          validade: string | null
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          conferencia_id: number
          endereco?: string | null
          id?: number
          lote?: string
          lote_novo?: boolean
          qtd_contada?: number | null
          qtd_sistema?: number
          validade?: string | null
        }
        Update: {
          atualizado_em?: string
          conferencia_id?: number
          endereco?: string | null
          id?: number
          lote?: string
          lote_novo?: boolean
          qtd_contada?: number | null
          qtd_sistema?: number
          validade?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "atlas_conf_lotes_itens_conferencia_id_fkey"
            columns: ["conferencia_id"]
            isOneToOne: false
            referencedRelation: "atlas_conf_lotes"
            referencedColumns: ["id"]
          },
        ]
      }
      atlas_conferencias_realizadas: {
        Row: {
          almoxarifado: string | null
          data: string | null
          id: number
          origem: string | null
          quantidade_ajustada: number | null
          sku: string | null
        }
        ComputedFields: never
        Insert: {
          almoxarifado?: string | null
          data?: string | null
          id?: number
          origem?: string | null
          quantidade_ajustada?: number | null
          sku?: string | null
        }
        Update: {
          almoxarifado?: string | null
          data?: string | null
          id?: number
          origem?: string | null
          quantidade_ajustada?: number | null
          sku?: string | null
        }
        Relationships: []
      }
      atlas_consumo_op: {
        Row: {
          data_producao: string | null
          data_registro: string | null
          descricao_material: string | null
          id: number
          numero_op: string | null
          qtd_consumo: number | null
          qtd_diferenca: number | null
          qtd_previsto: number | null
          sku_material: string | null
          sku_produto_final: string | null
          status: string | null
        }
        ComputedFields: never
        Insert: {
          data_producao?: string | null
          data_registro?: string | null
          descricao_material?: string | null
          id?: number
          numero_op?: string | null
          qtd_consumo?: number | null
          qtd_diferenca?: number | null
          qtd_previsto?: number | null
          sku_material?: string | null
          sku_produto_final?: string | null
          status?: string | null
        }
        Update: {
          data_producao?: string | null
          data_registro?: string | null
          descricao_material?: string | null
          id?: number
          numero_op?: string | null
          qtd_consumo?: number | null
          qtd_diferenca?: number | null
          qtd_previsto?: number | null
          sku_material?: string | null
          sku_produto_final?: string | null
          status?: string | null
        }
        Relationships: []
      }
      atlas_dashboards_externos: {
        Row: {
          chave: string
          enviado_em: string | null
          enviado_por: string | null
          html_content: string
          id: number
          nome_arquivo_original: string | null
          nome_exibicao: string
        }
        ComputedFields: never
        Insert: {
          chave: string
          enviado_em?: string | null
          enviado_por?: string | null
          html_content: string
          id?: number
          nome_arquivo_original?: string | null
          nome_exibicao: string
        }
        Update: {
          chave?: string
          enviado_em?: string | null
          enviado_por?: string | null
          html_content?: string
          id?: number
          nome_arquivo_original?: string | null
          nome_exibicao?: string
        }
        Relationships: []
      }
      atlas_dias_operacionais: {
        Row: {
          almoxarifado: string | null
          data: string | null
          id: number
        }
        ComputedFields: never
        Insert: {
          almoxarifado?: string | null
          data?: string | null
          id?: number
        }
        Update: {
          almoxarifado?: string | null
          data?: string | null
          id?: number
        }
        Relationships: []
      }
      atlas_divergencia_baixas: {
        Row: {
          baixa_id: string
          divergencia_id: number
          vinculado_em: string
          vinculado_por: string | null
        }
        ComputedFields: never
        Insert: {
          baixa_id: string
          divergencia_id: number
          vinculado_em?: string
          vinculado_por?: string | null
        }
        Update: {
          baixa_id?: string
          divergencia_id?: number
          vinculado_em?: string
          vinculado_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "atlas_divergencia_baixas_baixa_id_fkey"
            columns: ["baixa_id"]
            isOneToOne: false
            referencedRelation: "baixa_operacional"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atlas_divergencia_baixas_divergencia_id_fkey"
            columns: ["divergencia_id"]
            isOneToOne: false
            referencedRelation: "atlas_divergencias"
            referencedColumns: ["id"]
          },
        ]
      }
      atlas_divergencia_vinculos: {
        Row: {
          descricao: string | null
          divergencia_id: number
          hipotese: string
          id: number
          local: string | null
          quantidade: number | null
          ref_id: string
          tipo: string
          vinculado_em: string
          vinculado_por: string | null
          vinculado_por_nome: string | null
        }
        ComputedFields: never
        Insert: {
          descricao?: string | null
          divergencia_id: number
          hipotese?: string
          id?: number
          local?: string | null
          quantidade?: number | null
          ref_id: string
          tipo: string
          vinculado_em?: string
          vinculado_por?: string | null
          vinculado_por_nome?: string | null
        }
        Update: {
          descricao?: string | null
          divergencia_id?: number
          hipotese?: string
          id?: number
          local?: string | null
          quantidade?: number | null
          ref_id?: string
          tipo?: string
          vinculado_em?: string
          vinculado_por?: string | null
          vinculado_por_nome?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "atlas_divergencia_vinculos_divergencia_id_fkey"
            columns: ["divergencia_id"]
            isOneToOne: false
            referencedRelation: "atlas_divergencias"
            referencedColumns: ["id"]
          },
        ]
      }
      atlas_divergencias: {
        Row: {
          almoxarifado: string | null
          casos_similares: Json | null
          categoria_produto: string | null
          confianca_ia: number | null
          confianca_ml: number | null
          confianca_regras: number | null
          criado_em: string | null
          data_deteccao: string | null
          distribuicao_probabilidades: Json | null
          divergencia_qtd: number | null
          evidencias: Json | null
          hipotese_confirmada: string | null
          hipotese_ia: string | null
          hipotese_ml: string | null
          hipotese_regras: string | null
          ia_gen_analisado_em: string | null
          ia_gen_resumo: string | null
          id: number
          lote_importacao_id: number | null
          observacao_investigacao: string | null
          observacao_investigacao_em: string | null
          observacao_investigacao_por: string | null
          observacao_origem: string | null
          origem: string | null
          resolvido_em: string | null
          responsavel: string | null
          saldo_fisico: number | null
          saldo_sistema: number | null
          sku: string | null
          solucao_aplicada: string | null
          status: string | null
          tempo_resolucao_minutos: number | null
          valor_estimado: number | null
        }
        ComputedFields: never
        Insert: {
          almoxarifado?: string | null
          casos_similares?: Json | null
          categoria_produto?: string | null
          confianca_ia?: number | null
          confianca_ml?: number | null
          confianca_regras?: number | null
          criado_em?: string | null
          data_deteccao?: string | null
          distribuicao_probabilidades?: Json | null
          divergencia_qtd?: number | null
          evidencias?: Json | null
          hipotese_confirmada?: string | null
          hipotese_ia?: string | null
          hipotese_ml?: string | null
          hipotese_regras?: string | null
          ia_gen_analisado_em?: string | null
          ia_gen_resumo?: string | null
          id?: number
          lote_importacao_id?: number | null
          observacao_investigacao?: string | null
          observacao_investigacao_em?: string | null
          observacao_investigacao_por?: string | null
          observacao_origem?: string | null
          origem?: string | null
          resolvido_em?: string | null
          responsavel?: string | null
          saldo_fisico?: number | null
          saldo_sistema?: number | null
          sku?: string | null
          solucao_aplicada?: string | null
          status?: string | null
          tempo_resolucao_minutos?: number | null
          valor_estimado?: number | null
        }
        Update: {
          almoxarifado?: string | null
          casos_similares?: Json | null
          categoria_produto?: string | null
          confianca_ia?: number | null
          confianca_ml?: number | null
          confianca_regras?: number | null
          criado_em?: string | null
          data_deteccao?: string | null
          distribuicao_probabilidades?: Json | null
          divergencia_qtd?: number | null
          evidencias?: Json | null
          hipotese_confirmada?: string | null
          hipotese_ia?: string | null
          hipotese_ml?: string | null
          hipotese_regras?: string | null
          ia_gen_analisado_em?: string | null
          ia_gen_resumo?: string | null
          id?: number
          lote_importacao_id?: number | null
          observacao_investigacao?: string | null
          observacao_investigacao_em?: string | null
          observacao_investigacao_por?: string | null
          observacao_origem?: string | null
          origem?: string | null
          resolvido_em?: string | null
          responsavel?: string | null
          saldo_fisico?: number | null
          saldo_sistema?: number | null
          sku?: string | null
          solucao_aplicada?: string | null
          status?: string | null
          tempo_resolucao_minutos?: number | null
          valor_estimado?: number | null
        }
        Relationships: []
      }
      atlas_estado_treino_ml: {
        Row: {
          casos_feedback_no_ultimo_retreino: number | null
          id: number
          origem_ultimo_retreino: string | null
          ultimo_retreino_em: string | null
        }
        ComputedFields: never
        Insert: {
          casos_feedback_no_ultimo_retreino?: number | null
          id?: number
          origem_ultimo_retreino?: string | null
          ultimo_retreino_em?: string | null
        }
        Update: {
          casos_feedback_no_ultimo_retreino?: number | null
          id?: number
          origem_ultimo_retreino?: string | null
          ultimo_retreino_em?: string | null
        }
        Relationships: []
      }
      atlas_execucoes_rotina: {
        Row: {
          concluido_em: string | null
          concluido_por: string | null
          criado_em: string | null
          data_referencia: string
          id: number
          observacao: string | null
          rotina_id: number
          status: string | null
        }
        ComputedFields: never
        Insert: {
          concluido_em?: string | null
          concluido_por?: string | null
          criado_em?: string | null
          data_referencia: string
          id?: number
          observacao?: string | null
          rotina_id: number
          status?: string | null
        }
        Update: {
          concluido_em?: string | null
          concluido_por?: string | null
          criado_em?: string | null
          data_referencia?: string
          id?: number
          observacao?: string | null
          rotina_id?: number
          status?: string | null
        }
        Relationships: []
      }
      atlas_faturamento: {
        Row: {
          data_faturamento: string | null
          descricao: string | null
          id: number
          origem: string | null
          quantidade: number | null
          sku: string | null
        }
        ComputedFields: never
        Insert: {
          data_faturamento?: string | null
          descricao?: string | null
          id?: number
          origem?: string | null
          quantidade?: number | null
          sku?: string | null
        }
        Update: {
          data_faturamento?: string | null
          descricao?: string | null
          id?: number
          origem?: string | null
          quantidade?: number | null
          sku?: string | null
        }
        Relationships: []
      }
      atlas_fechamentos_inventario: {
        Row: {
          almoxarifado: string | null
          aprovado_manual: boolean | null
          aprovado_manual_em: string | null
          aprovado_manual_por: string | null
          arquivo_origem: string | null
          criado_em: string | null
          criado_por: string | null
          data_fechamento: string | null
          id: number
          total_divergentes: number | null
          total_itens: number | null
          valor_total_divergente: number | null
        }
        ComputedFields: never
        Insert: {
          almoxarifado?: string | null
          aprovado_manual?: boolean | null
          aprovado_manual_em?: string | null
          aprovado_manual_por?: string | null
          arquivo_origem?: string | null
          criado_em?: string | null
          criado_por?: string | null
          data_fechamento?: string | null
          id?: number
          total_divergentes?: number | null
          total_itens?: number | null
          valor_total_divergente?: number | null
        }
        Update: {
          almoxarifado?: string | null
          aprovado_manual?: boolean | null
          aprovado_manual_em?: string | null
          aprovado_manual_por?: string | null
          arquivo_origem?: string | null
          criado_em?: string | null
          criado_por?: string | null
          data_fechamento?: string | null
          id?: number
          total_divergentes?: number | null
          total_itens?: number | null
          valor_total_divergente?: number | null
        }
        Relationships: []
      }
      atlas_fechamentos_stock_savvy: {
        Row: {
          arquivo_pptx: string
          enviado_em: string | null
          enviado_por: string | null
          id: number
          mes: string
          nome_arquivo_original: string | null
        }
        ComputedFields: never
        Insert: {
          arquivo_pptx: string
          enviado_em?: string | null
          enviado_por?: string | null
          id?: number
          mes: string
          nome_arquivo_original?: string | null
        }
        Update: {
          arquivo_pptx?: string
          enviado_em?: string | null
          enviado_por?: string | null
          id?: number
          mes?: string
          nome_arquivo_original?: string | null
        }
        Relationships: []
      }
      atlas_ficha_tecnica_bom: {
        Row: {
          categoria: string | null
          custo: number | null
          descricao_item: string | null
          gera_oc: boolean | null
          id: number
          linha_producao: string | null
          produto_final: string | null
          qtd_padrao: number | null
          sku_item: string | null
          sku_produto_final: string | null
          sku_subconjunto: string | null
          subconjunto: string | null
          tem_filho: boolean | null
          unidade: string | null
        }
        ComputedFields: never
        Insert: {
          categoria?: string | null
          custo?: number | null
          descricao_item?: string | null
          gera_oc?: boolean | null
          id?: number
          linha_producao?: string | null
          produto_final?: string | null
          qtd_padrao?: number | null
          sku_item?: string | null
          sku_produto_final?: string | null
          sku_subconjunto?: string | null
          subconjunto?: string | null
          tem_filho?: boolean | null
          unidade?: string | null
        }
        Update: {
          categoria?: string | null
          custo?: number | null
          descricao_item?: string | null
          gera_oc?: boolean | null
          id?: number
          linha_producao?: string | null
          produto_final?: string | null
          qtd_padrao?: number | null
          sku_item?: string | null
          sku_produto_final?: string | null
          sku_subconjunto?: string | null
          subconjunto?: string | null
          tem_filho?: boolean | null
          unidade?: string | null
        }
        Relationships: []
      }
      atlas_fornecedores: {
        Row: {
          ativo: boolean | null
          cnpj: string | null
          contato: string | null
          id: number
          nome: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean | null
          cnpj?: string | null
          contato?: string | null
          id?: number
          nome?: string | null
        }
        Update: {
          ativo?: boolean | null
          cnpj?: string | null
          contato?: string | null
          id?: number
          nome?: string | null
        }
        Relationships: []
      }
      atlas_hipoteses: {
        Row: {
          ativo: boolean | null
          codigo: string
          descricao: string | null
          nome: string | null
          peso_padrao: number | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean | null
          codigo: string
          descricao?: string | null
          nome?: string | null
          peso_padrao?: number | null
        }
        Update: {
          ativo?: boolean | null
          codigo?: string
          descricao?: string | null
          nome?: string | null
          peso_padrao?: number | null
        }
        Relationships: []
      }
      atlas_importacoes: {
        Row: {
          gerado_em: string | null
          id: string
          importado_em: string
          importado_por: string | null
          linhas_backup: number | null
          linhas_importadas: number | null
          tabela: string
        }
        ComputedFields: never
        Insert: {
          gerado_em?: string | null
          id?: string
          importado_em?: string
          importado_por?: string | null
          linhas_backup?: number | null
          linhas_importadas?: number | null
          tabela: string
        }
        Update: {
          gerado_em?: string | null
          id?: string
          importado_em?: string
          importado_por?: string | null
          linhas_backup?: number | null
          linhas_importadas?: number | null
          tabela?: string
        }
        Relationships: []
      }
      atlas_itens_fechamento: {
        Row: {
          almoxarifado: string | null
          categoria_produto: string | null
          custo_unitario_usado: number | null
          descricao_produto: string | null
          destaque_recorrente: boolean | null
          divergencia_id: number | null
          divergencia_qtd: number | null
          divergente: boolean | null
          fechamento_id: number | null
          id: number
          movimentacao_historico_id: number | null
          observacao_extra: string | null
          observacao_pos_inventario: string | null
          origem_custo: string | null
          percentual_acuracia: number | null
          qtd_contagem: number | null
          qtd_sistema: number | null
          recorrencias_anteriores: number | null
          resumo_planilha: string | null
          sku: string | null
          valor_estimado: number | null
        }
        ComputedFields: never
        Insert: {
          almoxarifado?: string | null
          categoria_produto?: string | null
          custo_unitario_usado?: number | null
          descricao_produto?: string | null
          destaque_recorrente?: boolean | null
          divergencia_id?: number | null
          divergencia_qtd?: number | null
          divergente?: boolean | null
          fechamento_id?: number | null
          id?: number
          movimentacao_historico_id?: number | null
          observacao_extra?: string | null
          observacao_pos_inventario?: string | null
          origem_custo?: string | null
          percentual_acuracia?: number | null
          qtd_contagem?: number | null
          qtd_sistema?: number | null
          recorrencias_anteriores?: number | null
          resumo_planilha?: string | null
          sku?: string | null
          valor_estimado?: number | null
        }
        Update: {
          almoxarifado?: string | null
          categoria_produto?: string | null
          custo_unitario_usado?: number | null
          descricao_produto?: string | null
          destaque_recorrente?: boolean | null
          divergencia_id?: number | null
          divergencia_qtd?: number | null
          divergente?: boolean | null
          fechamento_id?: number | null
          id?: number
          movimentacao_historico_id?: number | null
          observacao_extra?: string | null
          observacao_pos_inventario?: string | null
          origem_custo?: string | null
          percentual_acuracia?: number | null
          qtd_contagem?: number | null
          qtd_sistema?: number | null
          recorrencias_anteriores?: number | null
          resumo_planilha?: string | null
          sku?: string | null
          valor_estimado?: number | null
        }
        Relationships: []
      }
      atlas_justificativas_ajuste_inventario: {
        Row: {
          ajuste_id: number | null
          almoxarifado: string | null
          baixa_operacional_id: number | null
          checklist: Json | null
          concluido_em: string | null
          criado_em: string | null
          criado_por: string | null
          descricao_produto: string | null
          divergencia_qtd: number | null
          id: number
          id_lote: string | null
          justificativa: string | null
          prazo: string | null
          qtd_contagem: number | null
          qtd_sistema: number | null
          responsavel: string | null
          sku: string | null
          solucao_aplicada: string | null
          status: string | null
          valor_estimado: number | null
        }
        ComputedFields: never
        Insert: {
          ajuste_id?: number | null
          almoxarifado?: string | null
          baixa_operacional_id?: number | null
          checklist?: Json | null
          concluido_em?: string | null
          criado_em?: string | null
          criado_por?: string | null
          descricao_produto?: string | null
          divergencia_qtd?: number | null
          id?: number
          id_lote?: string | null
          justificativa?: string | null
          prazo?: string | null
          qtd_contagem?: number | null
          qtd_sistema?: number | null
          responsavel?: string | null
          sku?: string | null
          solucao_aplicada?: string | null
          status?: string | null
          valor_estimado?: number | null
        }
        Update: {
          ajuste_id?: number | null
          almoxarifado?: string | null
          baixa_operacional_id?: number | null
          checklist?: Json | null
          concluido_em?: string | null
          criado_em?: string | null
          criado_por?: string | null
          descricao_produto?: string | null
          divergencia_qtd?: number | null
          id?: number
          id_lote?: string | null
          justificativa?: string | null
          prazo?: string | null
          qtd_contagem?: number | null
          qtd_sistema?: number | null
          responsavel?: string | null
          sku?: string | null
          solucao_aplicada?: string | null
          status?: string | null
          valor_estimado?: number | null
        }
        Relationships: []
      }
      atlas_log_auditoria: {
        Row: {
          acao: string | null
          criado_em: string | null
          detalhes: Json | null
          entidade: string | null
          entidade_id: string | null
          id: number
          username: string | null
        }
        ComputedFields: never
        Insert: {
          acao?: string | null
          criado_em?: string | null
          detalhes?: Json | null
          entidade?: string | null
          entidade_id?: string | null
          id?: number
          username?: string | null
        }
        Update: {
          acao?: string | null
          criado_em?: string | null
          detalhes?: Json | null
          entidade?: string | null
          entidade_id?: string | null
          id?: number
          username?: string | null
        }
        Relationships: []
      }
      atlas_lotes_ajuste_inventario: {
        Row: {
          aba_usada: string | null
          arquivo_origem: string | null
          contadas_como_ajuste_inventario: number | null
          criado_em: string | null
          criado_por: string | null
          id: number
          ignoradas_flag_nao: number | null
          ignoradas_legado_pre_separacao: number | null
          importadas: number | null
          total_linhas: number | null
          valor_total_ajustes_contados: number | null
        }
        ComputedFields: never
        Insert: {
          aba_usada?: string | null
          arquivo_origem?: string | null
          contadas_como_ajuste_inventario?: number | null
          criado_em?: string | null
          criado_por?: string | null
          id?: number
          ignoradas_flag_nao?: number | null
          ignoradas_legado_pre_separacao?: number | null
          importadas?: number | null
          total_linhas?: number | null
          valor_total_ajustes_contados?: number | null
        }
        Update: {
          aba_usada?: string | null
          arquivo_origem?: string | null
          contadas_como_ajuste_inventario?: number | null
          criado_em?: string | null
          criado_por?: string | null
          id?: number
          ignoradas_flag_nao?: number | null
          ignoradas_legado_pre_separacao?: number | null
          importadas?: number | null
          total_linhas?: number | null
          valor_total_ajustes_contados?: number | null
        }
        Relationships: []
      }
      atlas_lotes_importacao: {
        Row: {
          almoxarifado: string | null
          arquivo_origem: string | null
          criado_em: string | null
          divergencias_criadas: number | null
          historico_criado: number | null
          id: number
          linhas_processadas: number | null
          tipo: string | null
          usuario: string | null
        }
        ComputedFields: never
        Insert: {
          almoxarifado?: string | null
          arquivo_origem?: string | null
          criado_em?: string | null
          divergencias_criadas?: number | null
          historico_criado?: number | null
          id?: number
          linhas_processadas?: number | null
          tipo?: string | null
          usuario?: string | null
        }
        Update: {
          almoxarifado?: string | null
          arquivo_origem?: string | null
          criado_em?: string | null
          divergencias_criadas?: number | null
          historico_criado?: number | null
          id?: number
          linhas_processadas?: number | null
          tipo?: string | null
          usuario?: string | null
        }
        Relationships: []
      }
      atlas_lotes_shelf_life: {
        Row: {
          almoxarifado: string | null
          almoxarifado_origem: string | null
          ativo: boolean | null
          atualizado_em: string | null
          criado_em: string | null
          criado_por: string | null
          custo_unitario: number | null
          data_validade: string | null
          descricao_produto: string | null
          grupo_produto: string | null
          id: number
          lote: string | null
          origem_cadastro: string | null
          peso_kg: number | null
          quantidade: number | null
          sku: string | null
          tipo_material: string | null
          unidade: string | null
        }
        ComputedFields: never
        Insert: {
          almoxarifado?: string | null
          almoxarifado_origem?: string | null
          ativo?: boolean | null
          atualizado_em?: string | null
          criado_em?: string | null
          criado_por?: string | null
          custo_unitario?: number | null
          data_validade?: string | null
          descricao_produto?: string | null
          grupo_produto?: string | null
          id?: number
          lote?: string | null
          origem_cadastro?: string | null
          peso_kg?: number | null
          quantidade?: number | null
          sku?: string | null
          tipo_material?: string | null
          unidade?: string | null
        }
        Update: {
          almoxarifado?: string | null
          almoxarifado_origem?: string | null
          ativo?: boolean | null
          atualizado_em?: string | null
          criado_em?: string | null
          criado_por?: string | null
          custo_unitario?: number | null
          data_validade?: string | null
          descricao_produto?: string | null
          grupo_produto?: string | null
          id?: number
          lote?: string | null
          origem_cadastro?: string | null
          peso_kg?: number | null
          quantidade?: number | null
          sku?: string | null
          tipo_material?: string | null
          unidade?: string | null
        }
        Relationships: []
      }
      atlas_movimentacoes_brutas: {
        Row: {
          almoxarifado: string | null
          data: string | null
          descricao: string | null
          doc: string | null
          id: number
          id_doc: string | null
          operacao: string | null
          qtd_ent: number | null
          qtd_sai: number | null
          saldo: number | null
          sku: string | null
        }
        ComputedFields: never
        Insert: {
          almoxarifado?: string | null
          data?: string | null
          descricao?: string | null
          doc?: string | null
          id?: number
          id_doc?: string | null
          operacao?: string | null
          qtd_ent?: number | null
          qtd_sai?: number | null
          saldo?: number | null
          sku?: string | null
        }
        Update: {
          almoxarifado?: string | null
          data?: string | null
          descricao?: string | null
          doc?: string | null
          id?: number
          id_doc?: string | null
          operacao?: string | null
          qtd_ent?: number | null
          qtd_sai?: number | null
          saldo?: number | null
          sku?: string | null
        }
        Relationships: []
      }
      atlas_movimentacoes_historico: {
        Row: {
          almoxarifado: string | null
          categoria_produto: string | null
          data_movimento: string | null
          divergencia: number | null
          entrada: number | null
          hipotese_confirmada: string | null
          id: number
          lote_importacao_id: number | null
          observacao_original: string | null
          origem: string | null
          prejuizo_confirmado: boolean | null
          saida: number | null
          saldo_fisico: number | null
          saldo_sistema: number | null
          sku: string | null
          status: string | null
          unidade: string | null
          valor_divergencia: number | null
        }
        ComputedFields: never
        Insert: {
          almoxarifado?: string | null
          categoria_produto?: string | null
          data_movimento?: string | null
          divergencia?: number | null
          entrada?: number | null
          hipotese_confirmada?: string | null
          id?: number
          lote_importacao_id?: number | null
          observacao_original?: string | null
          origem?: string | null
          prejuizo_confirmado?: boolean | null
          saida?: number | null
          saldo_fisico?: number | null
          saldo_sistema?: number | null
          sku?: string | null
          status?: string | null
          unidade?: string | null
          valor_divergencia?: number | null
        }
        Update: {
          almoxarifado?: string | null
          categoria_produto?: string | null
          data_movimento?: string | null
          divergencia?: number | null
          entrada?: number | null
          hipotese_confirmada?: string | null
          id?: number
          lote_importacao_id?: number | null
          observacao_original?: string | null
          origem?: string | null
          prejuizo_confirmado?: boolean | null
          saida?: number | null
          saldo_fisico?: number | null
          saldo_sistema?: number | null
          sku?: string | null
          status?: string | null
          unidade?: string | null
          valor_divergencia?: number | null
        }
        Relationships: []
      }
      atlas_movimentacoes_lote_diaria: {
        Row: {
          almoxarifado_raw: string | null
          arquivo_origem: string | null
          data: string
          descricao_produto: string | null
          documento: string | null
          id: number
          importado_em: string | null
          importado_por: string | null
          lote_movimentado: string | null
          movimento: string | null
          quantidade: number | null
          sku: string | null
        }
        ComputedFields: never
        Insert: {
          almoxarifado_raw?: string | null
          arquivo_origem?: string | null
          data: string
          descricao_produto?: string | null
          documento?: string | null
          id?: number
          importado_em?: string | null
          importado_por?: string | null
          lote_movimentado?: string | null
          movimento?: string | null
          quantidade?: number | null
          sku?: string | null
        }
        Update: {
          almoxarifado_raw?: string | null
          arquivo_origem?: string | null
          data?: string
          descricao_produto?: string | null
          documento?: string | null
          id?: number
          importado_em?: string | null
          importado_por?: string | null
          lote_movimentado?: string | null
          movimento?: string | null
          quantidade?: number | null
          sku?: string | null
        }
        Relationships: []
      }
      atlas_ordens_producao: {
        Row: {
          data_producao: string | null
          data_registro: string | null
          descricao_produto: string | null
          numero_op: string
          qtd_prevista: number | null
          qtd_produzida: number | null
          qtd_saldo: number | null
          sku_produto_final: string | null
          status: string | null
        }
        ComputedFields: never
        Insert: {
          data_producao?: string | null
          data_registro?: string | null
          descricao_produto?: string | null
          numero_op: string
          qtd_prevista?: number | null
          qtd_produzida?: number | null
          qtd_saldo?: number | null
          sku_produto_final?: string | null
          status?: string | null
        }
        Update: {
          data_producao?: string | null
          data_registro?: string | null
          descricao_produto?: string | null
          numero_op?: string
          qtd_prevista?: number | null
          qtd_produzida?: number | null
          qtd_saldo?: number | null
          sku_produto_final?: string | null
          status?: string | null
        }
        Relationships: []
      }
      atlas_pedidos_compra: {
        Row: {
          almoxarifado_destino: string | null
          criado_em: string | null
          criado_por: string | null
          data_pedido: string | null
          descricao_produto: string | null
          fornecedor_id: number | null
          id: number
          numero_pedido: string | null
          observacao: string | null
          prazo_entrega_previsto: string | null
          quantidade_pedida: number | null
          sku: string | null
          status: string | null
          unidade: string | null
        }
        ComputedFields: never
        Insert: {
          almoxarifado_destino?: string | null
          criado_em?: string | null
          criado_por?: string | null
          data_pedido?: string | null
          descricao_produto?: string | null
          fornecedor_id?: number | null
          id?: number
          numero_pedido?: string | null
          observacao?: string | null
          prazo_entrega_previsto?: string | null
          quantidade_pedida?: number | null
          sku?: string | null
          status?: string | null
          unidade?: string | null
        }
        Update: {
          almoxarifado_destino?: string | null
          criado_em?: string | null
          criado_por?: string | null
          data_pedido?: string | null
          descricao_produto?: string | null
          fornecedor_id?: number | null
          id?: number
          numero_pedido?: string | null
          observacao?: string | null
          prazo_entrega_previsto?: string | null
          quantidade_pedida?: number | null
          sku?: string | null
          status?: string | null
          unidade?: string | null
        }
        Relationships: []
      }
      atlas_perguntas_padrao_personalizadas: {
        Row: {
          ativo: boolean | null
          chave: string
          criado_em: string | null
          criado_por: string | null
          gatilhos: NonNullable<Json>
          id: number
          instrucao_extra: string | null
          pergunta: string
          rotulo: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean | null
          chave: string
          criado_em?: string | null
          criado_por?: string | null
          gatilhos: NonNullable<Json>
          id?: number
          instrucao_extra?: string | null
          pergunta: string
          rotulo: string
        }
        Update: {
          ativo?: boolean | null
          chave?: string
          criado_em?: string | null
          criado_por?: string | null
          gatilhos?: NonNullable<Json>
          id?: number
          instrucao_extra?: string | null
          pergunta?: string
          rotulo?: string
        }
        Relationships: []
      }
      atlas_produtos: {
        Row: {
          ativo: boolean | null
          categoria_produto: string | null
          custo_unitario: number | null
          descricao: string | null
          sku: string
          unidade: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean | null
          categoria_produto?: string | null
          custo_unitario?: number | null
          descricao?: string | null
          sku: string
          unidade?: string | null
        }
        Update: {
          ativo?: boolean | null
          categoria_produto?: string | null
          custo_unitario?: number | null
          descricao?: string | null
          sku?: string
          unidade?: string | null
        }
        Relationships: []
      }
      atlas_recebimentos_pedido: {
        Row: {
          criado_em: string | null
          data_recebimento: string | null
          id: number
          numero_nota_fiscal: string | null
          observacao: string | null
          pedido_id: number | null
          quantidade_recebida: number | null
          recebido_por: string | null
        }
        ComputedFields: never
        Insert: {
          criado_em?: string | null
          data_recebimento?: string | null
          id?: number
          numero_nota_fiscal?: string | null
          observacao?: string | null
          pedido_id?: number | null
          quantidade_recebida?: number | null
          recebido_por?: string | null
        }
        Update: {
          criado_em?: string | null
          data_recebimento?: string | null
          id?: number
          numero_nota_fiscal?: string | null
          observacao?: string | null
          pedido_id?: number | null
          quantidade_recebida?: number | null
          recebido_por?: string | null
        }
        Relationships: []
      }
      atlas_responsaveis_assinatura: {
        Row: {
          almoxarifado: string | null
          ativo: boolean
          criado_em: string
          criado_por: string | null
          id: number
          papel: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          almoxarifado?: string | null
          ativo?: boolean
          criado_em?: string
          criado_por?: string | null
          id?: number
          papel: string
          user_id: string
        }
        Update: {
          almoxarifado?: string | null
          ativo?: boolean
          criado_em?: string
          criado_por?: string | null
          id?: number
          papel?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "atlas_responsaveis_assinatura_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      atlas_resumos_movimentacao_mensal: {
        Row: {
          almoxarifado: string | null
          atualizado_em: string | null
          id: number
          itens_analisados: number | null
          itens_com_divergencia: number | null
          itens_sem_divergencia: number | null
          mes: string | null
          pct_acuracia: number | null
          valor_total_divergencias: number | null
        }
        ComputedFields: never
        Insert: {
          almoxarifado?: string | null
          atualizado_em?: string | null
          id?: number
          itens_analisados?: number | null
          itens_com_divergencia?: number | null
          itens_sem_divergencia?: number | null
          mes?: string | null
          pct_acuracia?: number | null
          valor_total_divergencias?: number | null
        }
        Update: {
          almoxarifado?: string | null
          atualizado_em?: string | null
          id?: number
          itens_analisados?: number | null
          itens_com_divergencia?: number | null
          itens_sem_divergencia?: number | null
          mes?: string | null
          pct_acuracia?: number | null
          valor_total_divergencias?: number | null
        }
        Relationships: []
      }
      atlas_resumos_transferencias_mensal: {
        Row: {
          atualizado_em: string | null
          id: number
          mes: string | null
          quantidade_total: number | null
          quebras_fefo: number | null
          taxa_quebra_fefo_pct: number | null
          total_transferencias: number | null
          transferencias_fabrica_avaliadas: number | null
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string | null
          id?: number
          mes?: string | null
          quantidade_total?: number | null
          quebras_fefo?: number | null
          taxa_quebra_fefo_pct?: number | null
          total_transferencias?: number | null
          transferencias_fabrica_avaliadas?: number | null
        }
        Update: {
          atualizado_em?: string | null
          id?: number
          mes?: string | null
          quantidade_total?: number | null
          quebras_fefo?: number | null
          taxa_quebra_fefo_pct?: number | null
          total_transferencias?: number | null
          transferencias_fabrica_avaliadas?: number | null
        }
        Relationships: []
      }
      atlas_rotinas: {
        Row: {
          ativo: boolean | null
          criado_em: string | null
          criado_por: string | null
          descricao: string | null
          frequencia: string | null
          id: number
          nome: string
          responsavel_padrao: string | null
          setor: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean | null
          criado_em?: string | null
          criado_por?: string | null
          descricao?: string | null
          frequencia?: string | null
          id?: number
          nome: string
          responsavel_padrao?: string | null
          setor?: string | null
        }
        Update: {
          ativo?: boolean | null
          criado_em?: string | null
          criado_por?: string | null
          descricao?: string | null
          frequencia?: string | null
          id?: number
          nome?: string
          responsavel_padrao?: string | null
          setor?: string | null
        }
        Relationships: []
      }
      atlas_transferencias: {
        Row: {
          almoxarifado_destino: string | null
          almoxarifado_origem: string | null
          data_entrada: string | null
          data_saida: string | null
          descricao: string | null
          documento: string | null
          id: number
          lote: string | null
          quantidade: number | null
          sku: string | null
        }
        ComputedFields: never
        Insert: {
          almoxarifado_destino?: string | null
          almoxarifado_origem?: string | null
          data_entrada?: string | null
          data_saida?: string | null
          descricao?: string | null
          documento?: string | null
          id?: number
          lote?: string | null
          quantidade?: number | null
          sku?: string | null
        }
        Update: {
          almoxarifado_destino?: string | null
          almoxarifado_origem?: string | null
          data_entrada?: string | null
          data_saida?: string | null
          descricao?: string | null
          documento?: string | null
          id?: number
          lote?: string | null
          quantidade?: number | null
          sku?: string | null
        }
        Relationships: []
      }
      atlas_usuarios: {
        Row: {
          almoxarifados_permitidos: Json | null
          ativo: boolean | null
          bloqueado_ate: string | null
          criado_em: string | null
          google_conectado_email: string | null
          id: number
          nome_exibicao: string | null
          papel: string
          profile_id: string | null
          slack_conectado_team_id: string | null
          slack_conectado_user_id: string | null
          tentativas_falhas: number | null
          username: string
        }
        ComputedFields: never
        Insert: {
          almoxarifados_permitidos?: Json | null
          ativo?: boolean | null
          bloqueado_ate?: string | null
          criado_em?: string | null
          google_conectado_email?: string | null
          id?: number
          nome_exibicao?: string | null
          papel: string
          profile_id?: string | null
          slack_conectado_team_id?: string | null
          slack_conectado_user_id?: string | null
          tentativas_falhas?: number | null
          username: string
        }
        Update: {
          almoxarifados_permitidos?: Json | null
          ativo?: boolean | null
          bloqueado_ate?: string | null
          criado_em?: string | null
          google_conectado_email?: string | null
          id?: number
          nome_exibicao?: string | null
          papel?: string
          profile_id?: string | null
          slack_conectado_team_id?: string | null
          slack_conectado_user_id?: string | null
          tentativas_falhas?: number | null
          username?: string
        }
        Relationships: [
          {
            foreignKeyName: "atlas_usuarios_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          acao: string
          created_at: string
          entidade: string | null
          entidade_id: string | null
          id: string
          payload: Json | null
          usuario: string | null
        }
        ComputedFields: never
        Insert: {
          acao: string
          created_at?: string
          entidade?: string | null
          entidade_id?: string | null
          id?: string
          payload?: Json | null
          usuario?: string | null
        }
        Update: {
          acao?: string
          created_at?: string
          entidade?: string | null
          entidade_id?: string | null
          id?: string
          payload?: Json | null
          usuario?: string | null
        }
        Relationships: []
      }
      auditoria: {
        Row: {
          acao: string
          created_at: string
          dados_antes: Json | null
          dados_depois: Json | null
          entidade: string
          entidade_id: string | null
          id: string
          observacao: string | null
          usuario: string | null
        }
        ComputedFields: never
        Insert: {
          acao: string
          created_at?: string
          dados_antes?: Json | null
          dados_depois?: Json | null
          entidade: string
          entidade_id?: string | null
          id?: string
          observacao?: string | null
          usuario?: string | null
        }
        Update: {
          acao?: string
          created_at?: string
          dados_antes?: Json | null
          dados_depois?: Json | null
          entidade?: string
          entidade_id?: string | null
          id?: string
          observacao?: string | null
          usuario?: string | null
        }
        Relationships: []
      }
      baixa_operacional: {
        Row: {
          aprovado_coordenador_financeiro_em: string | null
          aprovado_coordenador_financeiro_por: string | null
          aprovado_diretor_operacoes_em: string | null
          aprovado_diretor_operacoes_por: string | null
          aprovador_id: string | null
          categoria: string | null
          centro_custo: string | null
          codigo_produto: string
          comentario_aprovacao: string | null
          contexto_baixa: string | null
          created_at: string
          custo_unitario: number
          data_aprovacao: string | null
          data_execucao: string | null
          data_ocorrencia: string | null
          data_solicitacao: string
          descricao: string
          documento_baixa_url: string | null
          foto_url: string | null
          id: string
          id_local: string | null
          lote: string | null
          motivo_baixa_id: string | null
          motivo_reprovacao: string | null
          nfe_baixa_chave: string | null
          nfe_baixa_data: string | null
          nfe_baixa_numero: string | null
          nfe_baixa_observacao: string | null
          nfe_baixa_serie: string | null
          observacao: string | null
          origem: string | null
          origem_lancamento: string
          quantidade: number
          responsavel_nome: string | null
          solicitacao_id: number | null
          solicitante_id: string
          status_fluxo: string
          subcategoria: string | null
          unidade: string | null
          updated_at: string
          valor_total: number
        }
        ComputedFields: never
        Insert: {
          aprovado_coordenador_financeiro_em?: string | null
          aprovado_coordenador_financeiro_por?: string | null
          aprovado_diretor_operacoes_em?: string | null
          aprovado_diretor_operacoes_por?: string | null
          aprovador_id?: string | null
          categoria?: string | null
          centro_custo?: string | null
          codigo_produto: string
          comentario_aprovacao?: string | null
          contexto_baixa?: string | null
          created_at?: string
          custo_unitario?: number
          data_aprovacao?: string | null
          data_execucao?: string | null
          data_ocorrencia?: string | null
          data_solicitacao?: string
          descricao: string
          documento_baixa_url?: string | null
          foto_url?: string | null
          id?: string
          id_local?: string | null
          lote?: string | null
          motivo_baixa_id?: string | null
          motivo_reprovacao?: string | null
          nfe_baixa_chave?: string | null
          nfe_baixa_data?: string | null
          nfe_baixa_numero?: string | null
          nfe_baixa_observacao?: string | null
          nfe_baixa_serie?: string | null
          observacao?: string | null
          origem?: string | null
          origem_lancamento?: string
          quantidade: number
          responsavel_nome?: string | null
          solicitacao_id?: number | null
          solicitante_id?: string
          status_fluxo?: string
          subcategoria?: string | null
          unidade?: string | null
          updated_at?: string
          valor_total?: number
        }
        Update: {
          aprovado_coordenador_financeiro_em?: string | null
          aprovado_coordenador_financeiro_por?: string | null
          aprovado_diretor_operacoes_em?: string | null
          aprovado_diretor_operacoes_por?: string | null
          aprovador_id?: string | null
          categoria?: string | null
          centro_custo?: string | null
          codigo_produto?: string
          comentario_aprovacao?: string | null
          contexto_baixa?: string | null
          created_at?: string
          custo_unitario?: number
          data_aprovacao?: string | null
          data_execucao?: string | null
          data_ocorrencia?: string | null
          data_solicitacao?: string
          descricao?: string
          documento_baixa_url?: string | null
          foto_url?: string | null
          id?: string
          id_local?: string | null
          lote?: string | null
          motivo_baixa_id?: string | null
          motivo_reprovacao?: string | null
          nfe_baixa_chave?: string | null
          nfe_baixa_data?: string | null
          nfe_baixa_numero?: string | null
          nfe_baixa_observacao?: string | null
          nfe_baixa_serie?: string | null
          observacao?: string | null
          origem?: string | null
          origem_lancamento?: string
          quantidade?: number
          responsavel_nome?: string | null
          solicitacao_id?: number | null
          solicitante_id?: string
          status_fluxo?: string
          subcategoria?: string | null
          unidade?: string | null
          updated_at?: string
          valor_total?: number
        }
        Relationships: [
          {
            foreignKeyName: "baixa_operacional_motivo_baixa_id_fkey"
            columns: ["motivo_baixa_id"]
            isOneToOne: false
            referencedRelation: "motivo_baixa"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baixa_operacional_solicitacao_id_fkey"
            columns: ["solicitacao_id"]
            isOneToOne: false
            referencedRelation: "solicitacoes_baixa"
            referencedColumns: ["id"]
          },
        ]
      }
      cadastro_emails: {
        Row: {
          ativo: boolean
          created_at: string
          email: string
          finalidade: string
          id: string
          nome_contato: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          email: string
          finalidade: string
          id?: string
          nome_contato?: string | null
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          email?: string
          finalidade?: string
          id?: string
          nome_contato?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      campanha_baixas_vinculadas: {
        Row: {
          baixa_operacional_id: string
          campanha_id: string
          created_at: string
          id: string
          vinculado_automaticamente: boolean
        }
        ComputedFields: never
        Insert: {
          baixa_operacional_id: string
          campanha_id: string
          created_at?: string
          id?: string
          vinculado_automaticamente?: boolean
        }
        Update: {
          baixa_operacional_id?: string
          campanha_id?: string
          created_at?: string
          id?: string
          vinculado_automaticamente?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "campanha_baixas_vinculadas_baixa_operacional_id_fkey"
            columns: ["baixa_operacional_id"]
            isOneToOne: false
            referencedRelation: "baixa_operacional"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campanha_baixas_vinculadas_campanha_id_fkey"
            columns: ["campanha_id"]
            isOneToOne: false
            referencedRelation: "campanhas_lote"
            referencedColumns: ["id"]
          },
        ]
      }
      campanha_lote_comentarios: {
        Row: {
          autor_id: string
          autor_nome: string | null
          campanha_id: string
          created_at: string
          id: string
          texto: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          autor_id?: string
          autor_nome?: string | null
          campanha_id: string
          created_at?: string
          id?: string
          texto: string
          updated_at?: string
        }
        Update: {
          autor_id?: string
          autor_nome?: string | null
          campanha_id?: string
          created_at?: string
          id?: string
          texto?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "campanha_lote_comentarios_campanha_id_fkey"
            columns: ["campanha_id"]
            isOneToOne: false
            referencedRelation: "campanhas_lote"
            referencedColumns: ["id"]
          },
        ]
      }
      campanhas_lote: {
        Row: {
          almoxarifado: string | null
          baixa_operacional_id: string | null
          categoria_financeira: string | null
          created_at: string
          criado_por: string | null
          custo_acao: number
          custo_unitario: number
          data_acao: string
          data_validade: string | null
          descricao: string | null
          id: string
          lote: string
          observacao: string | null
          percentual_desconto_aplicado: number | null
          preco_com_desconto: number | null
          preco_venda_referencia: number | null
          quantidade_enderecada: number
          quantidade_recuperada: number
          recalculado_em: string | null
          recalculado_por: string | null
          responsaveis_ids: string[]
          responsavel: string | null
          saving_recuperado: number
          sku: string
          status: string
          tipo_acao_id: string | null
          updated_at: string
          valor_estimado_recuperado: number
          valor_estimado_saving: number
          valor_recuperado: number
        }
        ComputedFields: never
        Insert: {
          almoxarifado?: string | null
          baixa_operacional_id?: string | null
          categoria_financeira?: string | null
          created_at?: string
          criado_por?: string | null
          custo_acao?: number
          custo_unitario?: number
          data_acao?: string
          data_validade?: string | null
          descricao?: string | null
          id?: string
          lote?: string
          observacao?: string | null
          percentual_desconto_aplicado?: number | null
          preco_com_desconto?: number | null
          preco_venda_referencia?: number | null
          quantidade_enderecada?: number
          quantidade_recuperada?: number
          recalculado_em?: string | null
          recalculado_por?: string | null
          responsaveis_ids?: string[]
          responsavel?: string | null
          saving_recuperado?: number
          sku: string
          status?: string
          tipo_acao_id?: string | null
          updated_at?: string
          valor_estimado_recuperado?: number
          valor_estimado_saving?: number
          valor_recuperado?: number
        }
        Update: {
          almoxarifado?: string | null
          baixa_operacional_id?: string | null
          categoria_financeira?: string | null
          created_at?: string
          criado_por?: string | null
          custo_acao?: number
          custo_unitario?: number
          data_acao?: string
          data_validade?: string | null
          descricao?: string | null
          id?: string
          lote?: string
          observacao?: string | null
          percentual_desconto_aplicado?: number | null
          preco_com_desconto?: number | null
          preco_venda_referencia?: number | null
          quantidade_enderecada?: number
          quantidade_recuperada?: number
          recalculado_em?: string | null
          recalculado_por?: string | null
          responsaveis_ids?: string[]
          responsavel?: string | null
          saving_recuperado?: number
          sku?: string
          status?: string
          tipo_acao_id?: string | null
          updated_at?: string
          valor_estimado_recuperado?: number
          valor_estimado_saving?: number
          valor_recuperado?: number
        }
        Relationships: [
          {
            foreignKeyName: "campanhas_lote_baixa_operacional_id_fkey"
            columns: ["baixa_operacional_id"]
            isOneToOne: false
            referencedRelation: "baixa_operacional"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campanhas_lote_tipo_acao_id_fkey"
            columns: ["tipo_acao_id"]
            isOneToOne: false
            referencedRelation: "tipos_acao_shelf_life"
            referencedColumns: ["id"]
          },
        ]
      }
      categorias_produto: {
        Row: {
          atualizado_por: string | null
          categoria: string
          codigo_produto: string
          created_at: string
          id: string
          jornada: string
          produto: string | null
          segmento: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          atualizado_por?: string | null
          categoria: string
          codigo_produto: string
          created_at?: string
          id?: string
          jornada: string
          produto?: string | null
          segmento: string
          updated_at?: string
        }
        Update: {
          atualizado_por?: string | null
          categoria?: string
          codigo_produto?: string
          created_at?: string
          id?: string
          jornada?: string
          produto?: string | null
          segmento?: string
          updated_at?: string
        }
        Relationships: []
      }
      checagens_fefo: {
        Row: {
          created_at: string
          data: string
          desc_almox: string
          desc_movimento: string
          descricao: string
          destino: string
          doc: string
          id: string
          id_produto: string
          lote_mais_antigo: string | null
          lote_movimentado: string
          qtd_lote_mais_antigo: number | null
          qtd_movimentado: number
          quebra: boolean
          status: string
          validade_mais_antiga: string | null
          validade_movimentado: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data: string
          desc_almox?: string
          desc_movimento?: string
          descricao?: string
          destino?: string
          doc?: string
          id?: string
          id_produto: string
          lote_mais_antigo?: string | null
          lote_movimentado?: string
          qtd_lote_mais_antigo?: number | null
          qtd_movimentado?: number
          quebra?: boolean
          status: string
          validade_mais_antiga?: string | null
          validade_movimentado?: string | null
        }
        Update: {
          created_at?: string
          data?: string
          desc_almox?: string
          desc_movimento?: string
          descricao?: string
          destino?: string
          doc?: string
          id?: string
          id_produto?: string
          lote_mais_antigo?: string | null
          lote_movimentado?: string
          qtd_lote_mais_antigo?: number | null
          qtd_movimentado?: number
          quebra?: boolean
          status?: string
          validade_mais_antiga?: string | null
          validade_movimentado?: string | null
        }
        Relationships: []
      }
      checagens_fefo_justificativas: {
        Row: {
          data: string
          destino: string
          doc: string
          id: string
          id_produto: string
          justificado_em: string
          justificado_por: string
          lote_movimentado: string
          motivo: string
        }
        ComputedFields: never
        Insert: {
          data: string
          destino?: string
          doc?: string
          id?: string
          id_produto: string
          justificado_em?: string
          justificado_por?: string
          lote_movimentado?: string
          motivo: string
        }
        Update: {
          data?: string
          destino?: string
          doc?: string
          id?: string
          id_produto?: string
          justificado_em?: string
          justificado_por?: string
          lote_movimentado?: string
          motivo?: string
        }
        Relationships: []
      }
      checagens_fefo_lotes_snapshot: {
        Row: {
          checagem_id: string
          created_at: string
          data_importacao: string
          data_validade: string | null
          estoque_sistemico_id: string | null
          id: string
          id_produto: string
          lote: string
          origem: string
          quantidade: number
        }
        ComputedFields: never
        Insert: {
          checagem_id: string
          created_at?: string
          data_importacao: string
          data_validade?: string | null
          estoque_sistemico_id?: string | null
          id?: string
          id_produto: string
          lote: string
          origem: string
          quantidade: number
        }
        Update: {
          checagem_id?: string
          created_at?: string
          data_importacao?: string
          data_validade?: string | null
          estoque_sistemico_id?: string | null
          id?: string
          id_produto?: string
          lote?: string
          origem?: string
          quantidade?: number
        }
        Relationships: [
          {
            foreignKeyName: "checagens_fefo_lotes_snapshot_checagem_id_fkey"
            columns: ["checagem_id"]
            isOneToOne: false
            referencedRelation: "checagens_fefo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checagens_fefo_lotes_snapshot_checagem_id_fkey"
            columns: ["checagem_id"]
            isOneToOne: false
            referencedRelation: "v_transferencias_fabrica_loja"
            referencedColumns: ["id"]
          },
        ]
      }
      checklist_execucao: {
        Row: {
          created_at: string
          id: string
          item_id: string
          marcado: boolean
          marcado_em: string | null
          marcado_por: string | null
          observacao: string | null
          tarefa_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          item_id: string
          marcado?: boolean
          marcado_em?: string | null
          marcado_por?: string | null
          observacao?: string | null
          tarefa_id: string
        }
        Update: {
          created_at?: string
          id?: string
          item_id?: string
          marcado?: boolean
          marcado_em?: string | null
          marcado_por?: string | null
          observacao?: string | null
          tarefa_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "checklist_execucao_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "modelos_checklist_itens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checklist_execucao_tarefa_id_fkey"
            columns: ["tarefa_id"]
            isOneToOne: false
            referencedRelation: "tarefas_operacionais"
            referencedColumns: ["id"]
          },
        ]
      }
      classificacao_abc: {
        Row: {
          calculado_em: string | null
          classe: string
          codigo_produto: string
          created_at: string
          percentual_acumulado: number | null
          periodo_dias: number | null
          proxima_contagem: string | null
          ultima_contagem: string | null
          updated_at: string
          valor_movimentado: number
        }
        ComputedFields: never
        Insert: {
          calculado_em?: string | null
          classe: string
          codigo_produto: string
          created_at?: string
          percentual_acumulado?: number | null
          periodo_dias?: number | null
          proxima_contagem?: string | null
          ultima_contagem?: string | null
          updated_at?: string
          valor_movimentado?: number
        }
        Update: {
          calculado_em?: string | null
          classe?: string
          codigo_produto?: string
          created_at?: string
          percentual_acumulado?: number | null
          periodo_dias?: number | null
          proxima_contagem?: string | null
          ultima_contagem?: string | null
          updated_at?: string
          valor_movimentado?: number
        }
        Relationships: []
      }
      conferencias_movimentados: {
        Row: {
          almox: string
          conferente_id: string | null
          conferente_nome: string | null
          conferido_em: string
          data_movimento: string
          divergentes: number
          id: string
          itens: NonNullable<Json>
          itens_conferidos: number
          itens_movimentados: number
          lote_importacao_id: number | null
          observacao: string | null
        }
        ComputedFields: never
        Insert: {
          almox: string
          conferente_id?: string | null
          conferente_nome?: string | null
          conferido_em?: string
          data_movimento: string
          divergentes?: number
          id?: string
          itens?: NonNullable<Json>
          itens_conferidos?: number
          itens_movimentados?: number
          lote_importacao_id?: number | null
          observacao?: string | null
        }
        Update: {
          almox?: string
          conferente_id?: string | null
          conferente_nome?: string | null
          conferido_em?: string
          data_movimento?: string
          divergentes?: number
          id?: string
          itens?: NonNullable<Json>
          itens_conferidos?: number
          itens_movimentados?: number
          lote_importacao_id?: number | null
          observacao?: string | null
        }
        Relationships: []
      }
      confirmacoes_recebimento: {
        Row: {
          confirmado_em: string
          created_at: string
          data: string
          id: string
          numero_requisicao: string
          observacao_geral: string | null
          responsavel_id: string | null
          responsavel_nome: string
        }
        ComputedFields: never
        Insert: {
          confirmado_em?: string
          created_at?: string
          data: string
          id?: string
          numero_requisicao: string
          observacao_geral?: string | null
          responsavel_id?: string | null
          responsavel_nome: string
        }
        Update: {
          confirmado_em?: string
          created_at?: string
          data?: string
          id?: string
          numero_requisicao?: string
          observacao_geral?: string | null
          responsavel_id?: string | null
          responsavel_nome?: string
        }
        Relationships: []
      }
      confirmacoes_recebimento_itens: {
        Row: {
          confirmacao_id: string
          created_at: string
          descricao: string | null
          id: string
          id_produto: string
          lote_movimentado: string | null
          motivo_inconformidade: string | null
          qtd_recebida: number
          qtd_transferida: number
          tem_inconformidade: boolean
        }
        ComputedFields: never
        Insert: {
          confirmacao_id: string
          created_at?: string
          descricao?: string | null
          id?: string
          id_produto: string
          lote_movimentado?: string | null
          motivo_inconformidade?: string | null
          qtd_recebida: number
          qtd_transferida: number
          tem_inconformidade?: boolean
        }
        Update: {
          confirmacao_id?: string
          created_at?: string
          descricao?: string | null
          id?: string
          id_produto?: string
          lote_movimentado?: string | null
          motivo_inconformidade?: string | null
          qtd_recebida?: number
          qtd_transferida?: number
          tem_inconformidade?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "confirmacoes_recebimento_itens_confirmacao_id_fkey"
            columns: ["confirmacao_id"]
            isOneToOne: false
            referencedRelation: "confirmacoes_recebimento"
            referencedColumns: ["id"]
          },
        ]
      }
      contexto_baixa_opcoes: {
        Row: {
          ativo: boolean
          centro_custo: string | null
          created_at: string
          descricao: string
          id: string
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          centro_custo?: string | null
          created_at?: string
          descricao: string
          id?: string
          tipo: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          centro_custo?: string | null
          created_at?: string
          descricao?: string
          id?: string
          tipo?: string
          updated_at?: string
        }
        Relationships: []
      }
      custo_contabil_historico: {
        Row: {
          atualizado_em: string
          custo_contabil: number
          custo_padrao: number | null
          data: string
          quantidade: number | null
          regiao: string
          sku: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          custo_contabil: number
          custo_padrao?: number | null
          data: string
          quantidade?: number | null
          regiao: string
          sku: string
        }
        Update: {
          atualizado_em?: string
          custo_contabil?: number
          custo_padrao?: number | null
          data?: string
          quantidade?: number | null
          regiao?: string
          sku?: string
        }
        Relationships: []
      }
      demanda_extra: {
        Row: {
          aprovado_em: string | null
          aprovado_por: string | null
          created_at: string
          data_fim: string
          data_inicio: string
          familia: string | null
          grupo_produto: string | null
          id: string
          motivo: string
          observacao: string | null
          origem: string
          produto: string
          quantidade_extra: number
          responsavel: string | null
          sku: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          aprovado_em?: string | null
          aprovado_por?: string | null
          created_at?: string
          data_fim?: string
          data_inicio?: string
          familia?: string | null
          grupo_produto?: string | null
          id?: string
          motivo?: string
          observacao?: string | null
          origem: string
          produto?: string
          quantidade_extra?: number
          responsavel?: string | null
          sku: string
          status?: string
          updated_at?: string
        }
        Update: {
          aprovado_em?: string | null
          aprovado_por?: string | null
          created_at?: string
          data_fim?: string
          data_inicio?: string
          familia?: string | null
          grupo_produto?: string | null
          id?: string
          motivo?: string
          observacao?: string | null
          origem?: string
          produto?: string
          quantidade_extra?: number
          responsavel?: string | null
          sku?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      dispersao_acao_comentarios: {
        Row: {
          acao_id: string
          autor_id: string | null
          autor_nome: string | null
          created_at: string
          id: string
          texto: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          acao_id: string
          autor_id?: string | null
          autor_nome?: string | null
          created_at?: string
          id?: string
          texto: string
          updated_at?: string
        }
        Update: {
          acao_id?: string
          autor_id?: string | null
          autor_nome?: string | null
          created_at?: string
          id?: string
          texto?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "dispersao_acao_comentarios_acao_id_fkey"
            columns: ["acao_id"]
            isOneToOne: false
            referencedRelation: "dispersao_acoes_corretivas"
            referencedColumns: ["id"]
          },
        ]
      }
      dispersao_acoes_corretivas: {
        Row: {
          aberto_por: string | null
          ano_mes: string | null
          created_at: string
          data_abertura: string
          data_conclusao: string | null
          descricao_acao: string
          fechado_por: string | null
          id: string
          material: string | null
          producao_consumo_id: string | null
          responsaveis_ids: string[]
          responsavel: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          aberto_por?: string | null
          ano_mes?: string | null
          created_at?: string
          data_abertura?: string
          data_conclusao?: string | null
          descricao_acao: string
          fechado_por?: string | null
          id?: string
          material?: string | null
          producao_consumo_id?: string | null
          responsaveis_ids?: string[]
          responsavel?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          aberto_por?: string | null
          ano_mes?: string | null
          created_at?: string
          data_abertura?: string
          data_conclusao?: string | null
          descricao_acao?: string
          fechado_por?: string | null
          id?: string
          material?: string | null
          producao_consumo_id?: string | null
          responsaveis_ids?: string[]
          responsavel?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "dispersao_acoes_corretivas_producao_consumo_id_fkey"
            columns: ["producao_consumo_id"]
            isOneToOne: false
            referencedRelation: "producao_consumo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispersao_acoes_corretivas_producao_consumo_id_fkey"
            columns: ["producao_consumo_id"]
            isOneToOne: false
            referencedRelation: "v_impacto_consumo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispersao_acoes_corretivas_producao_consumo_id_fkey"
            columns: ["producao_consumo_id"]
            isOneToOne: false
            referencedRelation: "v_teste_industrial_consumo"
            referencedColumns: ["id"]
          },
        ]
      }
      dispersao_causa_raiz: {
        Row: {
          causa: string
          classificado_em: string
          classificado_por: string | null
          created_at: string
          id: string
          observacao: string | null
          producao_consumo_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          causa: string
          classificado_em?: string
          classificado_por?: string | null
          created_at?: string
          id?: string
          observacao?: string | null
          producao_consumo_id: string
          updated_at?: string
        }
        Update: {
          causa?: string
          classificado_em?: string
          classificado_por?: string | null
          created_at?: string
          id?: string
          observacao?: string | null
          producao_consumo_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "dispersao_causa_raiz_producao_consumo_id_fkey"
            columns: ["producao_consumo_id"]
            isOneToOne: false
            referencedRelation: "producao_consumo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispersao_causa_raiz_producao_consumo_id_fkey"
            columns: ["producao_consumo_id"]
            isOneToOne: false
            referencedRelation: "v_impacto_consumo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispersao_causa_raiz_producao_consumo_id_fkey"
            columns: ["producao_consumo_id"]
            isOneToOne: false
            referencedRelation: "v_teste_industrial_consumo"
            referencedColumns: ["id"]
          },
        ]
      }
      erp_faturamento: {
        Row: {
          ano: number | null
          anomes: string | null
          canal_venda: string | null
          cidade: string | null
          cod_prod: string | null
          cond_pgto: string | null
          cont_ped: number | null
          custo_unitario_estoque: number | null
          desc_produto: string | null
          dias_para_faturar: number | null
          dt_cancelamento_nota: string | null
          dt_emissao: string | null
          dt_faturado: string | null
          dt_inclusao: string | null
          empresa: string | null
          estado: string | null
          grupo: string | null
          grupo1: string | null
          grupo2: string | null
          id: number
          id_cfo: string | null
          importado_em: string
          linha: string | null
          lote: string | null
          meio_pgto: string | null
          mes: string | null
          natureza: string | null
          nota_cancelada: string | null
          nr_nf: string | null
          operacao: string | null
          orig_ped: string | null
          pedido_cancelado: string | null
          qtd: number | null
          semana: string | null
          serie: string | null
          tipo_documento: string | null
          tipo_produto: string | null
          vendedor: string | null
          vt_desc: number | null
          vt_fat_liquido: number | null
          vt_frete: number | null
          vt_total_item: number | null
        }
        ComputedFields: never
        Insert: {
          ano?: number | null
          anomes?: string | null
          canal_venda?: string | null
          cidade?: string | null
          cod_prod?: string | null
          cond_pgto?: string | null
          cont_ped?: number | null
          custo_unitario_estoque?: number | null
          desc_produto?: string | null
          dias_para_faturar?: number | null
          dt_cancelamento_nota?: string | null
          dt_emissao?: string | null
          dt_faturado?: string | null
          dt_inclusao?: string | null
          empresa?: string | null
          estado?: string | null
          grupo?: string | null
          grupo1?: string | null
          grupo2?: string | null
          id?: number
          id_cfo?: string | null
          importado_em?: string
          linha?: string | null
          lote?: string | null
          meio_pgto?: string | null
          mes?: string | null
          natureza?: string | null
          nota_cancelada?: string | null
          nr_nf?: string | null
          operacao?: string | null
          orig_ped?: string | null
          pedido_cancelado?: string | null
          qtd?: number | null
          semana?: string | null
          serie?: string | null
          tipo_documento?: string | null
          tipo_produto?: string | null
          vendedor?: string | null
          vt_desc?: number | null
          vt_fat_liquido?: number | null
          vt_frete?: number | null
          vt_total_item?: number | null
        }
        Update: {
          ano?: number | null
          anomes?: string | null
          canal_venda?: string | null
          cidade?: string | null
          cod_prod?: string | null
          cond_pgto?: string | null
          cont_ped?: number | null
          custo_unitario_estoque?: number | null
          desc_produto?: string | null
          dias_para_faturar?: number | null
          dt_cancelamento_nota?: string | null
          dt_emissao?: string | null
          dt_faturado?: string | null
          dt_inclusao?: string | null
          empresa?: string | null
          estado?: string | null
          grupo?: string | null
          grupo1?: string | null
          grupo2?: string | null
          id?: number
          id_cfo?: string | null
          importado_em?: string
          linha?: string | null
          lote?: string | null
          meio_pgto?: string | null
          mes?: string | null
          natureza?: string | null
          nota_cancelada?: string | null
          nr_nf?: string | null
          operacao?: string | null
          orig_ped?: string | null
          pedido_cancelado?: string | null
          qtd?: number | null
          semana?: string | null
          serie?: string | null
          tipo_documento?: string | null
          tipo_produto?: string | null
          vendedor?: string | null
          vt_desc?: number | null
          vt_fat_liquido?: number | null
          vt_frete?: number | null
          vt_total_item?: number | null
        }
        Relationships: []
      }
      erp_faturamento_pendente: {
        Row: {
          cliente: string | null
          comentario: string | null
          descricao: string | null
          id: number
          id_pedido: string | null
          importado_em: string
          produto: string | null
          qtd: number | null
        }
        ComputedFields: never
        Insert: {
          cliente?: string | null
          comentario?: string | null
          descricao?: string | null
          id?: number
          id_pedido?: string | null
          importado_em?: string
          produto?: string | null
          qtd?: number | null
        }
        Update: {
          cliente?: string | null
          comentario?: string | null
          descricao?: string | null
          id?: number
          id_pedido?: string | null
          importado_em?: string
          produto?: string | null
          qtd?: number | null
        }
        Relationships: []
      }
      erp_importacoes: {
        Row: {
          arquivo: string | null
          base: string
          id: number
          importado_em: string
          importado_por: string | null
          linhas: number
        }
        ComputedFields: never
        Insert: {
          arquivo?: string | null
          base: string
          id?: number
          importado_em?: string
          importado_por?: string | null
          linhas: number
        }
        Update: {
          arquivo?: string | null
          base?: string
          id?: number
          importado_em?: string
          importado_por?: string | null
          linhas?: number
        }
        Relationships: []
      }
      erp_producao_mes: {
        Row: {
          anomes: string | null
          descricao: string | null
          empresa: string | null
          id: number
          id_produto: string
          importado_em: string
          qtd_ja_produzida: number | null
          qtd_produzir: number | null
          status: string | null
          tipo_material: string | null
          um: string | null
        }
        ComputedFields: never
        Insert: {
          anomes?: string | null
          descricao?: string | null
          empresa?: string | null
          id?: number
          id_produto: string
          importado_em?: string
          qtd_ja_produzida?: number | null
          qtd_produzir?: number | null
          status?: string | null
          tipo_material?: string | null
          um?: string | null
        }
        Update: {
          anomes?: string | null
          descricao?: string | null
          empresa?: string | null
          id?: number
          id_produto?: string
          importado_em?: string
          qtd_ja_produzida?: number | null
          qtd_produzir?: number | null
          status?: string | null
          tipo_material?: string | null
          um?: string | null
        }
        Relationships: []
      }
      erp_producao_op: {
        Row: {
          custo_contabil: number | null
          descricao: string | null
          dt_prevista: string | null
          dt_producao: string | null
          dt_registro: string | null
          empresa: string | null
          id: number
          id_op: string
          id_produto: string
          id_seq: number | null
          importado_em: string
          qtd_prevista: number | null
          qtd_prod: number | null
          qtd_saldo: number | null
          status: string | null
          tipo_material: string | null
          um: string | null
        }
        ComputedFields: never
        Insert: {
          custo_contabil?: number | null
          descricao?: string | null
          dt_prevista?: string | null
          dt_producao?: string | null
          dt_registro?: string | null
          empresa?: string | null
          id?: number
          id_op: string
          id_produto: string
          id_seq?: number | null
          importado_em?: string
          qtd_prevista?: number | null
          qtd_prod?: number | null
          qtd_saldo?: number | null
          status?: string | null
          tipo_material?: string | null
          um?: string | null
        }
        Update: {
          custo_contabil?: number | null
          descricao?: string | null
          dt_prevista?: string | null
          dt_producao?: string | null
          dt_registro?: string | null
          empresa?: string | null
          id?: number
          id_op?: string
          id_produto?: string
          id_seq?: number | null
          importado_em?: string
          qtd_prevista?: number | null
          qtd_prod?: number | null
          qtd_saldo?: number | null
          status?: string | null
          tipo_material?: string | null
          um?: string | null
        }
        Relationships: []
      }
      erp_saldo_estoque: {
        Row: {
          ativo: string | null
          cod_barras: string | null
          custo_contabil: number | null
          custo_vlr: number | null
          descricao: string | null
          estoque_maximo: number | null
          estoque_minimo: number | null
          grupo: string | null
          id: number
          id_produto: string
          importado_em: string
          linha: string | null
          prod_ref1: string | null
          saldos: NonNullable<Json>
          saldos_kg: NonNullable<Json>
          tipo_material: string | null
          tipo_produto: string | null
          um: string | null
          validade_meses: number | null
        }
        ComputedFields: never
        Insert: {
          ativo?: string | null
          cod_barras?: string | null
          custo_contabil?: number | null
          custo_vlr?: number | null
          descricao?: string | null
          estoque_maximo?: number | null
          estoque_minimo?: number | null
          grupo?: string | null
          id?: number
          id_produto: string
          importado_em?: string
          linha?: string | null
          prod_ref1?: string | null
          saldos?: NonNullable<Json>
          saldos_kg?: NonNullable<Json>
          tipo_material?: string | null
          tipo_produto?: string | null
          um?: string | null
          validade_meses?: number | null
        }
        Update: {
          ativo?: string | null
          cod_barras?: string | null
          custo_contabil?: number | null
          custo_vlr?: number | null
          descricao?: string | null
          estoque_maximo?: number | null
          estoque_minimo?: number | null
          grupo?: string | null
          id?: number
          id_produto?: string
          importado_em?: string
          linha?: string | null
          prod_ref1?: string | null
          saldos?: NonNullable<Json>
          saldos_kg?: NonNullable<Json>
          tipo_material?: string | null
          tipo_produto?: string | null
          um?: string | null
          validade_meses?: number | null
        }
        Relationships: []
      }
      estoque_sistemico: {
        Row: {
          cliente: string
          custo_contabil: number | null
          custo_padrao: number | null
          custo_unitario: number
          data_importacao: string
          data_validade: string | null
          descricao: string
          ean: string | null
          id: string
          id_local: string
          id_produto: string
          importado_por: string | null
          lote: string
          origem: string
          origem_custo: string | null
          quantidade: number
          unidade: string
          validade_manual_em: string | null
        }
        ComputedFields: never
        Insert: {
          cliente?: string
          custo_contabil?: number | null
          custo_padrao?: number | null
          custo_unitario?: number
          data_importacao?: string
          data_validade?: string | null
          descricao?: string
          ean?: string | null
          id?: string
          id_local?: string
          id_produto: string
          importado_por?: string | null
          lote?: string
          origem?: string
          origem_custo?: string | null
          quantidade?: number
          unidade?: string
          validade_manual_em?: string | null
        }
        Update: {
          cliente?: string
          custo_contabil?: number | null
          custo_padrao?: number | null
          custo_unitario?: number
          data_importacao?: string
          data_validade?: string | null
          descricao?: string
          ean?: string | null
          id?: string
          id_local?: string
          id_produto?: string
          importado_por?: string | null
          lote?: string
          origem?: string
          origem_custo?: string | null
          quantidade?: number
          unidade?: string
          validade_manual_em?: string | null
        }
        Relationships: []
      }
      excecoes_fefo: {
        Row: {
          created_at: string
          criado_por: string | null
          id: string
          id_produto: string
          lote_mais_antigo: string
          motivo: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          criado_por?: string | null
          id?: string
          id_produto: string
          lote_mais_antigo: string
          motivo?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          criado_por?: string | null
          id?: string
          id_produto?: string
          lote_mais_antigo?: string
          motivo?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      familias: {
        Row: {
          codigo_produto: string
          created_at: string
          descricao_produto: string | null
          familia: string
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          codigo_produto: string
          created_at?: string
          descricao_produto?: string | null
          familia: string
          id?: string
          updated_at?: string
        }
        Update: {
          codigo_produto?: string
          created_at?: string
          descricao_produto?: string | null
          familia?: string
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      faturamento_pendente: {
        Row: {
          cliente: string | null
          comentario: string | null
          descricao: string | null
          id: number
          id_pedido: string
          linhas: number
          loja: string | null
          motivo: string | null
          primeiro_envio_em: string
          produto: string
          qtd: number
          resolvida_em: string | null
          ultimo_envio_em: string
        }
        ComputedFields: never
        Insert: {
          cliente?: string | null
          comentario?: string | null
          descricao?: string | null
          id?: number
          id_pedido: string
          linhas?: number
          loja?: string | null
          motivo?: string | null
          primeiro_envio_em?: string
          produto: string
          qtd?: number
          resolvida_em?: string | null
          ultimo_envio_em?: string
        }
        Update: {
          cliente?: string | null
          comentario?: string | null
          descricao?: string | null
          id?: number
          id_pedido?: string
          linhas?: number
          loja?: string | null
          motivo?: string | null
          primeiro_envio_em?: string
          produto?: string
          qtd?: number
          resolvida_em?: string | null
          ultimo_envio_em?: string
        }
        Relationships: []
      }
      fechamentos_mensais: {
        Row: {
          acoes_concluidas: number
          acoes_criadas: number
          acoes_em_aberto: number
          aderencia_fefo: number | null
          ano: number
          created_at: string
          data_fim: string
          data_inicio: string
          destaques: NonNullable<Json>
          enviado_email_em: string | null
          gerado_por: string | null
          gerado_por_nome: string | null
          id: string
          mes: number
          observacao: string | null
          resumo: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          acoes_concluidas?: number
          acoes_criadas?: number
          acoes_em_aberto?: number
          aderencia_fefo?: number | null
          ano: number
          created_at?: string
          data_fim: string
          data_inicio: string
          destaques?: NonNullable<Json>
          enviado_email_em?: string | null
          gerado_por?: string | null
          gerado_por_nome?: string | null
          id?: string
          mes: number
          observacao?: string | null
          resumo?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          acoes_concluidas?: number
          acoes_criadas?: number
          acoes_em_aberto?: number
          aderencia_fefo?: number | null
          ano?: number
          created_at?: string
          data_fim?: string
          data_inicio?: string
          destaques?: NonNullable<Json>
          enviado_email_em?: string | null
          gerado_por?: string | null
          gerado_por_nome?: string | null
          id?: string
          mes?: number
          observacao?: string | null
          resumo?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      ficha_tecnica_bom: {
        Row: {
          created_at: string
          criado_por: string | null
          custo: number
          gera_oc: boolean
          id: string
          id_item: string
          id_produto: string
          id_subconjunto: string
          item: string | null
          item_unidade: string | null
          linha_origem: string | null
          produto: string | null
          qtd: number
          subconjunto: string | null
          tem_filho: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          criado_por?: string | null
          custo?: number
          gera_oc?: boolean
          id?: string
          id_item: string
          id_produto: string
          id_subconjunto?: string
          item?: string | null
          item_unidade?: string | null
          linha_origem?: string | null
          produto?: string | null
          qtd?: number
          subconjunto?: string | null
          tem_filho?: boolean
          updated_at?: string
        }
        Update: {
          created_at?: string
          criado_por?: string | null
          custo?: number
          gera_oc?: boolean
          id?: string
          id_item?: string
          id_produto?: string
          id_subconjunto?: string
          item?: string | null
          item_unidade?: string | null
          linha_origem?: string | null
          produto?: string | null
          qtd?: number
          subconjunto?: string | null
          tem_filho?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      ficha_tecnica_revisoes: {
        Row: {
          aplicada_em: string | null
          aplicada_por: string | null
          aprovador_producao_em: string | null
          aprovador_producao_id: string | null
          aprovador_suprimentos_em: string | null
          aprovador_suprimentos_id: string | null
          criado_em: string
          criado_por: string | null
          ficha_tecnica_bom_versao_anterior: Json | null
          id: string
          justificativa: string | null
          material_desc: string | null
          material_id: string
          metodo_calculo: string | null
          motivo_rejeicao: string | null
          produto_desc: string | null
          produto_id: string
          qtd_atual: number
          qtd_sugerida: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          aplicada_em?: string | null
          aplicada_por?: string | null
          aprovador_producao_em?: string | null
          aprovador_producao_id?: string | null
          aprovador_suprimentos_em?: string | null
          aprovador_suprimentos_id?: string | null
          criado_em?: string
          criado_por?: string | null
          ficha_tecnica_bom_versao_anterior?: Json | null
          id?: string
          justificativa?: string | null
          material_desc?: string | null
          material_id: string
          metodo_calculo?: string | null
          motivo_rejeicao?: string | null
          produto_desc?: string | null
          produto_id: string
          qtd_atual?: number
          qtd_sugerida?: number
          status?: string
          updated_at?: string
        }
        Update: {
          aplicada_em?: string | null
          aplicada_por?: string | null
          aprovador_producao_em?: string | null
          aprovador_producao_id?: string | null
          aprovador_suprimentos_em?: string | null
          aprovador_suprimentos_id?: string | null
          criado_em?: string
          criado_por?: string | null
          ficha_tecnica_bom_versao_anterior?: Json | null
          id?: string
          justificativa?: string | null
          material_desc?: string | null
          material_id?: string
          metodo_calculo?: string | null
          motivo_rejeicao?: string | null
          produto_desc?: string | null
          produto_id?: string
          qtd_atual?: number
          qtd_sugerida?: number
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      grupo_produtos: {
        Row: {
          codigo_produto: string
          created_at: string
          eh_produto_local: boolean
          grupo: string
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          codigo_produto: string
          created_at?: string
          eh_produto_local?: boolean
          grupo: string
          id?: string
          updated_at?: string
        }
        Update: {
          codigo_produto?: string
          created_at?: string
          eh_produto_local?: boolean
          grupo?: string
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      historico_consumo: {
        Row: {
          created_at: string
          data_movimento: string
          descricao: string | null
          id: string
          importado_por: string | null
          origem: string
          quantidade: number
          sku: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data_movimento: string
          descricao?: string | null
          id?: string
          importado_por?: string | null
          origem: string
          quantidade?: number
          sku: string
        }
        Update: {
          created_at?: string
          data_movimento?: string
          descricao?: string | null
          id?: string
          importado_por?: string | null
          origem?: string
          quantidade?: number
          sku?: string
        }
        Relationships: []
      }
      ia_controle_execucoes: {
        Row: {
          created_at: string
          data: string
          falhas: Json | null
          id: string
          pontos: number
          resumo: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data: string
          falhas?: Json | null
          id?: string
          pontos?: number
          resumo?: string | null
        }
        Update: {
          created_at?: string
          data?: string
          falhas?: Json | null
          id?: string
          pontos?: number
          resumo?: string | null
        }
        Relationships: []
      }
      ia_controle_feedback: {
        Row: {
          alvo_id: string | null
          alvo_tipo: string
          chave: string
          comentario: string | null
          created_at: string
          id: string
          nota: number
          usuario: string
        }
        ComputedFields: never
        Insert: {
          alvo_id?: string | null
          alvo_tipo: string
          chave?: string
          comentario?: string | null
          created_at?: string
          id?: string
          nota: number
          usuario?: string
        }
        Update: {
          alvo_id?: string | null
          alvo_tipo?: string
          chave?: string
          comentario?: string | null
          created_at?: string
          id?: string
          nota?: number
          usuario?: string
        }
        Relationships: []
      }
      ia_controle_memoria: {
        Row: {
          ativo: boolean
          created_at: string
          criado_por: string | null
          id: string
          origem: string
          texto: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          criado_por?: string | null
          id?: string
          origem?: string
          texto: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          criado_por?: string | null
          id?: string
          origem?: string
          texto?: string
        }
        Relationships: []
      }
      ia_controle_mensagens: {
        Row: {
          consultas: Json | null
          conteudo: string
          conversa_id: string
          created_at: string
          id: string
          papel: string
          usuario: string
        }
        ComputedFields: never
        Insert: {
          consultas?: Json | null
          conteudo: string
          conversa_id: string
          created_at?: string
          id?: string
          papel: string
          usuario?: string
        }
        Update: {
          consultas?: Json | null
          conteudo?: string
          conversa_id?: string
          created_at?: string
          id?: string
          papel?: string
          usuario?: string
        }
        Relationships: []
      }
      ia_controle_propostas: {
        Row: {
          area: string | null
          chave: string
          created_at: string
          criado_por: string | null
          decidido_em: string | null
          decidido_por: string | null
          descricao: string
          diagnostico: string | null
          id: string
          indicador: string | null
          link: string | null
          motivo_rejeicao: string | null
          plano_id: string
          prazo: string | null
          prioridade: string
          radar_id: string | null
          status: string
          tarefa_id: string | null
          titulo: string
        }
        ComputedFields: never
        Insert: {
          area?: string | null
          chave?: string
          created_at?: string
          criado_por?: string | null
          decidido_em?: string | null
          decidido_por?: string | null
          descricao: string
          diagnostico?: string | null
          id?: string
          indicador?: string | null
          link?: string | null
          motivo_rejeicao?: string | null
          plano_id: string
          prazo?: string | null
          prioridade?: string
          radar_id?: string | null
          status?: string
          tarefa_id?: string | null
          titulo: string
        }
        Update: {
          area?: string | null
          chave?: string
          created_at?: string
          criado_por?: string | null
          decidido_em?: string | null
          decidido_por?: string | null
          descricao?: string
          diagnostico?: string | null
          id?: string
          indicador?: string | null
          link?: string | null
          motivo_rejeicao?: string | null
          plano_id?: string
          prazo?: string | null
          prioridade?: string
          radar_id?: string | null
          status?: string
          tarefa_id?: string | null
          titulo?: string
        }
        Relationships: [
          {
            foreignKeyName: "ia_controle_propostas_radar_id_fkey"
            columns: ["radar_id"]
            isOneToOne: false
            referencedRelation: "ia_controle_radar"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ia_controle_propostas_tarefa_id_fkey"
            columns: ["tarefa_id"]
            isOneToOne: false
            referencedRelation: "tarefas_operacionais"
            referencedColumns: ["id"]
          },
        ]
      }
      ia_controle_radar: {
        Row: {
          chave: string
          created_at: string
          data: string
          descricao: string
          id: string
          link: string | null
          metrica: NonNullable<Json>
          origem: string
          peso: number
          pilar: string
          prioridade: number
          severidade: number
          status: string
          status_em: string | null
          status_por: string | null
          titulo: string
        }
        ComputedFields: never
        Insert: {
          chave: string
          created_at?: string
          data: string
          descricao: string
          id?: string
          link?: string | null
          metrica?: NonNullable<Json>
          origem: string
          peso?: number
          pilar: string
          prioridade?: number
          severidade: number
          status?: string
          status_em?: string | null
          status_por?: string | null
          titulo: string
        }
        Update: {
          chave?: string
          created_at?: string
          data?: string
          descricao?: string
          id?: string
          link?: string | null
          metrica?: NonNullable<Json>
          origem?: string
          peso?: number
          pilar?: string
          prioridade?: number
          severidade?: number
          status?: string
          status_em?: string | null
          status_por?: string | null
          titulo?: string
        }
        Relationships: []
      }
      imob_inventario_itens: {
        Row: {
          contado_em: string | null
          contado_por: string | null
          inventario_id: string
          item_id: string
          local_contado: string | null
          observacao: string | null
          qtd_contada: number | null
          qtd_sistema: number
        }
        ComputedFields: never
        Insert: {
          contado_em?: string | null
          contado_por?: string | null
          inventario_id: string
          item_id: string
          local_contado?: string | null
          observacao?: string | null
          qtd_contada?: number | null
          qtd_sistema: number
        }
        Update: {
          contado_em?: string | null
          contado_por?: string | null
          inventario_id?: string
          item_id?: string
          local_contado?: string | null
          observacao?: string | null
          qtd_contada?: number | null
          qtd_sistema?: number
        }
        Relationships: [
          {
            foreignKeyName: "imob_inventario_itens_inventario_id_fkey"
            columns: ["inventario_id"]
            isOneToOne: false
            referencedRelation: "imob_inventarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "imob_inventario_itens_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "imob_itens"
            referencedColumns: ["id"]
          },
        ]
      }
      imob_inventarios: {
        Row: {
          criado_em: string
          criado_por: string | null
          finalizado_em: string | null
          finalizado_por: string | null
          id: string
          nome: string
          observacao: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          criado_por?: string | null
          finalizado_em?: string | null
          finalizado_por?: string | null
          id?: string
          nome: string
          observacao?: string | null
          status?: string
        }
        Update: {
          criado_em?: string
          criado_por?: string | null
          finalizado_em?: string | null
          finalizado_por?: string | null
          id?: string
          nome?: string
          observacao?: string | null
          status?: string
        }
        Relationships: []
      }
      imob_itens: {
        Row: {
          ativo: boolean
          atualizado_em: string
          categoria: string | null
          codigo: string
          criado_em: string
          criado_por: string | null
          data_entrada: string | null
          descricao: string
          estoque_min: number
          fabricante: string | null
          foto_path: string | null
          id: string
          local: string | null
          numero_serie: string | null
          observacao: string | null
          qtd: number
          responsavel: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          categoria?: string | null
          codigo: string
          criado_em?: string
          criado_por?: string | null
          data_entrada?: string | null
          descricao: string
          estoque_min?: number
          fabricante?: string | null
          foto_path?: string | null
          id?: string
          local?: string | null
          numero_serie?: string | null
          observacao?: string | null
          qtd?: number
          responsavel?: string | null
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          categoria?: string | null
          codigo?: string
          criado_em?: string
          criado_por?: string | null
          data_entrada?: string | null
          descricao?: string
          estoque_min?: number
          fabricante?: string | null
          foto_path?: string | null
          id?: string
          local?: string | null
          numero_serie?: string | null
          observacao?: string | null
          qtd?: number
          responsavel?: string | null
        }
        Relationships: []
      }
      imob_movimentos: {
        Row: {
          criado_em: string
          documento: string | null
          id: number
          inventario_id: string | null
          item_id: string
          motivo: string | null
          qtd: number
          saldo_antes: number
          saldo_depois: number
          tipo: string
          usuario: string | null
          usuario_nome: string | null
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          documento?: string | null
          id?: number
          inventario_id?: string | null
          item_id: string
          motivo?: string | null
          qtd: number
          saldo_antes: number
          saldo_depois: number
          tipo: string
          usuario?: string | null
          usuario_nome?: string | null
        }
        Update: {
          criado_em?: string
          documento?: string | null
          id?: number
          inventario_id?: string | null
          item_id?: string
          motivo?: string | null
          qtd?: number
          saldo_antes?: number
          saldo_depois?: number
          tipo?: string
          usuario?: string | null
          usuario_nome?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "imob_movimentos_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "imob_itens"
            referencedColumns: ["id"]
          },
        ]
      }
      importacoes_estoque: {
        Row: {
          arquivo: string
          atualizados: number
          created_at: string
          data_importacao: string
          detalhes: Json | null
          erros: number
          id: string
          novos: number
          registros_processados: number
          usuario: string | null
        }
        ComputedFields: never
        Insert: {
          arquivo?: string
          atualizados?: number
          created_at?: string
          data_importacao?: string
          detalhes?: Json | null
          erros?: number
          id?: string
          novos?: number
          registros_processados?: number
          usuario?: string | null
        }
        Update: {
          arquivo?: string
          atualizados?: number
          created_at?: string
          data_importacao?: string
          detalhes?: Json | null
          erros?: number
          id?: string
          novos?: number
          registros_processados?: number
          usuario?: string | null
        }
        Relationships: []
      }
      integracao_acoes: {
        Row: {
          acao: string
          concluida: boolean
          concluida_em: string | null
          concluida_por: string | null
          created_at: string
          entregavel: string | null
          etapa: number
          frente: string | null
          id: string
          observacao: string | null
          ordem: number
          plano_id: string
          prazo_dia: number
          recorrente: boolean
          responsavel: string | null
          rota: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          acao: string
          concluida?: boolean
          concluida_em?: string | null
          concluida_por?: string | null
          created_at?: string
          entregavel?: string | null
          etapa: number
          frente?: string | null
          id?: string
          observacao?: string | null
          ordem?: number
          plano_id: string
          prazo_dia?: number
          recorrente?: boolean
          responsavel?: string | null
          rota?: string | null
          updated_at?: string
        }
        Update: {
          acao?: string
          concluida?: boolean
          concluida_em?: string | null
          concluida_por?: string | null
          created_at?: string
          entregavel?: string | null
          etapa?: number
          frente?: string | null
          id?: string
          observacao?: string | null
          ordem?: number
          plano_id?: string
          prazo_dia?: number
          recorrente?: boolean
          responsavel?: string | null
          rota?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "integracao_acoes_plano_id_fkey"
            columns: ["plano_id"]
            isOneToOne: false
            referencedRelation: "integracao_planos"
            referencedColumns: ["id"]
          },
        ]
      }
      integracao_planos: {
        Row: {
          created_at: string
          criado_por: string | null
          data_inicio: string
          etapa_atual: number
          gestor_nome: string | null
          id: string
          indicadores: NonNullable<Json>
          observacao: string | null
          padrinho_nome: string | null
          pessoa_id: string | null
          pessoa_nome: string
          portoes: NonNullable<Json>
          status: string
          titulo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          criado_por?: string | null
          data_inicio: string
          etapa_atual?: number
          gestor_nome?: string | null
          id?: string
          indicadores?: NonNullable<Json>
          observacao?: string | null
          padrinho_nome?: string | null
          pessoa_id?: string | null
          pessoa_nome: string
          portoes?: NonNullable<Json>
          status?: string
          titulo: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          criado_por?: string | null
          data_inicio?: string
          etapa_atual?: number
          gestor_nome?: string | null
          id?: string
          indicadores?: NonNullable<Json>
          observacao?: string | null
          padrinho_nome?: string | null
          pessoa_id?: string | null
          pessoa_nome?: string
          portoes?: NonNullable<Json>
          status?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: []
      }
      inv_dupla_grupos: {
        Row: {
          dupla_id: string
          grupo: string
          id: number
          inventario_id: string
        }
        ComputedFields: never
        Insert: {
          dupla_id: string
          grupo: string
          id?: number
          inventario_id: string
        }
        Update: {
          dupla_id?: string
          grupo?: string
          id?: number
          inventario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inv_dupla_grupos_dupla_id_fkey"
            columns: ["dupla_id"]
            isOneToOne: false
            referencedRelation: "inv_duplas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inv_dupla_grupos_inventario_id_fkey"
            columns: ["inventario_id"]
            isOneToOne: false
            referencedRelation: "inv_inventarios"
            referencedColumns: ["id"]
          },
        ]
      }
      inv_duplas: {
        Row: {
          conta: boolean
          contagem_concluida_em: string | null
          created_at: string
          id: string
          inventario_id: string
          membro1: string
          membro2: string | null
          nome: string
          reconta: boolean
          recontada_por: string | null
          recontagem_concluida_em: string | null
        }
        ComputedFields: never
        Insert: {
          conta?: boolean
          contagem_concluida_em?: string | null
          created_at?: string
          id?: string
          inventario_id: string
          membro1: string
          membro2?: string | null
          nome: string
          reconta?: boolean
          recontada_por?: string | null
          recontagem_concluida_em?: string | null
        }
        Update: {
          conta?: boolean
          contagem_concluida_em?: string | null
          created_at?: string
          id?: string
          inventario_id?: string
          membro1?: string
          membro2?: string | null
          nome?: string
          reconta?: boolean
          recontada_por?: string | null
          recontagem_concluida_em?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inv_duplas_inventario_id_fkey"
            columns: ["inventario_id"]
            isOneToOne: false
            referencedRelation: "inv_inventarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inv_duplas_recontada_por_fkey"
            columns: ["recontada_por"]
            isOneToOne: false
            referencedRelation: "inv_duplas"
            referencedColumns: ["id"]
          },
        ]
      }
      inv_eventos: {
        Row: {
          codigo_produto: string | null
          detalhe: Json | null
          em: string
          evento: string
          id: number
          inventario_id: string
          usuario: string | null
        }
        ComputedFields: never
        Insert: {
          codigo_produto?: string | null
          detalhe?: Json | null
          em?: string
          evento: string
          id?: number
          inventario_id: string
          usuario?: string | null
        }
        Update: {
          codigo_produto?: string | null
          detalhe?: Json | null
          em?: string
          evento?: string
          id?: number
          inventario_id?: string
          usuario?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inv_eventos_inventario_id_fkey"
            columns: ["inventario_id"]
            isOneToOne: false
            referencedRelation: "inv_inventarios"
            referencedColumns: ["id"]
          },
        ]
      }
      inv_inventarios: {
        Row: {
          almoxarifado: string
          apurado_em: string | null
          created_at: string
          criado_por: string | null
          criterio_abc: string | null
          data_geracao: string
          dupla_padrao_id: string | null
          exibir_sistema: boolean
          fechamento_gerado_em: string | null
          fechamento_id: number | null
          finalizado_em: string | null
          finalizado_por: string | null
          fluxo_auditado: boolean
          gerada_em: string | null
          gerada_por: string | null
          id: string
          justificativa_finalizacao: string | null
          modo_recontagem: string
          numero: number
          observacao: string | null
          so_grupos_duplas: boolean
          status: string
          terceira_dupla_id: string | null
          titulo: string
          tolerancia_pct: number
        }
        ComputedFields: never
        Insert: {
          almoxarifado: string
          apurado_em?: string | null
          created_at?: string
          criado_por?: string | null
          criterio_abc?: string | null
          data_geracao: string
          dupla_padrao_id?: string | null
          exibir_sistema?: boolean
          fechamento_gerado_em?: string | null
          fechamento_id?: number | null
          finalizado_em?: string | null
          finalizado_por?: string | null
          fluxo_auditado?: boolean
          gerada_em?: string | null
          gerada_por?: string | null
          id?: string
          justificativa_finalizacao?: string | null
          modo_recontagem?: string
          numero?: number
          observacao?: string | null
          so_grupos_duplas?: boolean
          status?: string
          terceira_dupla_id?: string | null
          titulo: string
          tolerancia_pct?: number
        }
        Update: {
          almoxarifado?: string
          apurado_em?: string | null
          created_at?: string
          criado_por?: string | null
          criterio_abc?: string | null
          data_geracao?: string
          dupla_padrao_id?: string | null
          exibir_sistema?: boolean
          fechamento_gerado_em?: string | null
          fechamento_id?: number | null
          finalizado_em?: string | null
          finalizado_por?: string | null
          fluxo_auditado?: boolean
          gerada_em?: string | null
          gerada_por?: string | null
          id?: string
          justificativa_finalizacao?: string | null
          modo_recontagem?: string
          numero?: number
          observacao?: string | null
          so_grupos_duplas?: boolean
          status?: string
          terceira_dupla_id?: string | null
          titulo?: string
          tolerancia_pct?: number
        }
        Relationships: [
          {
            foreignKeyName: "inv_inventarios_terceira_dupla_id_fkey"
            columns: ["terceira_dupla_id"]
            isOneToOne: false
            referencedRelation: "inv_duplas"
            referencedColumns: ["id"]
          },
        ]
      }
      inv_itens: {
        Row: {
          codigo_produto: string
          contado_em: string | null
          contado_por: string | null
          created_at: string
          created_by: string | null
          custo_unitario: number | null
          descricao: string | null
          divergente: boolean | null
          dupla_id: string | null
          dupla_recontagem_id: string | null
          dupla_terceira_id: string | null
          etapa_auditoria: string | null
          final_forcado: boolean
          grupo: string | null
          id: string
          identificado_recontagem: boolean | null
          inventario_id: string
          local_fisico: string | null
          lote: string
          observacao: string | null
          origem_c2: string | null
          origem_c3: string | null
          origem_item: string
          posicoes_extra: Json | null
          qtd_contagem: number | null
          qtd_faturada: number
          qtd_final: number | null
          qtd_recontagem: number | null
          qtd_sistema: number
          qtd_terceira: number | null
          recontado_em: string | null
          recontado_por: string | null
          recontagem_liberada_em: string | null
          tentativas_contagem: number
          tentativas_recontagem: number
          tentativas_terceira: number
          terceira_em: string | null
          terceira_liberada_em: string | null
          terceira_obs: string | null
          terceira_por: string | null
          unidade: string | null
          validade: string | null
        }
        ComputedFields: never
        Insert: {
          codigo_produto: string
          contado_em?: string | null
          contado_por?: string | null
          created_at?: string
          created_by?: string | null
          custo_unitario?: number | null
          descricao?: string | null
          divergente?: boolean | null
          dupla_id?: string | null
          dupla_recontagem_id?: string | null
          dupla_terceira_id?: string | null
          etapa_auditoria?: string | null
          final_forcado?: boolean
          grupo?: string | null
          id?: string
          identificado_recontagem?: boolean | null
          inventario_id: string
          local_fisico?: string | null
          lote?: string
          observacao?: string | null
          origem_c2?: string | null
          origem_c3?: string | null
          origem_item?: string
          posicoes_extra?: Json | null
          qtd_contagem?: number | null
          qtd_faturada?: number
          qtd_final?: number | null
          qtd_recontagem?: number | null
          qtd_sistema?: number
          qtd_terceira?: number | null
          recontado_em?: string | null
          recontado_por?: string | null
          recontagem_liberada_em?: string | null
          tentativas_contagem?: number
          tentativas_recontagem?: number
          tentativas_terceira?: number
          terceira_em?: string | null
          terceira_liberada_em?: string | null
          terceira_obs?: string | null
          terceira_por?: string | null
          unidade?: string | null
          validade?: string | null
        }
        Update: {
          codigo_produto?: string
          contado_em?: string | null
          contado_por?: string | null
          created_at?: string
          created_by?: string | null
          custo_unitario?: number | null
          descricao?: string | null
          divergente?: boolean | null
          dupla_id?: string | null
          dupla_recontagem_id?: string | null
          dupla_terceira_id?: string | null
          etapa_auditoria?: string | null
          final_forcado?: boolean
          grupo?: string | null
          id?: string
          identificado_recontagem?: boolean | null
          inventario_id?: string
          local_fisico?: string | null
          lote?: string
          observacao?: string | null
          origem_c2?: string | null
          origem_c3?: string | null
          origem_item?: string
          posicoes_extra?: Json | null
          qtd_contagem?: number | null
          qtd_faturada?: number
          qtd_final?: number | null
          qtd_recontagem?: number | null
          qtd_sistema?: number
          qtd_terceira?: number | null
          recontado_em?: string | null
          recontado_por?: string | null
          recontagem_liberada_em?: string | null
          tentativas_contagem?: number
          tentativas_recontagem?: number
          tentativas_terceira?: number
          terceira_em?: string | null
          terceira_liberada_em?: string | null
          terceira_obs?: string | null
          terceira_por?: string | null
          unidade?: string | null
          validade?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inv_itens_dupla_id_fkey"
            columns: ["dupla_id"]
            isOneToOne: false
            referencedRelation: "inv_duplas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inv_itens_dupla_recontagem_id_fkey"
            columns: ["dupla_recontagem_id"]
            isOneToOne: false
            referencedRelation: "inv_duplas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inv_itens_dupla_terceira_id_fkey"
            columns: ["dupla_terceira_id"]
            isOneToOne: false
            referencedRelation: "inv_duplas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inv_itens_inventario_id_fkey"
            columns: ["inventario_id"]
            isOneToOne: false
            referencedRelation: "inv_inventarios"
            referencedColumns: ["id"]
          },
        ]
      }
      inv_slack_trend_assinaturas: {
        Row: {
          adicionado_por: string | null
          comentario: string | null
          created_at: string
          decidido_em: string | null
          decisao: string | null
          id: number
          origem: string | null
          papel: string
          trend_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          adicionado_por?: string | null
          comentario?: string | null
          created_at?: string
          decidido_em?: string | null
          decisao?: string | null
          id?: number
          origem?: string | null
          papel: string
          trend_id: string
          user_id: string
        }
        Update: {
          adicionado_por?: string | null
          comentario?: string | null
          created_at?: string
          decidido_em?: string | null
          decisao?: string | null
          id?: number
          origem?: string | null
          papel?: string
          trend_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inv_slack_trend_assinaturas_trend_id_fkey"
            columns: ["trend_id"]
            isOneToOne: false
            referencedRelation: "inv_slack_trends"
            referencedColumns: ["id"]
          },
        ]
      }
      inv_slack_trends: {
        Row: {
          aprovacao_ts: string | null
          canal: string
          comentario: string | null
          created_at: string
          decidido_em: string | null
          decidido_por: string | null
          enviado_por: string | null
          erro: string | null
          id: string
          inventario_id: string
          link: string | null
          numero: number
          observacao: string | null
          responsaveis: string[]
          resumo: NonNullable<Json>
          status: string
          thread_ts: string | null
        }
        ComputedFields: never
        Insert: {
          aprovacao_ts?: string | null
          canal: string
          comentario?: string | null
          created_at?: string
          decidido_em?: string | null
          decidido_por?: string | null
          enviado_por?: string | null
          erro?: string | null
          id?: string
          inventario_id: string
          link?: string | null
          numero?: number
          observacao?: string | null
          responsaveis?: string[]
          resumo?: NonNullable<Json>
          status?: string
          thread_ts?: string | null
        }
        Update: {
          aprovacao_ts?: string | null
          canal?: string
          comentario?: string | null
          created_at?: string
          decidido_em?: string | null
          decidido_por?: string | null
          enviado_por?: string | null
          erro?: string | null
          id?: string
          inventario_id?: string
          link?: string | null
          numero?: number
          observacao?: string | null
          responsaveis?: string[]
          resumo?: NonNullable<Json>
          status?: string
          thread_ts?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inv_slack_trends_inventario_id_fkey"
            columns: ["inventario_id"]
            isOneToOne: false
            referencedRelation: "inv_inventarios"
            referencedColumns: ["id"]
          },
        ]
      }
      inventario: {
        Row: {
          acuracidade: number | null
          aprovado_em: string | null
          aprovado_por: string | null
          contagem_numero: number
          custo_unitario: number
          data_contagem: string
          data_validade: string | null
          descricao: string
          divergencia: number | null
          id: string
          id_local: string
          id_produto: string
          lote: string
          observacao: string | null
          origem: string
          quantidade_contada: number
          saldo_sistemico: number
          sincronizado: boolean
          status: string
          unidade: string
          usuario: string | null
          valor_divergencia: number | null
        }
        ComputedFields: never
        Insert: {
          acuracidade?: number | null
          aprovado_em?: string | null
          aprovado_por?: string | null
          contagem_numero?: number
          custo_unitario?: number
          data_contagem?: string
          data_validade?: string | null
          descricao?: string
          divergencia?: number | null
          id?: string
          id_local?: string
          id_produto: string
          lote?: string
          observacao?: string | null
          origem?: string
          quantidade_contada?: number
          saldo_sistemico?: number
          sincronizado?: boolean
          status?: string
          unidade?: string
          usuario?: string | null
          valor_divergencia?: number | null
        }
        Update: {
          acuracidade?: number | null
          aprovado_em?: string | null
          aprovado_por?: string | null
          contagem_numero?: number
          custo_unitario?: number
          data_contagem?: string
          data_validade?: string | null
          descricao?: string
          divergencia?: number | null
          id?: string
          id_local?: string
          id_produto?: string
          lote?: string
          observacao?: string | null
          origem?: string
          quantidade_contada?: number
          saldo_sistemico?: number
          sincronizado?: boolean
          status?: string
          unidade?: string
          usuario?: string | null
          valor_divergencia?: number | null
        }
        Relationships: []
      }
      inventario_arquivado: {
        Row: {
          acuracidade: number | null
          aprovado_em: string | null
          aprovado_por: string | null
          arquivado_em: string
          arquivado_por: string | null
          contagem_numero: number
          custo_unitario: number
          data_contagem: string
          data_validade: string | null
          descricao: string
          divergencia: number | null
          escopo_lote: string | null
          id: string
          id_local: string
          id_produto: string
          inventario_id: string | null
          lote: string
          motivo_arquivamento: string | null
          observacao: string | null
          origem: string
          quantidade_contada: number
          saldo_sistemico: number
          sincronizado: boolean
          status: string
          unidade: string
          usuario: string | null
          valor_divergencia: number | null
        }
        ComputedFields: never
        Insert: {
          acuracidade?: number | null
          aprovado_em?: string | null
          aprovado_por?: string | null
          arquivado_em?: string
          arquivado_por?: string | null
          contagem_numero: number
          custo_unitario: number
          data_contagem: string
          data_validade?: string | null
          descricao: string
          divergencia?: number | null
          escopo_lote?: string | null
          id?: string
          id_local: string
          id_produto: string
          inventario_id?: string | null
          lote: string
          motivo_arquivamento?: string | null
          observacao?: string | null
          origem: string
          quantidade_contada: number
          saldo_sistemico: number
          sincronizado?: boolean
          status: string
          unidade: string
          usuario?: string | null
          valor_divergencia?: number | null
        }
        Update: {
          acuracidade?: number | null
          aprovado_em?: string | null
          aprovado_por?: string | null
          arquivado_em?: string
          arquivado_por?: string | null
          contagem_numero?: number
          custo_unitario?: number
          data_contagem?: string
          data_validade?: string | null
          descricao?: string
          divergencia?: number | null
          escopo_lote?: string | null
          id?: string
          id_local?: string
          id_produto?: string
          inventario_id?: string | null
          lote?: string
          motivo_arquivamento?: string | null
          observacao?: string | null
          origem?: string
          quantidade_contada?: number
          saldo_sistemico?: number
          sincronizado?: boolean
          status?: string
          unidade?: string
          usuario?: string | null
          valor_divergencia?: number | null
        }
        Relationships: []
      }
      inventarios_agendados: {
        Row: {
          almoxarifado: string
          antecedencia_dias: number
          created_at: string
          criado_por: string | null
          data_inventario: string
          historico: NonNullable<Json>
          id: string
          liberacao_obs: string | null
          liberado_em: string | null
          liberado_nome: string | null
          liberado_por: string | null
          observacao: string | null
          pendencias_na_liberacao: Json | null
          responsavel_id: string | null
          responsavel_nome: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          almoxarifado: string
          antecedencia_dias?: number
          created_at?: string
          criado_por?: string | null
          data_inventario: string
          historico?: NonNullable<Json>
          id?: string
          liberacao_obs?: string | null
          liberado_em?: string | null
          liberado_nome?: string | null
          liberado_por?: string | null
          observacao?: string | null
          pendencias_na_liberacao?: Json | null
          responsavel_id?: string | null
          responsavel_nome?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          almoxarifado?: string
          antecedencia_dias?: number
          created_at?: string
          criado_por?: string | null
          data_inventario?: string
          historico?: NonNullable<Json>
          id?: string
          liberacao_obs?: string | null
          liberado_em?: string | null
          liberado_nome?: string | null
          liberado_por?: string | null
          observacao?: string | null
          pendencias_na_liberacao?: Json | null
          responsavel_id?: string | null
          responsavel_nome?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventarios_agendados_almoxarifado_fkey"
            columns: ["almoxarifado"]
            isOneToOne: false
            referencedRelation: "origens"
            referencedColumns: ["codigo_origem"]
          },
        ]
      }
      itens_missao_lotes: {
        Row: {
          created_at: string
          data_validade_manual: string | null
          eh_nao_relacionado: boolean
          id: string
          item_missao_id: string
          lote: string | null
          lote_manual_texto: string | null
          quantidade_contada: number
          saldo_sistemico_lote: number | null
          updated_at: string
          usuario: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data_validade_manual?: string | null
          eh_nao_relacionado?: boolean
          id?: string
          item_missao_id: string
          lote?: string | null
          lote_manual_texto?: string | null
          quantidade_contada?: number
          saldo_sistemico_lote?: number | null
          updated_at?: string
          usuario?: string | null
        }
        Update: {
          created_at?: string
          data_validade_manual?: string | null
          eh_nao_relacionado?: boolean
          id?: string
          item_missao_id?: string
          lote?: string | null
          lote_manual_texto?: string | null
          quantidade_contada?: number
          saldo_sistemico_lote?: number | null
          updated_at?: string
          usuario?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "itens_missao_lotes_item_missao_id_fkey"
            columns: ["item_missao_id"]
            isOneToOne: false
            referencedRelation: "missoes_itens"
            referencedColumns: ["id"]
          },
        ]
      }
      locais: {
        Row: {
          ativo: boolean
          created_at: string
          id: string
          nome: string
          origem: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          id?: string
          nome: string
          origem?: string | null
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          id?: string
          nome?: string
          origem?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      log_analises_cotacao: {
        Row: {
          comentario: string | null
          cotacao_recomendada: string | null
          created_at: string
          created_by: string | null
          decidido_em: string | null
          decidido_por: string | null
          enviado_em: string | null
          enviado_por: string | null
          id: string
          parametros: NonNullable<Json>
          resultado: NonNullable<Json>
          solicitacao_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          comentario?: string | null
          cotacao_recomendada?: string | null
          created_at?: string
          created_by?: string | null
          decidido_em?: string | null
          decidido_por?: string | null
          enviado_em?: string | null
          enviado_por?: string | null
          id?: string
          parametros: NonNullable<Json>
          resultado: NonNullable<Json>
          solicitacao_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          comentario?: string | null
          cotacao_recomendada?: string | null
          created_at?: string
          created_by?: string | null
          decidido_em?: string | null
          decidido_por?: string | null
          enviado_em?: string | null
          enviado_por?: string | null
          id?: string
          parametros?: NonNullable<Json>
          resultado?: NonNullable<Json>
          solicitacao_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "log_analises_cotacao_solicitacao_id_fkey"
            columns: ["solicitacao_id"]
            isOneToOne: false
            referencedRelation: "log_solicitacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      log_clientes: {
        Row: {
          cep: string | null
          chave: string | null
          cidade: string | null
          created_at: string
          created_by: string | null
          endereco: string | null
          id: string
          lat: number | null
          lng: number | null
          nome: string
          uf: string | null
          updated_at: string
          zona: string | null
        }
        ComputedFields: never
        Insert: {
          cep?: string | null
          chave?: never
          cidade?: string | null
          created_at?: string
          created_by?: string | null
          endereco?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          nome: string
          uf?: string | null
          updated_at?: string
          zona?: string | null
        }
        Update: {
          cep?: string | null
          chave?: never
          cidade?: string | null
          created_at?: string
          created_by?: string | null
          endereco?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          nome?: string
          uf?: string | null
          updated_at?: string
          zona?: string | null
        }
        Relationships: []
      }
      log_corridas: {
        Row: {
          centro_custo: string | null
          created_at: string
          created_by: string | null
          data: string
          finalizada_em: string | null
          id: string
          km_total: number | null
          numero: number
          observacao: string | null
          origem: NonNullable<Json>
          paradas: NonNullable<Json>
          prestador_id: string
          rota: Json | null
          status: string
          tabela_id: string | null
          tarifa_km: number | null
          valor_estimado: number | null
          voltar_origem: boolean
        }
        ComputedFields: never
        Insert: {
          centro_custo?: string | null
          created_at?: string
          created_by?: string | null
          data?: string
          finalizada_em?: string | null
          id?: string
          km_total?: number | null
          numero?: number
          observacao?: string | null
          origem: NonNullable<Json>
          paradas?: NonNullable<Json>
          prestador_id: string
          rota?: Json | null
          status?: string
          tabela_id?: string | null
          tarifa_km?: number | null
          valor_estimado?: number | null
          voltar_origem?: boolean
        }
        Update: {
          centro_custo?: string | null
          created_at?: string
          created_by?: string | null
          data?: string
          finalizada_em?: string | null
          id?: string
          km_total?: number | null
          numero?: number
          observacao?: string | null
          origem?: NonNullable<Json>
          paradas?: NonNullable<Json>
          prestador_id?: string
          rota?: Json | null
          status?: string
          tabela_id?: string | null
          tarifa_km?: number | null
          valor_estimado?: number | null
          voltar_origem?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "log_corridas_prestador_id_fkey"
            columns: ["prestador_id"]
            isOneToOne: false
            referencedRelation: "log_prestadores"
            referencedColumns: ["id"]
          },
        ]
      }
      log_cotacoes: {
        Row: {
          created_at: string
          created_by: string | null
          detalhe: NonNullable<Json>
          embalagem: number
          escolhida: boolean
          frete: number
          id: string
          modal: string
          origem: string
          prazo_dias: number | null
          prestador_id: string
          seguro: number
          solicitacao_id: string
          total: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          detalhe?: NonNullable<Json>
          embalagem?: number
          escolhida?: boolean
          frete?: number
          id?: string
          modal: string
          origem?: string
          prazo_dias?: number | null
          prestador_id: string
          seguro?: number
          solicitacao_id: string
          total?: never
        }
        Update: {
          created_at?: string
          created_by?: string | null
          detalhe?: NonNullable<Json>
          embalagem?: number
          escolhida?: boolean
          frete?: number
          id?: string
          modal?: string
          origem?: string
          prazo_dias?: number | null
          prestador_id?: string
          seguro?: number
          solicitacao_id?: string
          total?: never
        }
        Relationships: [
          {
            foreignKeyName: "log_cotacoes_prestador_id_fkey"
            columns: ["prestador_id"]
            isOneToOne: false
            referencedRelation: "log_prestadores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "log_cotacoes_solicitacao_id_fkey"
            columns: ["solicitacao_id"]
            isOneToOne: false
            referencedRelation: "log_solicitacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      log_custos_fixos: {
        Row: {
          created_at: string
          descricao: string
          id: number
          mes: string
          prestador: string
          rateio: NonNullable<Json>
          valor: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          descricao: string
          id?: number
          mes: string
          prestador: string
          rateio?: NonNullable<Json>
          valor: number
        }
        Update: {
          created_at?: string
          descricao?: string
          id?: number
          mes?: string
          prestador?: string
          rateio?: NonNullable<Json>
          valor?: number
        }
        Relationships: []
      }
      log_embalagens: {
        Row: {
          ativo: boolean
          capacidade_kg: number | null
          custo: number
          id: string
          nome: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          capacidade_kg?: number | null
          custo: number
          id?: string
          nome: string
          tipo: string
        }
        Update: {
          ativo?: boolean
          capacidade_kg?: number | null
          custo?: number
          id?: string
          nome?: string
          tipo?: string
        }
        Relationships: []
      }
      log_envios: {
        Row: {
          cc: string | null
          cep: string | null
          chave: string
          cidade: string | null
          cliente: string | null
          cobrado: number
          created_at: string
          data: string
          fonte: string | null
          fora_sp: boolean | null
          frete: number
          gelox: number
          id: number
          isopor: number
          kg: number | null
          km: number | null
          lat: number | null
          lng: number | null
          modal: string | null
          natureza: string
          observacao: string | null
          operacao: string | null
          ordem_id: string | null
          origem_destino: string | null
          pedido: string | null
          seguro: number
          total: number | null
          uf: string | null
          valor_pedido: number | null
          zona: string | null
        }
        ComputedFields: never
        Insert: {
          cc?: string | null
          cep?: string | null
          chave: string
          cidade?: string | null
          cliente?: string | null
          cobrado?: number
          created_at?: string
          data: string
          fonte?: string | null
          fora_sp?: boolean | null
          frete?: number
          gelox?: number
          id?: number
          isopor?: number
          kg?: number | null
          km?: number | null
          lat?: number | null
          lng?: number | null
          modal?: string | null
          natureza: string
          observacao?: string | null
          operacao?: string | null
          ordem_id?: string | null
          origem_destino?: string | null
          pedido?: string | null
          seguro?: number
          total?: never
          uf?: string | null
          valor_pedido?: number | null
          zona?: string | null
        }
        Update: {
          cc?: string | null
          cep?: string | null
          chave?: string
          cidade?: string | null
          cliente?: string | null
          cobrado?: number
          created_at?: string
          data?: string
          fonte?: string | null
          fora_sp?: boolean | null
          frete?: number
          gelox?: number
          id?: number
          isopor?: number
          kg?: number | null
          km?: number | null
          lat?: number | null
          lng?: number | null
          modal?: string | null
          natureza?: string
          observacao?: string | null
          operacao?: string | null
          ordem_id?: string | null
          origem_destino?: string | null
          pedido?: string | null
          seguro?: number
          total?: never
          uf?: string | null
          valor_pedido?: number | null
          zona?: string | null
        }
        Relationships: []
      }
      log_envios_backup_lalamove: {
        Row: {
          cc: string | null
          cep: string | null
          chave: string | null
          cidade: string | null
          cliente: string | null
          cobrado: number | null
          created_at: string | null
          data: string | null
          fonte: string | null
          fora_sp: boolean | null
          frete: number | null
          gelox: number | null
          id: number | null
          isopor: number | null
          kg: number | null
          km: number | null
          lat: number | null
          lng: number | null
          modal: string | null
          natureza: string | null
          observacao: string | null
          operacao: string | null
          ordem_id: string | null
          origem_destino: string | null
          pedido: string | null
          seguro: number | null
          total: number | null
          uf: string | null
          valor_pedido: number | null
          zona: string | null
        }
        ComputedFields: never
        Insert: {
          cc?: string | null
          cep?: string | null
          chave?: string | null
          cidade?: string | null
          cliente?: string | null
          cobrado?: number | null
          created_at?: string | null
          data?: string | null
          fonte?: string | null
          fora_sp?: boolean | null
          frete?: number | null
          gelox?: number | null
          id?: number | null
          isopor?: number | null
          kg?: number | null
          km?: number | null
          lat?: number | null
          lng?: number | null
          modal?: string | null
          natureza?: string | null
          observacao?: string | null
          operacao?: string | null
          ordem_id?: string | null
          origem_destino?: string | null
          pedido?: string | null
          seguro?: number | null
          total?: number | null
          uf?: string | null
          valor_pedido?: number | null
          zona?: string | null
        }
        Update: {
          cc?: string | null
          cep?: string | null
          chave?: string | null
          cidade?: string | null
          cliente?: string | null
          cobrado?: number | null
          created_at?: string | null
          data?: string | null
          fonte?: string | null
          fora_sp?: boolean | null
          frete?: number | null
          gelox?: number | null
          id?: number | null
          isopor?: number | null
          kg?: number | null
          km?: number | null
          lat?: number | null
          lng?: number | null
          modal?: string | null
          natureza?: string | null
          observacao?: string | null
          operacao?: string | null
          ordem_id?: string | null
          origem_destino?: string | null
          pedido?: string | null
          seguro?: number | null
          total?: number | null
          uf?: string | null
          valor_pedido?: number | null
          zona?: string | null
        }
        Relationships: []
      }
      log_estimativas_ia: {
        Row: {
          created_at: string
          created_by: string
          id: string
          modelo: string | null
          opcoes: NonNullable<Json>
          premissas: NonNullable<Json>
          resumo: string | null
          solicitacao_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          id?: string
          modelo?: string | null
          opcoes?: NonNullable<Json>
          premissas?: NonNullable<Json>
          resumo?: string | null
          solicitacao_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          modelo?: string | null
          opcoes?: NonNullable<Json>
          premissas?: NonNullable<Json>
          resumo?: string | null
          solicitacao_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "log_estimativas_ia_solicitacao_id_fkey"
            columns: ["solicitacao_id"]
            isOneToOne: false
            referencedRelation: "log_solicitacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      log_eventos: {
        Row: {
          anexo_path: string | null
          autor: string | null
          created_at: string
          descricao: string | null
          id: number
          ordem_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          anexo_path?: string | null
          autor?: string | null
          created_at?: string
          descricao?: string | null
          id?: number
          ordem_id: string
          status: string
        }
        Update: {
          anexo_path?: string | null
          autor?: string | null
          created_at?: string
          descricao?: string | null
          id?: number
          ordem_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "log_eventos_ordem_id_fkey"
            columns: ["ordem_id"]
            isOneToOne: false
            referencedRelation: "log_ordens"
            referencedColumns: ["id"]
          },
        ]
      }
      log_itinerarios: {
        Row: {
          ativ_etapa: string | null
          ativ_evento_id: string | null
          cancelado_em: string | null
          cancelado_por: string | null
          created_at: string
          created_by: string | null
          data: string
          descricao: string | null
          duracao_min: number | null
          finalizado_em: string | null
          geometria: Json | null
          id: string
          iniciado_em: string | null
          km_total: number | null
          motivo_cancelamento: string | null
          observacao: string | null
          ordem_id: string | null
          origem: NonNullable<Json>
          paradas: NonNullable<Json>
          prestador_id: string
          retorno_origem: boolean
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativ_etapa?: string | null
          ativ_evento_id?: string | null
          cancelado_em?: string | null
          cancelado_por?: string | null
          created_at?: string
          created_by?: string | null
          data?: string
          descricao?: string | null
          duracao_min?: number | null
          finalizado_em?: string | null
          geometria?: Json | null
          id?: string
          iniciado_em?: string | null
          km_total?: number | null
          motivo_cancelamento?: string | null
          observacao?: string | null
          ordem_id?: string | null
          origem: NonNullable<Json>
          paradas?: NonNullable<Json>
          prestador_id: string
          retorno_origem?: boolean
          status?: string
          updated_at?: string
        }
        Update: {
          ativ_etapa?: string | null
          ativ_evento_id?: string | null
          cancelado_em?: string | null
          cancelado_por?: string | null
          created_at?: string
          created_by?: string | null
          data?: string
          descricao?: string | null
          duracao_min?: number | null
          finalizado_em?: string | null
          geometria?: Json | null
          id?: string
          iniciado_em?: string | null
          km_total?: number | null
          motivo_cancelamento?: string | null
          observacao?: string | null
          ordem_id?: string | null
          origem?: NonNullable<Json>
          paradas?: NonNullable<Json>
          prestador_id?: string
          retorno_origem?: boolean
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "log_itinerarios_ativ_evento_id_fkey"
            columns: ["ativ_evento_id"]
            isOneToOne: false
            referencedRelation: "ativ_eventos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "log_itinerarios_ordem_id_fkey"
            columns: ["ordem_id"]
            isOneToOne: false
            referencedRelation: "log_ordens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "log_itinerarios_prestador_id_fkey"
            columns: ["prestador_id"]
            isOneToOne: false
            referencedRelation: "log_prestadores"
            referencedColumns: ["id"]
          },
        ]
      }
      log_lancamentos: {
        Row: {
          aprovado_em: string | null
          aprovado_por: string | null
          centro_custo: string | null
          created_at: string
          created_by: string | null
          data: string
          descricao: string | null
          id: string
          itinerario_id: string | null
          motivo: string | null
          nota_numero: string | null
          nota_path: string | null
          ordem_id: string | null
          prestador_id: string
          quantidade: number | null
          status: string
          tipo: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          aprovado_em?: string | null
          aprovado_por?: string | null
          centro_custo?: string | null
          created_at?: string
          created_by?: string | null
          data?: string
          descricao?: string | null
          id?: string
          itinerario_id?: string | null
          motivo?: string | null
          nota_numero?: string | null
          nota_path?: string | null
          ordem_id?: string | null
          prestador_id: string
          quantidade?: number | null
          status?: string
          tipo: string
          valor: number
        }
        Update: {
          aprovado_em?: string | null
          aprovado_por?: string | null
          centro_custo?: string | null
          created_at?: string
          created_by?: string | null
          data?: string
          descricao?: string | null
          id?: string
          itinerario_id?: string | null
          motivo?: string | null
          nota_numero?: string | null
          nota_path?: string | null
          ordem_id?: string | null
          prestador_id?: string
          quantidade?: number | null
          status?: string
          tipo?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "log_lancamentos_itinerario_id_fkey"
            columns: ["itinerario_id"]
            isOneToOne: false
            referencedRelation: "log_itinerarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "log_lancamentos_ordem_id_fkey"
            columns: ["ordem_id"]
            isOneToOne: false
            referencedRelation: "log_ordens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "log_lancamentos_prestador_id_fkey"
            columns: ["prestador_id"]
            isOneToOne: false
            referencedRelation: "log_prestadores"
            referencedColumns: ["id"]
          },
        ]
      }
      log_lote_itens: {
        Row: {
          bairro: string | null
          cep: string
          cep_bairro: string | null
          cep_cidade: string | null
          cep_logradouro: string | null
          cidade: string | null
          cliente: string | null
          complemento: string | null
          cotacoes: NonNullable<Json>
          cotado_em: string | null
          documento: string | null
          email: string | null
          endereco: string
          entrega_documento: string | null
          entrega_em: string | null
          entrega_foto: string | null
          entrega_lat: number | null
          entrega_lng: number | null
          entrega_obs: string | null
          entrega_recebedor: string | null
          entrega_status: string | null
          erro: string | null
          escolha_fonte: string | null
          escolha_manual: boolean
          escolha_prazo: number | null
          escolha_preco: number | null
          escolha_servico: string | null
          fora_rota_motivo: string | null
          geo_confirmado_em: string | null
          geo_confirmado_por: string | null
          geo_erro: string | null
          geo_fonte: string | null
          geo_obs: string | null
          geo_status: string | null
          id: string
          item_id: string | null
          lat: number | null
          linha: number
          lng: number | null
          lote_id: string
          me_erro: string | null
          me_pedidos: NonNullable<Json>
          me_rastreio: string | null
          me_status: string | null
          modo: string
          nf_chave: string | null
          numero: string | null
          pedido: string | null
          peso_kg: number | null
          qtd: number
          rota_eta: string | null
          rota_id: string | null
          rota_seq: number | null
          status: string
          telefone: string | null
          uf: string | null
          valor: number | null
          volumes: number | null
        }
        ComputedFields: never
        Insert: {
          bairro?: string | null
          cep: string
          cep_bairro?: string | null
          cep_cidade?: string | null
          cep_logradouro?: string | null
          cidade?: string | null
          cliente?: string | null
          complemento?: string | null
          cotacoes?: NonNullable<Json>
          cotado_em?: string | null
          documento?: string | null
          email?: string | null
          endereco: string
          entrega_documento?: string | null
          entrega_em?: string | null
          entrega_foto?: string | null
          entrega_lat?: number | null
          entrega_lng?: number | null
          entrega_obs?: string | null
          entrega_recebedor?: string | null
          entrega_status?: string | null
          erro?: string | null
          escolha_fonte?: string | null
          escolha_manual?: boolean
          escolha_prazo?: number | null
          escolha_preco?: number | null
          escolha_servico?: string | null
          fora_rota_motivo?: string | null
          geo_confirmado_em?: string | null
          geo_confirmado_por?: string | null
          geo_erro?: string | null
          geo_fonte?: string | null
          geo_obs?: string | null
          geo_status?: string | null
          id?: string
          item_id?: string | null
          lat?: number | null
          linha: number
          lng?: number | null
          lote_id: string
          me_erro?: string | null
          me_pedidos?: NonNullable<Json>
          me_rastreio?: string | null
          me_status?: string | null
          modo?: string
          nf_chave?: string | null
          numero?: string | null
          pedido?: string | null
          peso_kg?: number | null
          qtd?: number
          rota_eta?: string | null
          rota_id?: string | null
          rota_seq?: number | null
          status?: string
          telefone?: string | null
          uf?: string | null
          valor?: number | null
          volumes?: number | null
        }
        Update: {
          bairro?: string | null
          cep?: string
          cep_bairro?: string | null
          cep_cidade?: string | null
          cep_logradouro?: string | null
          cidade?: string | null
          cliente?: string | null
          complemento?: string | null
          cotacoes?: NonNullable<Json>
          cotado_em?: string | null
          documento?: string | null
          email?: string | null
          endereco?: string
          entrega_documento?: string | null
          entrega_em?: string | null
          entrega_foto?: string | null
          entrega_lat?: number | null
          entrega_lng?: number | null
          entrega_obs?: string | null
          entrega_recebedor?: string | null
          entrega_status?: string | null
          erro?: string | null
          escolha_fonte?: string | null
          escolha_manual?: boolean
          escolha_prazo?: number | null
          escolha_preco?: number | null
          escolha_servico?: string | null
          fora_rota_motivo?: string | null
          geo_confirmado_em?: string | null
          geo_confirmado_por?: string | null
          geo_erro?: string | null
          geo_fonte?: string | null
          geo_obs?: string | null
          geo_status?: string | null
          id?: string
          item_id?: string | null
          lat?: number | null
          linha?: number
          lng?: number | null
          lote_id?: string
          me_erro?: string | null
          me_pedidos?: NonNullable<Json>
          me_rastreio?: string | null
          me_status?: string | null
          modo?: string
          nf_chave?: string | null
          numero?: string | null
          pedido?: string | null
          peso_kg?: number | null
          qtd?: number
          rota_eta?: string | null
          rota_id?: string | null
          rota_seq?: number | null
          status?: string
          telefone?: string | null
          uf?: string | null
          valor?: number | null
          volumes?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "log_lote_itens_lote_id_fkey"
            columns: ["lote_id"]
            isOneToOne: false
            referencedRelation: "log_lotes_cotacao"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "log_lote_itens_rota_id_fkey"
            columns: ["rota_id"]
            isOneToOne: false
            referencedRelation: "log_lote_rotas"
            referencedColumns: ["id"]
          },
        ]
      }
      log_lote_rotas: {
        Row: {
          acima_jornada: boolean
          concluida_em: string | null
          criado_em: string
          dia: string | null
          duracao_min: number | null
          geometria: Json | null
          id: string
          iniciada_em: string | null
          km_total: number | null
          km_volta: number | null
          lote_id: string
          motorista_id: string | null
          ordem: number
          paradas: number
          pedagios: NonNullable<Json>
          pedagios_em: string | null
          pos_em: string | null
          pos_lat: number | null
          pos_lng: number | null
          pos_precisao: number | null
          regiao: string | null
          retorno: string | null
          saida: string | null
          setor: string | null
          token_motorista: string | null
          veiculo: number
        }
        ComputedFields: never
        Insert: {
          acima_jornada?: boolean
          concluida_em?: string | null
          criado_em?: string
          dia?: string | null
          duracao_min?: number | null
          geometria?: Json | null
          id?: string
          iniciada_em?: string | null
          km_total?: number | null
          km_volta?: number | null
          lote_id: string
          motorista_id?: string | null
          ordem: number
          paradas?: number
          pedagios?: NonNullable<Json>
          pedagios_em?: string | null
          pos_em?: string | null
          pos_lat?: number | null
          pos_lng?: number | null
          pos_precisao?: number | null
          regiao?: string | null
          retorno?: string | null
          saida?: string | null
          setor?: string | null
          token_motorista?: string | null
          veiculo?: number
        }
        Update: {
          acima_jornada?: boolean
          concluida_em?: string | null
          criado_em?: string
          dia?: string | null
          duracao_min?: number | null
          geometria?: Json | null
          id?: string
          iniciada_em?: string | null
          km_total?: number | null
          km_volta?: number | null
          lote_id?: string
          motorista_id?: string | null
          ordem?: number
          paradas?: number
          pedagios?: NonNullable<Json>
          pedagios_em?: string | null
          pos_em?: string | null
          pos_lat?: number | null
          pos_lng?: number | null
          pos_precisao?: number | null
          regiao?: string | null
          retorno?: string | null
          saida?: string | null
          setor?: string | null
          token_motorista?: string | null
          veiculo?: number
        }
        Relationships: [
          {
            foreignKeyName: "log_lote_rotas_lote_id_fkey"
            columns: ["lote_id"]
            isOneToOne: false
            referencedRelation: "log_lotes_cotacao"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "log_lote_rotas_motorista_id_fkey"
            columns: ["motorista_id"]
            isOneToOne: false
            referencedRelation: "log_motoristas"
            referencedColumns: ["id"]
          },
        ]
      }
      log_lotes_cotacao: {
        Row: {
          arquivo: string | null
          criado_em: string
          criado_por: string | null
          criado_por_nome: string | null
          id: string
          nome: string
          numero: number
          parametros: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          arquivo?: string | null
          criado_em?: string
          criado_por?: string | null
          criado_por_nome?: string | null
          id?: string
          nome: string
          numero?: never
          parametros?: NonNullable<Json>
        }
        Update: {
          arquivo?: string | null
          criado_em?: string
          criado_por?: string | null
          criado_por_nome?: string | null
          id?: string
          nome?: string
          numero?: never
          parametros?: NonNullable<Json>
        }
        Relationships: []
      }
      log_motoristas: {
        Row: {
          ativo: boolean
          capacidade_kg: number
          capacidade_litros: number
          combustivel: string
          consumo_km_l: number
          criado_em: string
          criado_por: string | null
          custo_km_desgaste: number
          diaria_minima: number
          documento: string | null
          extras_rota: number
          id: string
          motor: string
          nome: string
          observacao: string | null
          pix: string | null
          placa: string | null
          telefone: string | null
          tipo_veiculo: string
          valor_hora: number
          veiculo_modelo: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          capacidade_kg?: number
          capacidade_litros?: number
          combustivel?: string
          consumo_km_l?: number
          criado_em?: string
          criado_por?: string | null
          custo_km_desgaste?: number
          diaria_minima?: number
          documento?: string | null
          extras_rota?: number
          id?: string
          motor?: string
          nome: string
          observacao?: string | null
          pix?: string | null
          placa?: string | null
          telefone?: string | null
          tipo_veiculo?: string
          valor_hora?: number
          veiculo_modelo?: string | null
        }
        Update: {
          ativo?: boolean
          capacidade_kg?: number
          capacidade_litros?: number
          combustivel?: string
          consumo_km_l?: number
          criado_em?: string
          criado_por?: string | null
          custo_km_desgaste?: number
          diaria_minima?: number
          documento?: string | null
          extras_rota?: number
          id?: string
          motor?: string
          nome?: string
          observacao?: string | null
          pix?: string | null
          placa?: string | null
          telefone?: string | null
          tipo_veiculo?: string
          valor_hora?: number
          veiculo_modelo?: string | null
        }
        Relationships: []
      }
      log_ordens: {
        Row: {
          aprovado_por: string | null
          coletado_em: string | null
          comprovante_path: string | null
          cotacao_id: string | null
          created_at: string
          entregue_em: string | null
          id: string
          justificativa_excecao: string | null
          modal: string | null
          numero: number
          prestador_id: string
          previsao: string | null
          recebedor: string | null
          solicitacao_id: string
          status: string
          valor_aprovado: number
        }
        ComputedFields: never
        Insert: {
          aprovado_por?: string | null
          coletado_em?: string | null
          comprovante_path?: string | null
          cotacao_id?: string | null
          created_at?: string
          entregue_em?: string | null
          id?: string
          justificativa_excecao?: string | null
          modal?: string | null
          numero?: number
          prestador_id: string
          previsao?: string | null
          recebedor?: string | null
          solicitacao_id: string
          status?: string
          valor_aprovado?: number
        }
        Update: {
          aprovado_por?: string | null
          coletado_em?: string | null
          comprovante_path?: string | null
          cotacao_id?: string | null
          created_at?: string
          entregue_em?: string | null
          id?: string
          justificativa_excecao?: string | null
          modal?: string | null
          numero?: number
          prestador_id?: string
          previsao?: string | null
          recebedor?: string | null
          solicitacao_id?: string
          status?: string
          valor_aprovado?: number
        }
        Relationships: [
          {
            foreignKeyName: "log_ordens_cotacao_id_fkey"
            columns: ["cotacao_id"]
            isOneToOne: false
            referencedRelation: "log_cotacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "log_ordens_prestador_id_fkey"
            columns: ["prestador_id"]
            isOneToOne: false
            referencedRelation: "log_prestadores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "log_ordens_solicitacao_id_fkey"
            columns: ["solicitacao_id"]
            isOneToOne: false
            referencedRelation: "log_solicitacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      log_pedagios: {
        Row: {
          ativo: boolean
          atualizado_em: string
          fonte: string | null
          id: string
          lat: number
          lng: number
          nome: string
          operador: string | null
          osm_id: string | null
          sentido: string | null
          valor_carro: number | null
          valor_moto: number | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          fonte?: string | null
          id?: string
          lat: number
          lng: number
          nome: string
          operador?: string | null
          osm_id?: string | null
          sentido?: string | null
          valor_carro?: number | null
          valor_moto?: number | null
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          fonte?: string | null
          id?: string
          lat?: number
          lng?: number
          nome?: string
          operador?: string | null
          osm_id?: string | null
          sentido?: string | null
          valor_carro?: number | null
          valor_moto?: number | null
        }
        Relationships: []
      }
      log_prestadores: {
        Row: {
          atende_magio: boolean
          ativo: boolean
          contato: string | null
          created_at: string
          documento: string | null
          email: string | null
          id: string
          modais: string[]
          nome: string
          perfil_carga: string
          perfil_obs: string | null
          peso_max_kg: number | null
          peso_min_kg: number | null
          site_cotacao: string | null
          telefone: string | null
          tipo: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          atende_magio?: boolean
          ativo?: boolean
          contato?: string | null
          created_at?: string
          documento?: string | null
          email?: string | null
          id?: string
          modais?: string[]
          nome: string
          perfil_carga?: string
          perfil_obs?: string | null
          peso_max_kg?: number | null
          peso_min_kg?: number | null
          site_cotacao?: string | null
          telefone?: string | null
          tipo?: string
          user_id?: string | null
        }
        Update: {
          atende_magio?: boolean
          ativo?: boolean
          contato?: string | null
          created_at?: string
          documento?: string | null
          email?: string | null
          id?: string
          modais?: string[]
          nome?: string
          perfil_carga?: string
          perfil_obs?: string | null
          peso_max_kg?: number | null
          peso_min_kg?: number | null
          site_cotacao?: string | null
          telefone?: string | null
          tipo?: string
          user_id?: string | null
        }
        Relationships: []
      }
      log_rota_posicoes: {
        Row: {
          em: string
          id: number
          lat: number
          lng: number
          precisao: number | null
          rota_id: string
        }
        ComputedFields: never
        Insert: {
          em?: string
          id?: number
          lat: number
          lng: number
          precisao?: number | null
          rota_id: string
        }
        Update: {
          em?: string
          id?: number
          lat?: number
          lng?: number
          precisao?: number | null
          rota_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "log_rota_posicoes_rota_id_fkey"
            columns: ["rota_id"]
            isOneToOne: false
            referencedRelation: "log_lote_rotas"
            referencedColumns: ["id"]
          },
        ]
      }
      log_solicitacoes: {
        Row: {
          centro_custo: string
          cliente: string | null
          created_at: string
          data_limite: string | null
          destino_cep: string | null
          destino_cidade: string | null
          destino_endereco: string | null
          destino_uf: string | null
          id: string
          km_estimado: number | null
          lat: number | null
          lng: number | null
          natureza: string
          numero: number
          observacao: string | null
          origem: string
          pedido: string | null
          peso_kg: number | null
          solicitante: string | null
          status: string
          termico: boolean
          tipo: string
          valor_pedido: number | null
          volumes: number | null
          zona: string | null
        }
        ComputedFields: never
        Insert: {
          centro_custo: string
          cliente?: string | null
          created_at?: string
          data_limite?: string | null
          destino_cep?: string | null
          destino_cidade?: string | null
          destino_endereco?: string | null
          destino_uf?: string | null
          id?: string
          km_estimado?: number | null
          lat?: number | null
          lng?: number | null
          natureza: string
          numero?: number
          observacao?: string | null
          origem?: string
          pedido?: string | null
          peso_kg?: number | null
          solicitante?: string | null
          status?: string
          termico?: boolean
          tipo: string
          valor_pedido?: number | null
          volumes?: number | null
          zona?: string | null
        }
        Update: {
          centro_custo?: string
          cliente?: string | null
          created_at?: string
          data_limite?: string | null
          destino_cep?: string | null
          destino_cidade?: string | null
          destino_endereco?: string | null
          destino_uf?: string | null
          id?: string
          km_estimado?: number | null
          lat?: number | null
          lng?: number | null
          natureza?: string
          numero?: number
          observacao?: string | null
          origem?: string
          pedido?: string | null
          peso_kg?: number | null
          solicitante?: string | null
          status?: string
          termico?: boolean
          tipo?: string
          valor_pedido?: number | null
          volumes?: number | null
          zona?: string | null
        }
        Relationships: []
      }
      log_tabelas_frete: {
        Row: {
          ativo: boolean
          created_at: string
          id: string
          minimo: number
          modal: string
          observacao: string | null
          prazo_dias: number | null
          prestador_id: string
          termico: boolean
          valor_fixo: number
          valor_kg: number
          valor_km: number
          zona: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          id?: string
          minimo?: number
          modal: string
          observacao?: string | null
          prazo_dias?: number | null
          prestador_id: string
          termico?: boolean
          valor_fixo?: number
          valor_kg?: number
          valor_km?: number
          zona: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          id?: string
          minimo?: number
          modal?: string
          observacao?: string | null
          prazo_dias?: number | null
          prestador_id?: string
          termico?: boolean
          valor_fixo?: number
          valor_kg?: number
          valor_km?: number
          zona?: string
        }
        Relationships: [
          {
            foreignKeyName: "log_tabelas_frete_prestador_id_fkey"
            columns: ["prestador_id"]
            isOneToOne: false
            referencedRelation: "log_prestadores"
            referencedColumns: ["id"]
          },
        ]
      }
      log_trechos_pj: {
        Row: {
          cc: string | null
          chave: string
          created_at: string
          data: string
          destino: string | null
          fonte: string | null
          id: number
          km: number | null
          operacao: string | null
          prestador: string
          saida: string | null
          valor: number
        }
        ComputedFields: never
        Insert: {
          cc?: string | null
          chave: string
          created_at?: string
          data: string
          destino?: string | null
          fonte?: string | null
          id?: number
          km?: number | null
          operacao?: string | null
          prestador: string
          saida?: string | null
          valor?: number
        }
        Update: {
          cc?: string | null
          chave?: string
          created_at?: string
          data?: string
          destino?: string | null
          fonte?: string | null
          id?: number
          km?: number | null
          operacao?: string | null
          prestador?: string
          saida?: string | null
          valor?: number
        }
        Relationships: []
      }
      mapa_almoxarifados: {
        Row: {
          ativo: boolean
          codigo: string
          created_at: string
          id: string
          nome: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          codigo: string
          created_at?: string
          id?: string
          nome: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          codigo?: string
          created_at?: string
          id?: string
          nome?: string
          updated_at?: string
        }
        Relationships: []
      }
      materiais_bloqueados_ficha_tecnica: {
        Row: {
          bloqueado_em: string
          id_item: string
          motivo: string
        }
        ComputedFields: never
        Insert: {
          bloqueado_em?: string
          id_item: string
          motivo: string
        }
        Update: {
          bloqueado_em?: string
          id_item?: string
          motivo?: string
        }
        Relationships: []
      }
      missoes: {
        Row: {
          concluida_em: string | null
          created_at: string
          criado_por: string | null
          data_execucao: string | null
          descricao: string | null
          encerrada_sem_contagem_em: string | null
          encerrada_sem_contagem_por: string | null
          familia: string | null
          familias_alvo: string[] | null
          grupo: string | null
          grupos_alvo: string[] | null
          id: string
          id_local: string | null
          motivo_encerramento: string | null
          origem: string | null
          plano_origem_id: string | null
          responsavel_id: string | null
          status: string
          tipo: string
          titulo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          concluida_em?: string | null
          created_at?: string
          criado_por?: string | null
          data_execucao?: string | null
          descricao?: string | null
          encerrada_sem_contagem_em?: string | null
          encerrada_sem_contagem_por?: string | null
          familia?: string | null
          familias_alvo?: string[] | null
          grupo?: string | null
          grupos_alvo?: string[] | null
          id?: string
          id_local?: string | null
          motivo_encerramento?: string | null
          origem?: string | null
          plano_origem_id?: string | null
          responsavel_id?: string | null
          status?: string
          tipo?: string
          titulo: string
          updated_at?: string
        }
        Update: {
          concluida_em?: string | null
          created_at?: string
          criado_por?: string | null
          data_execucao?: string | null
          descricao?: string | null
          encerrada_sem_contagem_em?: string | null
          encerrada_sem_contagem_por?: string | null
          familia?: string | null
          familias_alvo?: string[] | null
          grupo?: string | null
          grupos_alvo?: string[] | null
          id?: string
          id_local?: string | null
          motivo_encerramento?: string | null
          origem?: string | null
          plano_origem_id?: string | null
          responsavel_id?: string | null
          status?: string
          tipo?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "missoes_plano_origem_id_fkey"
            columns: ["plano_origem_id"]
            isOneToOne: false
            referencedRelation: "planos_contagem_ciclica"
            referencedColumns: ["id"]
          },
        ]
      }
      missoes_itens: {
        Row: {
          codigo_produto: string
          created_at: string
          descricao: string | null
          id: string
          lote: string | null
          missao_id: string
          observacao: string | null
          quantidade_contada: number | null
          quantidade_prevista: number | null
          recontagem_origem_id: string | null
          status_item: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          codigo_produto: string
          created_at?: string
          descricao?: string | null
          id?: string
          lote?: string | null
          missao_id: string
          observacao?: string | null
          quantidade_contada?: number | null
          quantidade_prevista?: number | null
          recontagem_origem_id?: string | null
          status_item?: string
          updated_at?: string
        }
        Update: {
          codigo_produto?: string
          created_at?: string
          descricao?: string | null
          id?: string
          lote?: string | null
          missao_id?: string
          observacao?: string | null
          quantidade_contada?: number | null
          quantidade_prevista?: number | null
          recontagem_origem_id?: string | null
          status_item?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "missoes_itens_missao_id_fkey"
            columns: ["missao_id"]
            isOneToOne: false
            referencedRelation: "missoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "missoes_itens_recontagem_origem_id_fkey"
            columns: ["recontagem_origem_id"]
            isOneToOne: false
            referencedRelation: "recontagem"
            referencedColumns: ["id"]
          },
        ]
      }
      modelos_checklist: {
        Row: {
          ativo: boolean
          created_at: string
          id: string
          nome: string
          tipo_tarefa_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          id?: string
          nome: string
          tipo_tarefa_id?: string | null
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          id?: string
          nome?: string
          tipo_tarefa_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "modelos_checklist_tipo_tarefa_id_fkey"
            columns: ["tipo_tarefa_id"]
            isOneToOne: false
            referencedRelation: "tipos_tarefa"
            referencedColumns: ["id"]
          },
        ]
      }
      modelos_checklist_itens: {
        Row: {
          created_at: string
          descricao_item: string
          id: string
          modelo_id: string
          ordem: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          descricao_item: string
          id?: string
          modelo_id: string
          ordem?: number
        }
        Update: {
          created_at?: string
          descricao_item?: string
          id?: string
          modelo_id?: string
          ordem?: number
        }
        Relationships: [
          {
            foreignKeyName: "modelos_checklist_itens_modelo_id_fkey"
            columns: ["modelo_id"]
            isOneToOne: false
            referencedRelation: "modelos_checklist"
            referencedColumns: ["id"]
          },
        ]
      }
      modulos_sistema: {
        Row: {
          chave: string
          created_at: string
          id: string
          modulo_pai_id: string | null
          nome: string
          ordem: number
          rota: string | null
        }
        ComputedFields: never
        Insert: {
          chave: string
          created_at?: string
          id?: string
          modulo_pai_id?: string | null
          nome: string
          ordem?: number
          rota?: string | null
        }
        Update: {
          chave?: string
          created_at?: string
          id?: string
          modulo_pai_id?: string | null
          nome?: string
          ordem?: number
          rota?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "modulos_sistema_modulo_pai_id_fkey"
            columns: ["modulo_pai_id"]
            isOneToOne: false
            referencedRelation: "modulos_sistema"
            referencedColumns: ["id"]
          },
        ]
      }
      motivo_baixa: {
        Row: {
          ativo: boolean
          created_at: string
          descricao: string
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          descricao: string
          id?: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          descricao?: string
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      motivo_classificacao_prejuizo: {
        Row: {
          ativo: boolean
          classificacao: string
          created_at: string
          id: string
          motivo_baixa_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          classificacao: string
          created_at?: string
          id?: string
          motivo_baixa_id: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          classificacao?: string
          created_at?: string
          id?: string
          motivo_baixa_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "motivo_classificacao_prejuizo_motivo_baixa_id_fkey"
            columns: ["motivo_baixa_id"]
            isOneToOne: true
            referencedRelation: "motivo_baixa"
            referencedColumns: ["id"]
          },
        ]
      }
      movimentacoes_diarias: {
        Row: {
          created_at: string
          data: string
          desc_almox: string
          desc_movimento: string
          descricao: string
          doc: string
          id: string
          id_lote: string
          id_produto: string
          importado_por: string | null
          qtd: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data: string
          desc_almox?: string
          desc_movimento?: string
          descricao?: string
          doc?: string
          id?: string
          id_lote?: string
          id_produto: string
          importado_por?: string | null
          qtd?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          data?: string
          desc_almox?: string
          desc_movimento?: string
          descricao?: string
          doc?: string
          id?: string
          id_lote?: string
          id_produto?: string
          importado_por?: string | null
          qtd?: number
          updated_at?: string
        }
        Relationships: []
      }
      movimentacoes_erp: {
        Row: {
          almox: string | null
          arquivo: string | null
          data: string
          desc_almox: string
          desc_movimento: string | null
          descricao: string | null
          doc: string | null
          id: number
          id_lote: string | null
          id_produto: string
          importado_em: string
          importado_por: string | null
          qtd: number
        }
        ComputedFields: never
        Insert: {
          almox?: string | null
          arquivo?: string | null
          data: string
          desc_almox: string
          desc_movimento?: string | null
          descricao?: string | null
          doc?: string | null
          id?: number
          id_lote?: string | null
          id_produto: string
          importado_em?: string
          importado_por?: string | null
          qtd?: number
        }
        Update: {
          almox?: string | null
          arquivo?: string | null
          data?: string
          desc_almox?: string
          desc_movimento?: string | null
          descricao?: string | null
          doc?: string | null
          id?: number
          id_lote?: string | null
          id_produto?: string
          importado_em?: string
          importado_por?: string | null
          qtd?: number
        }
        Relationships: []
      }
      necessidade_materiais_op: {
        Row: {
          created_at: string
          eh_semiacabado: boolean
          id: string
          id_item: string
          item: string | null
          op_filha_id: string | null
          op_id: string
          qtd_consumo_real: number | null
          qtd_necessaria: number
          saldo_disponivel_no_calculo: number | null
          status_disponibilidade: string | null
          um: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          eh_semiacabado?: boolean
          id?: string
          id_item: string
          item?: string | null
          op_filha_id?: string | null
          op_id: string
          qtd_consumo_real?: number | null
          qtd_necessaria: number
          saldo_disponivel_no_calculo?: number | null
          status_disponibilidade?: string | null
          um?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          eh_semiacabado?: boolean
          id?: string
          id_item?: string
          item?: string | null
          op_filha_id?: string | null
          op_id?: string
          qtd_consumo_real?: number | null
          qtd_necessaria?: number
          saldo_disponivel_no_calculo?: number | null
          status_disponibilidade?: string | null
          um?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "necessidade_materiais_op_op_filha_id_fkey"
            columns: ["op_filha_id"]
            isOneToOne: false
            referencedRelation: "ordens_producao"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "necessidade_materiais_op_op_id_fkey"
            columns: ["op_id"]
            isOneToOne: false
            referencedRelation: "ordens_producao"
            referencedColumns: ["id"]
          },
        ]
      }
      notas_pendentes_envios: {
        Row: {
          ativas: number
          id: number
          linhas: number
          novas: number
          recebido_em: string
          resolvidas: number
          tipo: string
        }
        ComputedFields: never
        Insert: {
          ativas: number
          id?: number
          linhas: number
          novas: number
          recebido_em?: string
          resolvidas: number
          tipo: string
        }
        Update: {
          ativas?: number
          id?: number
          linhas?: number
          novas?: number
          recebido_em?: string
          resolvidas?: number
          tipo?: string
        }
        Relationships: []
      }
      notas_pendentes_recebimento: {
        Row: {
          comentario: string | null
          dias_em_aberto: number | null
          dt_emissao: string | null
          id: number
          lanc_interno: string
          local_lancamento: string | null
          nr_nf: string
          primeiro_envio_em: string
          resolvida_em: string | null
          rsocial: string | null
          serie: string
          status: string | null
          ultimo_envio_em: string
        }
        ComputedFields: never
        Insert: {
          comentario?: string | null
          dias_em_aberto?: number | null
          dt_emissao?: string | null
          id?: number
          lanc_interno: string
          local_lancamento?: string | null
          nr_nf: string
          primeiro_envio_em?: string
          resolvida_em?: string | null
          rsocial?: string | null
          serie?: string
          status?: string | null
          ultimo_envio_em?: string
        }
        Update: {
          comentario?: string | null
          dias_em_aberto?: number | null
          dt_emissao?: string | null
          id?: number
          lanc_interno?: string
          local_lancamento?: string | null
          nr_nf?: string
          primeiro_envio_em?: string
          resolvida_em?: string | null
          rsocial?: string | null
          serie?: string
          status?: string | null
          ultimo_envio_em?: string
        }
        Relationships: []
      }
      notas_transferencia_recebimento: {
        Row: {
          almox: string
          cod_prod: string
          created_at: string
          desc_produto: string | null
          dt_emissao: string
          dt_recebimento: string | null
          empresa: string
          estado: string | null
          id: string
          importado_por: string | null
          lote: string
          nota_cancelada: string | null
          nr_nf: string
          qtd: number | null
          recebimento: string
          serie: string | null
          updated_at: string
          vt_total_item: number | null
        }
        ComputedFields: never
        Insert: {
          almox: string
          cod_prod: string
          created_at?: string
          desc_produto?: string | null
          dt_emissao: string
          dt_recebimento?: string | null
          empresa: string
          estado?: string | null
          id?: string
          importado_por?: string | null
          lote: string
          nota_cancelada?: string | null
          nr_nf: string
          qtd?: number | null
          recebimento: string
          serie?: string | null
          updated_at?: string
          vt_total_item?: number | null
        }
        Update: {
          almox?: string
          cod_prod?: string
          created_at?: string
          desc_produto?: string | null
          dt_emissao?: string
          dt_recebimento?: string | null
          empresa?: string
          estado?: string | null
          id?: string
          importado_por?: string | null
          lote?: string
          nota_cancelada?: string | null
          nr_nf?: string
          qtd?: number | null
          recebimento?: string
          serie?: string | null
          updated_at?: string
          vt_total_item?: number | null
        }
        Relationships: []
      }
      obsoletos_slack_envios: {
        Row: {
          almox: string | null
          canal: string | null
          created_at: string
          departamentos: string[]
          enviado_em: string | null
          enviado_por: string
          equipes: string[]
          erro: string | null
          id: string
          link: string | null
          lotes: NonNullable<Json>
          numero: number
          observacao: string
          pessoas: string[]
          prazo_posicionamento: string | null
          thread_ts: string | null
          valor_total: number
        }
        ComputedFields: never
        Insert: {
          almox?: string | null
          canal?: string | null
          created_at?: string
          departamentos?: string[]
          enviado_em?: string | null
          enviado_por?: string
          equipes?: string[]
          erro?: string | null
          id?: string
          link?: string | null
          lotes?: NonNullable<Json>
          numero?: number
          observacao: string
          pessoas?: string[]
          prazo_posicionamento?: string | null
          thread_ts?: string | null
          valor_total?: number
        }
        Update: {
          almox?: string | null
          canal?: string | null
          created_at?: string
          departamentos?: string[]
          enviado_em?: string | null
          enviado_por?: string
          equipes?: string[]
          erro?: string | null
          id?: string
          link?: string | null
          lotes?: NonNullable<Json>
          numero?: number
          observacao?: string
          pessoas?: string[]
          prazo_posicionamento?: string | null
          thread_ts?: string | null
          valor_total?: number
        }
        Relationships: []
      }
      obsoletos_slack_equipes: {
        Row: {
          ativo: boolean
          created_at: string
          id: string
          nome: string
          ordem: number
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          id?: string
          nome: string
          ordem?: number
        }
        Update: {
          ativo?: boolean
          created_at?: string
          id?: string
          nome?: string
          ordem?: number
        }
        Relationships: []
      }
      obsoletos_slack_responsaveis: {
        Row: {
          created_at: string
          equipe_id: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          equipe_id: string
          id?: string
          user_id: string
        }
        Update: {
          created_at?: string
          equipe_id?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "obsoletos_slack_responsaveis_equipe_id_fkey"
            columns: ["equipe_id"]
            isOneToOne: false
            referencedRelation: "obsoletos_slack_equipes"
            referencedColumns: ["id"]
          },
        ]
      }
      ops_excluidas_dispersao: {
        Row: {
          excluido_em: string
          id_op: string
          motivo: string
        }
        ComputedFields: never
        Insert: {
          excluido_em?: string
          id_op: string
          motivo: string
        }
        Update: {
          excluido_em?: string
          id_op?: string
          motivo?: string
        }
        Relationships: []
      }
      ordens_producao: {
        Row: {
          almoxarifado_producao: string | null
          created_at: string
          criado_por: string | null
          data_conclusao_real: string | null
          data_inicio_real: string | null
          data_planejada: string | null
          desc_produto: string | null
          id: string
          numero_op: string
          op_pai_id: string | null
          origem_demanda: string
          produto: string
          quantidade_planejada: number
          quantidade_produzida_real: number | null
          referencia_id: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          almoxarifado_producao?: string | null
          created_at?: string
          criado_por?: string | null
          data_conclusao_real?: string | null
          data_inicio_real?: string | null
          data_planejada?: string | null
          desc_produto?: string | null
          id?: string
          numero_op: string
          op_pai_id?: string | null
          origem_demanda?: string
          produto: string
          quantidade_planejada: number
          quantidade_produzida_real?: number | null
          referencia_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          almoxarifado_producao?: string | null
          created_at?: string
          criado_por?: string | null
          data_conclusao_real?: string | null
          data_inicio_real?: string | null
          data_planejada?: string | null
          desc_produto?: string | null
          id?: string
          numero_op?: string
          op_pai_id?: string | null
          origem_demanda?: string
          produto?: string
          quantidade_planejada?: number
          quantidade_produzida_real?: number | null
          referencia_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ordens_producao_op_pai_id_fkey"
            columns: ["op_pai_id"]
            isOneToOne: false
            referencedRelation: "ordens_producao"
            referencedColumns: ["id"]
          },
        ]
      }
      origens: {
        Row: {
          ativo: boolean
          centro_custo: string | null
          codigo_origem: string
          created_at: string
          descricao: string
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          centro_custo?: string | null
          codigo_origem: string
          created_at?: string
          descricao?: string
          id?: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          centro_custo?: string | null
          codigo_origem?: string
          created_at?: string
          descricao?: string
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      parametros_abastecimento: {
        Row: {
          ativo: boolean
          cobertura_dias: number
          created_at: string
          dias_seguranca: number
          frequencia_abastecimento: string
          id: string
          metodo_override: string | null
          origem: string
          origem_abastecimento: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          cobertura_dias?: number
          created_at?: string
          dias_seguranca?: number
          frequencia_abastecimento?: string
          id?: string
          metodo_override?: string | null
          origem: string
          origem_abastecimento?: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          cobertura_dias?: number
          created_at?: string
          dias_seguranca?: number
          frequencia_abastecimento?: string
          id?: string
          metodo_override?: string | null
          origem?: string
          origem_abastecimento?: string
          updated_at?: string
        }
        Relationships: []
      }
      parametros_alerta_baixas: {
        Row: {
          ativo: boolean
          chave: string | null
          created_at: string
          escopo: string
          id: string
          limite_percentual_variacao_mom: number
          limite_valor: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          chave?: string | null
          created_at?: string
          escopo: string
          id?: string
          limite_percentual_variacao_mom?: number
          limite_valor?: number
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          chave?: string | null
          created_at?: string
          escopo?: string
          id?: string
          limite_percentual_variacao_mom?: number
          limite_valor?: number
          updated_at?: string
        }
        Relationships: []
      }
      parametros_desconto_colaborador: {
        Row: {
          ativo: boolean
          atualizado_em: string
          atualizado_por: string | null
          id: string
          percentual_desconto: number
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          atualizado_por?: string | null
          id?: string
          percentual_desconto?: number
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          atualizado_por?: string | null
          id?: string
          percentual_desconto?: number
        }
        Relationships: []
      }
      parametros_dispersao: {
        Row: {
          id: number
          limite_atencao_pct: number
          limite_critico_pct: number
          limite_freq_ops: number
          limite_impacto_rs: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: number
          limite_atencao_pct?: number
          limite_critico_pct?: number
          limite_freq_ops?: number
          limite_impacto_rs?: number
          updated_at?: string
        }
        Update: {
          id?: number
          limite_atencao_pct?: number
          limite_critico_pct?: number
          limite_freq_ops?: number
          limite_impacto_rs?: number
          updated_at?: string
        }
        Relationships: []
      }
      parametros_inventario: {
        Row: {
          almoxarifado_id: string
          ativo: boolean
          created_at: string
          id: string
          referencia_id: string
          tipo_escopo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          almoxarifado_id: string
          ativo?: boolean
          created_at?: string
          id?: string
          referencia_id: string
          tipo_escopo: string
          updated_at?: string
        }
        Update: {
          almoxarifado_id?: string
          ativo?: boolean
          created_at?: string
          id?: string
          referencia_id?: string
          tipo_escopo?: string
          updated_at?: string
        }
        Relationships: []
      }
      perfis: {
        Row: {
          ativo: boolean
          created_at: string
          descricao: string | null
          id: string
          nome: string
          role_key: Database["public"]["Enums"]["app_role"] | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          descricao?: string | null
          id?: string
          nome: string
          role_key?: Database["public"]["Enums"]["app_role"] | null
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          descricao?: string | null
          id?: string
          nome?: string
          role_key?: Database["public"]["Enums"]["app_role"] | null
          updated_at?: string
        }
        Relationships: []
      }
      periodos_sazonais: {
        Row: {
          ativo: boolean
          created_at: string
          criado_por: string | null
          data_fim: string
          data_inicio: string
          escopo_tipo: string
          escopo_valor: string | null
          id: string
          indice_multiplicador: number
          nome: string
          origem_indice: string
          recorrente_anual: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          criado_por?: string | null
          data_fim: string
          data_inicio: string
          escopo_tipo: string
          escopo_valor?: string | null
          id?: string
          indice_multiplicador?: number
          nome: string
          origem_indice?: string
          recorrente_anual?: boolean
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          criado_por?: string | null
          data_fim?: string
          data_inicio?: string
          escopo_tipo?: string
          escopo_valor?: string | null
          id?: string
          indice_multiplicador?: number
          nome?: string
          origem_indice?: string
          recorrente_anual?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      permissoes: {
        Row: {
          id: string
          modulo_id: string
          perfil_id: string
          pode_aprovar: boolean
          pode_criar: boolean
          pode_editar: boolean
          pode_excluir: boolean
          pode_visualizar: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          modulo_id: string
          perfil_id: string
          pode_aprovar?: boolean
          pode_criar?: boolean
          pode_editar?: boolean
          pode_excluir?: boolean
          pode_visualizar?: boolean
          updated_at?: string
        }
        Update: {
          id?: string
          modulo_id?: string
          perfil_id?: string
          pode_aprovar?: boolean
          pode_criar?: boolean
          pode_editar?: boolean
          pode_excluir?: boolean
          pode_visualizar?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "permissoes_modulo_id_fkey"
            columns: ["modulo_id"]
            isOneToOne: false
            referencedRelation: "modulos_sistema"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "permissoes_perfil_id_fkey"
            columns: ["perfil_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      planos_contagem: {
        Row: {
          ativo: boolean
          created_at: string
          criado_por: string | null
          criterio_abc: string | null
          descricao: string | null
          dias_semana: number[]
          familias: string[]
          grupos: string[]
          id: string
          nome: string
          origem: string | null
          tipo_missao: string
          ultima_geracao: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          criado_por?: string | null
          criterio_abc?: string | null
          descricao?: string | null
          dias_semana?: number[]
          familias?: string[]
          grupos?: string[]
          id?: string
          nome: string
          origem?: string | null
          tipo_missao?: string
          ultima_geracao?: string | null
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          criado_por?: string | null
          criterio_abc?: string | null
          descricao?: string | null
          dias_semana?: number[]
          familias?: string[]
          grupos?: string[]
          id?: string
          nome?: string
          origem?: string | null
          tipo_missao?: string
          ultima_geracao?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      planos_contagem_ciclica: {
        Row: {
          ativo: boolean
          created_at: string
          criado_por: string | null
          criterio_abc: string | null
          dias_semana: number[]
          familias: string[] | null
          grupos: string[] | null
          id: string
          nome: string
          origem: string | null
          ultima_execucao: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          criado_por?: string | null
          criterio_abc?: string | null
          dias_semana?: number[]
          familias?: string[] | null
          grupos?: string[] | null
          id?: string
          nome: string
          origem?: string | null
          ultima_execucao?: string | null
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          criado_por?: string | null
          criterio_abc?: string | null
          dias_semana?: number[]
          familias?: string[] | null
          grupos?: string[] | null
          id?: string
          nome?: string
          origem?: string | null
          ultima_execucao?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      pre_inventario_itens: {
        Row: {
          concluido: boolean
          concluido_em: string | null
          concluido_nome: string | null
          concluido_por: string | null
          created_at: string
          descricao: string
          etapa: string
          id: string
          inventario_id: string
          obrigatorio: boolean
          observacao: string | null
          ordem: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          concluido?: boolean
          concluido_em?: string | null
          concluido_nome?: string | null
          concluido_por?: string | null
          created_at?: string
          descricao: string
          etapa?: string
          id?: string
          inventario_id: string
          obrigatorio?: boolean
          observacao?: string | null
          ordem?: number
          updated_at?: string
        }
        Update: {
          concluido?: boolean
          concluido_em?: string | null
          concluido_nome?: string | null
          concluido_por?: string | null
          created_at?: string
          descricao?: string
          etapa?: string
          id?: string
          inventario_id?: string
          obrigatorio?: boolean
          observacao?: string | null
          ordem?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pre_inventario_itens_inventario_id_fkey"
            columns: ["inventario_id"]
            isOneToOne: false
            referencedRelation: "inventarios_agendados"
            referencedColumns: ["id"]
          },
        ]
      }
      precos_venda: {
        Row: {
          ativo: boolean
          atualizado_em: string
          descricao: string | null
          id: string
          importado_em: string
          importado_por: string | null
          marca: string | null
          margem_real: number | null
          percentual_desconto_tabela: number | null
          percentual_margem: number | null
          pr_sugerido: number | null
          pr_venda: number
          prod_ref1: string | null
          sku: string
          vl_custo: number | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          descricao?: string | null
          id?: string
          importado_em?: string
          importado_por?: string | null
          marca?: string | null
          margem_real?: number | null
          percentual_desconto_tabela?: number | null
          percentual_margem?: number | null
          pr_sugerido?: number | null
          pr_venda?: number
          prod_ref1?: string | null
          sku: string
          vl_custo?: number | null
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          descricao?: string | null
          id?: string
          importado_em?: string
          importado_por?: string | null
          marca?: string | null
          margem_real?: number | null
          percentual_desconto_tabela?: number | null
          percentual_margem?: number | null
          pr_sugerido?: number | null
          pr_venda?: number
          prod_ref1?: string | null
          sku?: string
          vl_custo?: number | null
        }
        Relationships: []
      }
      preferencias_usuario: {
        Row: {
          atualizado_em: string
          tema_selecionado: string
          usuario_id: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          tema_selecionado?: string
          usuario_id: string
        }
        Update: {
          atualizado_em?: string
          tema_selecionado?: string
          usuario_id?: string
        }
        Relationships: []
      }
      premium_prioridades: {
        Row: {
          ativo: boolean
          created_at: string
          descricao: string | null
          doi_dias: number
          faixa: string
          id_produto: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          descricao?: string | null
          doi_dias: number
          faixa: string
          id_produto: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          descricao?: string | null
          doi_dias?: number
          faixa?: string
          id_produto?: string
          updated_at?: string
        }
        Relationships: []
      }
      processo_inventario_acoes: {
        Row: {
          concluida_em: string | null
          created_at: string
          criado_por: string | null
          descricao: string | null
          etapa: string
          id: string
          missao_id: string | null
          origem: string | null
          prazo: string | null
          responsavel_nome: string | null
          status: string
          titulo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          concluida_em?: string | null
          created_at?: string
          criado_por?: string | null
          descricao?: string | null
          etapa: string
          id?: string
          missao_id?: string | null
          origem?: string | null
          prazo?: string | null
          responsavel_nome?: string | null
          status?: string
          titulo: string
          updated_at?: string
        }
        Update: {
          concluida_em?: string | null
          created_at?: string
          criado_por?: string | null
          descricao?: string | null
          etapa?: string
          id?: string
          missao_id?: string | null
          origem?: string | null
          prazo?: string | null
          responsavel_nome?: string | null
          status?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "processo_inventario_acoes_missao_id_fkey"
            columns: ["missao_id"]
            isOneToOne: false
            referencedRelation: "missoes"
            referencedColumns: ["id"]
          },
        ]
      }
      producao_consumo: {
        Row: {
          ano_mes: string
          congelado_em: string | null
          created_at: string
          criado_por: string | null
          custo_unit_medio_congelado: number | null
          data_producao: string | null
          desc_material: string | null
          desc_produto: string | null
          empresa: string | null
          id: string
          id_op: string
          impacto_rs_congelado: number | null
          material: string
          produto: string | null
          qtd_consumo: number
          qtd_dif: number | null
          qtd_previsto: number
          qtd_produzida: number | null
          tipo_desvio_congelado: string | null
          um: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ano_mes: string
          congelado_em?: string | null
          created_at?: string
          criado_por?: string | null
          custo_unit_medio_congelado?: number | null
          data_producao?: string | null
          desc_material?: string | null
          desc_produto?: string | null
          empresa?: string | null
          id?: string
          id_op: string
          impacto_rs_congelado?: number | null
          material: string
          produto?: string | null
          qtd_consumo?: number
          qtd_dif?: never
          qtd_previsto?: number
          qtd_produzida?: number | null
          tipo_desvio_congelado?: string | null
          um?: string | null
          updated_at?: string
        }
        Update: {
          ano_mes?: string
          congelado_em?: string | null
          created_at?: string
          criado_por?: string | null
          custo_unit_medio_congelado?: number | null
          data_producao?: string | null
          desc_material?: string | null
          desc_produto?: string | null
          empresa?: string | null
          id?: string
          id_op?: string
          impacto_rs_congelado?: number | null
          material?: string
          produto?: string | null
          qtd_consumo?: number
          qtd_dif?: never
          qtd_previsto?: number
          qtd_produzida?: number | null
          tipo_desvio_congelado?: string | null
          um?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      producao_consumo_empresa_ajuste: {
        Row: {
          ajustado_em: string
          empresa_depois: string
          id: string
          id_op: string | null
          produto: string | null
          regra: string
        }
        ComputedFields: never
        Insert: {
          ajustado_em?: string
          empresa_depois: string
          id: string
          id_op?: string | null
          produto?: string | null
          regra: string
        }
        Update: {
          ajustado_em?: string
          empresa_depois?: string
          id?: string
          id_op?: string | null
          produto?: string | null
          regra?: string
        }
        Relationships: []
      }
      produtos_excluidos_dispersao: {
        Row: {
          excluido_em: string
          motivo: string
          produto: string
        }
        ComputedFields: never
        Insert: {
          excluido_em?: string
          motivo: string
          produto: string
        }
        Update: {
          excluido_em?: string
          motivo?: string
          produto?: string
        }
        Relationships: []
      }
      produtos_reposicao: {
        Row: {
          ativo: boolean
          cobertura_dias: number
          created_at: string
          custo_referencia: number
          descricao: string
          estoque_ideal: number
          estoque_maximo: number
          estoque_minimo: number
          id: string
          id_produto: string
          importado_por: string | null
          unidade: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          cobertura_dias?: number
          created_at?: string
          custo_referencia?: number
          descricao?: string
          estoque_ideal?: number
          estoque_maximo?: number
          estoque_minimo?: number
          id?: string
          id_produto: string
          importado_por?: string | null
          unidade?: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          cobertura_dias?: number
          created_at?: string
          custo_referencia?: number
          descricao?: string
          estoque_ideal?: number
          estoque_maximo?: number
          estoque_minimo?: number
          id?: string
          id_produto?: string
          importado_por?: string | null
          unidade?: string
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          aprovado: boolean
          created_at: string
          email: string
          id: string
          nome: string
          perfil_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          aprovado?: boolean
          created_at?: string
          email: string
          id: string
          nome?: string
          perfil_id?: string | null
          updated_at?: string
        }
        Update: {
          aprovado?: boolean
          created_at?: string
          email?: string
          id?: string
          nome?: string
          perfil_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_perfil_id_fkey"
            columns: ["perfil_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      quebras_fefo: {
        Row: {
          codigo_produto: string
          created_at: string
          descricao: string | null
          detalhes: NonNullable<Json>
          id: string
          id_local: string | null
          item_missao_id: string | null
          missao_id: string | null
          motivo_resolucao: string | null
          observacao: string | null
          origem: string | null
          resolvido_em: string | null
          resolvido_por: string | null
          status: string
          total_contado: number
          total_sistemico: number
          updated_at: string
          usuario: string | null
        }
        ComputedFields: never
        Insert: {
          codigo_produto: string
          created_at?: string
          descricao?: string | null
          detalhes?: NonNullable<Json>
          id?: string
          id_local?: string | null
          item_missao_id?: string | null
          missao_id?: string | null
          motivo_resolucao?: string | null
          observacao?: string | null
          origem?: string | null
          resolvido_em?: string | null
          resolvido_por?: string | null
          status?: string
          total_contado?: number
          total_sistemico?: number
          updated_at?: string
          usuario?: string | null
        }
        Update: {
          codigo_produto?: string
          created_at?: string
          descricao?: string | null
          detalhes?: NonNullable<Json>
          id?: string
          id_local?: string | null
          item_missao_id?: string | null
          missao_id?: string | null
          motivo_resolucao?: string | null
          observacao?: string | null
          origem?: string | null
          resolvido_em?: string | null
          resolvido_por?: string | null
          status?: string
          total_contado?: number
          total_sistemico?: number
          updated_at?: string
          usuario?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quebras_fefo_item_missao_id_fkey"
            columns: ["item_missao_id"]
            isOneToOne: false
            referencedRelation: "missoes_itens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quebras_fefo_missao_id_fkey"
            columns: ["missao_id"]
            isOneToOne: false
            referencedRelation: "missoes"
            referencedColumns: ["id"]
          },
        ]
      }
      recontagem: {
        Row: {
          acuracidade: number | null
          aprovado_em: string | null
          aprovado_por: string | null
          codigo_produto: string
          contagem: number
          created_at: string
          descricao: string
          id: string
          id_local: string
          inventario_id: string | null
          item_missao_id: string | null
          lote: string
          missao_id: string | null
          motivo: string | null
          origem: string
          saldo_sistema: number
          status: string
          updated_at: string
          usuario: string | null
        }
        ComputedFields: never
        Insert: {
          acuracidade?: number | null
          aprovado_em?: string | null
          aprovado_por?: string | null
          codigo_produto: string
          contagem?: number
          created_at?: string
          descricao?: string
          id?: string
          id_local?: string
          inventario_id?: string | null
          item_missao_id?: string | null
          lote?: string
          missao_id?: string | null
          motivo?: string | null
          origem?: string
          saldo_sistema?: number
          status?: string
          updated_at?: string
          usuario?: string | null
        }
        Update: {
          acuracidade?: number | null
          aprovado_em?: string | null
          aprovado_por?: string | null
          codigo_produto?: string
          contagem?: number
          created_at?: string
          descricao?: string
          id?: string
          id_local?: string
          inventario_id?: string | null
          item_missao_id?: string | null
          lote?: string
          missao_id?: string | null
          motivo?: string | null
          origem?: string
          saldo_sistema?: number
          status?: string
          updated_at?: string
          usuario?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "recontagem_inventario_id_fkey"
            columns: ["inventario_id"]
            isOneToOne: false
            referencedRelation: "inventario"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recontagem_item_missao_id_fkey"
            columns: ["item_missao_id"]
            isOneToOne: false
            referencedRelation: "missoes_itens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recontagem_missao_id_fkey"
            columns: ["missao_id"]
            isOneToOne: false
            referencedRelation: "missoes"
            referencedColumns: ["id"]
          },
        ]
      }
      recontagem_arquivada: {
        Row: {
          acuracidade: number | null
          aprovado_em: string | null
          aprovado_por: string | null
          arquivado_em: string
          arquivado_por: string | null
          codigo_produto: string
          contagem: number
          descricao: string
          escopo_lote: string | null
          id: string
          id_local: string
          inventario_id: string | null
          lote: string
          motivo: string | null
          motivo_arquivamento: string | null
          origem: string
          recontagem_id: string | null
          saldo_sistema: number
          status: string
          usuario: string | null
        }
        ComputedFields: never
        Insert: {
          acuracidade?: number | null
          aprovado_em?: string | null
          aprovado_por?: string | null
          arquivado_em?: string
          arquivado_por?: string | null
          codigo_produto: string
          contagem: number
          descricao: string
          escopo_lote?: string | null
          id?: string
          id_local: string
          inventario_id?: string | null
          lote: string
          motivo?: string | null
          motivo_arquivamento?: string | null
          origem: string
          recontagem_id?: string | null
          saldo_sistema: number
          status: string
          usuario?: string | null
        }
        Update: {
          acuracidade?: number | null
          aprovado_em?: string | null
          aprovado_por?: string | null
          arquivado_em?: string
          arquivado_por?: string | null
          codigo_produto?: string
          contagem?: number
          descricao?: string
          escopo_lote?: string | null
          id?: string
          id_local?: string
          inventario_id?: string | null
          lote?: string
          motivo?: string | null
          motivo_arquivamento?: string | null
          origem?: string
          recontagem_id?: string | null
          saldo_sistema?: number
          status?: string
          usuario?: string | null
        }
        Relationships: []
      }
      requisicao_itens: {
        Row: {
          created_at: string
          custo_unitario: number
          descricao: string
          id: string
          id_produto: string
          lotes_separados: NonNullable<Json>
          motivo_nao_separacao: string | null
          observacao: string | null
          quantidade_aprovada: number | null
          quantidade_atendida: number | null
          quantidade_separada: number
          quantidade_solicitada: number
          requisicao_id: string
          separado_em: string | null
          separado_por: string | null
          status_item: string
          unidade: string
          updated_at: string
          valor_total: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          custo_unitario?: number
          descricao: string
          id?: string
          id_produto: string
          lotes_separados?: NonNullable<Json>
          motivo_nao_separacao?: string | null
          observacao?: string | null
          quantidade_aprovada?: number | null
          quantidade_atendida?: number | null
          quantidade_separada?: number
          quantidade_solicitada?: number
          requisicao_id: string
          separado_em?: string | null
          separado_por?: string | null
          status_item?: string
          unidade?: string
          updated_at?: string
          valor_total?: number
        }
        Update: {
          created_at?: string
          custo_unitario?: number
          descricao?: string
          id?: string
          id_produto?: string
          lotes_separados?: NonNullable<Json>
          motivo_nao_separacao?: string | null
          observacao?: string | null
          quantidade_aprovada?: number | null
          quantidade_atendida?: number | null
          quantidade_separada?: number
          quantidade_solicitada?: number
          requisicao_id?: string
          separado_em?: string | null
          separado_por?: string | null
          status_item?: string
          unidade?: string
          updated_at?: string
          valor_total?: number
        }
        Relationships: [
          {
            foreignKeyName: "requisicao_itens_requisicao_id_fkey"
            columns: ["requisicao_id"]
            isOneToOne: false
            referencedRelation: "requisicoes"
            referencedColumns: ["id"]
          },
        ]
      }
      requisicoes: {
        Row: {
          aprovador: string | null
          created_at: string
          data_aprovacao: string | null
          id: string
          metodo_utilizado: string | null
          motivo_rejeicao: string | null
          numero: string
          observacao: string | null
          origem_fornecedora: string
          origem_geracao: string
          origem_solicitante: string
          solicitante: string
          status: string
          tipo: string
          updated_at: string
          valor_total: number
        }
        ComputedFields: never
        Insert: {
          aprovador?: string | null
          created_at?: string
          data_aprovacao?: string | null
          id?: string
          metodo_utilizado?: string | null
          motivo_rejeicao?: string | null
          numero: string
          observacao?: string | null
          origem_fornecedora: string
          origem_geracao?: string
          origem_solicitante: string
          solicitante: string
          status?: string
          tipo?: string
          updated_at?: string
          valor_total?: number
        }
        Update: {
          aprovador?: string | null
          created_at?: string
          data_aprovacao?: string | null
          id?: string
          metodo_utilizado?: string | null
          motivo_rejeicao?: string | null
          numero?: string
          observacao?: string | null
          origem_fornecedora?: string
          origem_geracao?: string
          origem_solicitante?: string
          solicitante?: string
          status?: string
          tipo?: string
          updated_at?: string
          valor_total?: number
        }
        Relationships: []
      }
      shelf_slack_departamentos: {
        Row: {
          almoxarifados: string[]
          ativo: boolean
          created_at: string
          id: string
          nome: string
        }
        ComputedFields: never
        Insert: {
          almoxarifados?: string[]
          ativo?: boolean
          created_at?: string
          id?: string
          nome: string
        }
        Update: {
          almoxarifados?: string[]
          ativo?: boolean
          created_at?: string
          id?: string
          nome?: string
        }
        Relationships: []
      }
      shelf_slack_envios: {
        Row: {
          almox: string | null
          canal: string | null
          created_at: string
          departamentos: string[]
          enviado_por: string
          erro: string | null
          id: string
          link: string | null
          lotes: NonNullable<Json>
          numero: number
          numero_no_slack: boolean
          observacao: string
          redisparado_em: string | null
          thread_ts: string | null
          thread_ts_anterior: string | null
          valor_total: number
        }
        ComputedFields: never
        Insert: {
          almox?: string | null
          canal?: string | null
          created_at?: string
          departamentos?: string[]
          enviado_por?: string
          erro?: string | null
          id?: string
          link?: string | null
          lotes?: NonNullable<Json>
          numero?: number
          numero_no_slack?: boolean
          observacao: string
          redisparado_em?: string | null
          thread_ts?: string | null
          thread_ts_anterior?: string | null
          valor_total?: number
        }
        Update: {
          almox?: string | null
          canal?: string | null
          created_at?: string
          departamentos?: string[]
          enviado_por?: string
          erro?: string | null
          id?: string
          link?: string | null
          lotes?: NonNullable<Json>
          numero?: number
          numero_no_slack?: boolean
          observacao?: string
          redisparado_em?: string | null
          thread_ts?: string | null
          thread_ts_anterior?: string | null
          valor_total?: number
        }
        Relationships: []
      }
      shelf_slack_responsaveis: {
        Row: {
          created_at: string
          departamento_id: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          departamento_id: string
          id?: string
          user_id: string
        }
        Update: {
          created_at?: string
          departamento_id?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shelf_slack_responsaveis_departamento_id_fkey"
            columns: ["departamento_id"]
            isOneToOne: false
            referencedRelation: "shelf_slack_departamentos"
            referencedColumns: ["id"]
          },
        ]
      }
      shelf_varejo_config: {
        Row: {
          atualizado_em: string
          chave: string
          valor: string | null
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          chave: string
          valor?: string | null
        }
        Update: {
          atualizado_em?: string
          chave?: string
          valor?: string | null
        }
        Relationships: []
      }
      shelf_varejo_demanda: {
        Row: {
          atualizado_em: string
          atualizado_por: string | null
          atualizado_por_nome: string | null
          descricao: string | null
          id_produto: string
          observacao: string | null
          volume_mes: number
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          atualizado_por?: string | null
          atualizado_por_nome?: string | null
          descricao?: string | null
          id_produto: string
          observacao?: string | null
          volume_mes?: number
        }
        Update: {
          atualizado_em?: string
          atualizado_por?: string | null
          atualizado_por_nome?: string | null
          descricao?: string | null
          id_produto?: string
          observacao?: string | null
          volume_mes?: number
        }
        Relationships: []
      }
      solicitacoes_baixa: {
        Row: {
          created_at: string
          data_solicitacao: string
          id: number
          id_local: string | null
          motivo_baixa_id: string | null
          observacao: string | null
          origem_lancamento: string
          slack_erro: string | null
          slack_notificado_at: string | null
          solicitante_id: string
          solicitante_nome: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data_solicitacao?: string
          id?: number
          id_local?: string | null
          motivo_baixa_id?: string | null
          observacao?: string | null
          origem_lancamento?: string
          slack_erro?: string | null
          slack_notificado_at?: string | null
          solicitante_id?: string
          solicitante_nome?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          data_solicitacao?: string
          id?: number
          id_local?: string | null
          motivo_baixa_id?: string | null
          observacao?: string | null
          origem_lancamento?: string
          slack_erro?: string | null
          slack_notificado_at?: string | null
          solicitante_id?: string
          solicitante_nome?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "solicitacoes_baixa_motivo_baixa_id_fkey"
            columns: ["motivo_baixa_id"]
            isOneToOne: false
            referencedRelation: "motivo_baixa"
            referencedColumns: ["id"]
          },
        ]
      }
      status_baixa: {
        Row: {
          ativo: boolean
          created_at: string
          descricao: string
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          descricao: string
          id?: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          descricao?: string
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      tarefas_operacionais: {
        Row: {
          acao_obsoleto_id: string | null
          campanha_lote_id: string | null
          checklist_modelo_id: string | null
          concluido_em: string | null
          concluido_por: string | null
          created_at: string
          criado_por: string | null
          data_prevista: string | null
          descricao: string | null
          evidencia_url: string | null
          familia: string | null
          grupo_produto: string | null
          id: string
          link_rota: string | null
          loja_setor: string | null
          missao_id: string | null
          observacao: string | null
          prioridade: string
          recorrencia: string
          responsavel_id: string | null
          responsavel_label: string | null
          responsavel_tipo: string
          sku_ou_local: string | null
          status: string
          tarefa_origem_id: string | null
          tipo_id: string | null
          titulo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          acao_obsoleto_id?: string | null
          campanha_lote_id?: string | null
          checklist_modelo_id?: string | null
          concluido_em?: string | null
          concluido_por?: string | null
          created_at?: string
          criado_por?: string | null
          data_prevista?: string | null
          descricao?: string | null
          evidencia_url?: string | null
          familia?: string | null
          grupo_produto?: string | null
          id?: string
          link_rota?: string | null
          loja_setor?: string | null
          missao_id?: string | null
          observacao?: string | null
          prioridade?: string
          recorrencia?: string
          responsavel_id?: string | null
          responsavel_label?: string | null
          responsavel_tipo?: string
          sku_ou_local?: string | null
          status?: string
          tarefa_origem_id?: string | null
          tipo_id?: string | null
          titulo: string
          updated_at?: string
        }
        Update: {
          acao_obsoleto_id?: string | null
          campanha_lote_id?: string | null
          checklist_modelo_id?: string | null
          concluido_em?: string | null
          concluido_por?: string | null
          created_at?: string
          criado_por?: string | null
          data_prevista?: string | null
          descricao?: string | null
          evidencia_url?: string | null
          familia?: string | null
          grupo_produto?: string | null
          id?: string
          link_rota?: string | null
          loja_setor?: string | null
          missao_id?: string | null
          observacao?: string | null
          prioridade?: string
          recorrencia?: string
          responsavel_id?: string | null
          responsavel_label?: string | null
          responsavel_tipo?: string
          sku_ou_local?: string | null
          status?: string
          tarefa_origem_id?: string | null
          tipo_id?: string | null
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tarefas_operacionais_acao_obsoleto_id_fkey"
            columns: ["acao_obsoleto_id"]
            isOneToOne: false
            referencedRelation: "acoes_obsoleto"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tarefas_operacionais_campanha_lote_id_fkey"
            columns: ["campanha_lote_id"]
            isOneToOne: false
            referencedRelation: "campanhas_lote"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tarefas_operacionais_checklist_modelo_id_fkey"
            columns: ["checklist_modelo_id"]
            isOneToOne: false
            referencedRelation: "modelos_checklist"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tarefas_operacionais_missao_id_fkey"
            columns: ["missao_id"]
            isOneToOne: false
            referencedRelation: "missoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tarefas_operacionais_tarefa_origem_id_fkey"
            columns: ["tarefa_origem_id"]
            isOneToOne: false
            referencedRelation: "tarefas_operacionais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tarefas_operacionais_tipo_id_fkey"
            columns: ["tipo_id"]
            isOneToOne: false
            referencedRelation: "tipos_tarefa"
            referencedColumns: ["id"]
          },
        ]
      }
      tipos_acao_obsoleto: {
        Row: {
          ativo: boolean
          categoria: string
          created_at: string
          id: string
          nome: string
          ordem: number
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          categoria?: string
          created_at?: string
          id?: string
          nome: string
          ordem?: number
        }
        Update: {
          ativo?: boolean
          categoria?: string
          created_at?: string
          id?: string
          nome?: string
          ordem?: number
        }
        Relationships: []
      }
      tipos_acao_shelf_life: {
        Row: {
          ativo: boolean
          categoria: string
          created_at: string
          custo_padrao: number
          id: string
          motivo_baixa_id: string | null
          nome: string
          ordem: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          categoria?: string
          created_at?: string
          custo_padrao?: number
          id?: string
          motivo_baixa_id?: string | null
          nome: string
          ordem?: number
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          categoria?: string
          created_at?: string
          custo_padrao?: number
          id?: string
          motivo_baixa_id?: string | null
          nome?: string
          ordem?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tipos_acao_shelf_life_motivo_baixa_id_fkey"
            columns: ["motivo_baixa_id"]
            isOneToOne: false
            referencedRelation: "motivo_baixa"
            referencedColumns: ["id"]
          },
        ]
      }
      tipos_tarefa: {
        Row: {
          ativo: boolean
          created_at: string
          descricao: string | null
          id: string
          integra_com: string | null
          nome: string
          ordem: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          descricao?: string | null
          id?: string
          integra_com?: string | null
          nome: string
          ordem?: number
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          descricao?: string | null
          id?: string
          integra_com?: string | null
          nome?: string
          ordem?: number
          updated_at?: string
        }
        Relationships: []
      }
      trend_panettone: {
        Row: {
          aberta: boolean
          canal: string
          created_at: string
          id: string
          link: string | null
          numero: number
          thread_ts: string | null
        }
        ComputedFields: never
        Insert: {
          aberta?: boolean
          canal: string
          created_at?: string
          id?: string
          link?: string | null
          numero?: number
          thread_ts?: string | null
        }
        Update: {
          aberta?: boolean
          canal?: string
          created_at?: string
          id?: string
          link?: string | null
          numero?: number
          thread_ts?: string | null
        }
        Relationships: []
      }
      trend_panettone_envios: {
        Row: {
          created_at: string
          data: string
          erro: string | null
          id: string
          resposta_ts: string | null
          resumo: Json | null
          trend_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data: string
          erro?: string | null
          id?: string
          resposta_ts?: string | null
          resumo?: Json | null
          trend_id?: string | null
        }
        Update: {
          created_at?: string
          data?: string
          erro?: string | null
          id?: string
          resposta_ts?: string | null
          resumo?: Json | null
          trend_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "trend_panettone_envios_trend_id_fkey"
            columns: ["trend_id"]
            isOneToOne: false
            referencedRelation: "trend_panettone"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      usuario_almoxarifados: {
        Row: {
          codigo_origem: string
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          codigo_origem: string
          created_at?: string
          user_id: string
        }
        Update: {
          codigo_origem?: string
          created_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "usuario_almoxarifados_codigo_origem_fkey"
            columns: ["codigo_origem"]
            isOneToOne: false
            referencedRelation: "origens"
            referencedColumns: ["codigo_origem"]
          },
        ]
      }
      wms_conferencia_itens: {
        Row: {
          codigo_produto: string | null
          conferencia_id: string
          conferido_em: string | null
          conferido_por: string | null
          corrigido_em: string | null
          corrigido_por: string | null
          descricao: string | null
          endereco_encontrado_id: string | null
          endereco_id: string
          id: number
          listado: boolean
          lote: string
          observacao: string | null
          qtd_encontrada: number | null
          qtd_sistema: number | null
          resultado: string | null
          unidade: string | null
        }
        ComputedFields: never
        Insert: {
          codigo_produto?: string | null
          conferencia_id: string
          conferido_em?: string | null
          conferido_por?: string | null
          corrigido_em?: string | null
          corrigido_por?: string | null
          descricao?: string | null
          endereco_encontrado_id?: string | null
          endereco_id: string
          id?: number
          listado?: boolean
          lote?: string
          observacao?: string | null
          qtd_encontrada?: number | null
          qtd_sistema?: number | null
          resultado?: string | null
          unidade?: string | null
        }
        Update: {
          codigo_produto?: string | null
          conferencia_id?: string
          conferido_em?: string | null
          conferido_por?: string | null
          corrigido_em?: string | null
          corrigido_por?: string | null
          descricao?: string | null
          endereco_encontrado_id?: string | null
          endereco_id?: string
          id?: number
          listado?: boolean
          lote?: string
          observacao?: string | null
          qtd_encontrada?: number | null
          qtd_sistema?: number | null
          resultado?: string | null
          unidade?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "wms_conferencia_itens_conferencia_id_fkey"
            columns: ["conferencia_id"]
            isOneToOne: false
            referencedRelation: "wms_conferencias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wms_conferencia_itens_endereco_encontrado_id_fkey"
            columns: ["endereco_encontrado_id"]
            isOneToOne: false
            referencedRelation: "wms_enderecos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wms_conferencia_itens_endereco_id_fkey"
            columns: ["endereco_id"]
            isOneToOne: false
            referencedRelation: "wms_enderecos"
            referencedColumns: ["id"]
          },
        ]
      }
      wms_conferencias: {
        Row: {
          almoxarifado: string
          as_cegas: boolean
          concluido_em: string | null
          concluido_por: string | null
          criado_em: string
          criado_por: string | null
          filtro: NonNullable<Json>
          id: string
          numero: number
          observacao: string | null
          status: string
          titulo: string | null
        }
        ComputedFields: never
        Insert: {
          almoxarifado: string
          as_cegas?: boolean
          concluido_em?: string | null
          concluido_por?: string | null
          criado_em?: string
          criado_por?: string | null
          filtro?: NonNullable<Json>
          id?: string
          numero?: number
          observacao?: string | null
          status?: string
          titulo?: string | null
        }
        Update: {
          almoxarifado?: string
          as_cegas?: boolean
          concluido_em?: string | null
          concluido_por?: string | null
          criado_em?: string
          criado_por?: string | null
          filtro?: NonNullable<Json>
          id?: string
          numero?: number
          observacao?: string | null
          status?: string
          titulo?: string | null
        }
        Relationships: []
      }
      wms_de_para: {
        Row: {
          almoxarifado: string
          atualizado_em: string
          endereco_id: string | null
          ignorar: boolean
          texto: string
        }
        ComputedFields: never
        Insert: {
          almoxarifado: string
          atualizado_em?: string
          endereco_id?: string | null
          ignorar?: boolean
          texto: string
        }
        Update: {
          almoxarifado?: string
          atualizado_em?: string
          endereco_id?: string | null
          ignorar?: boolean
          texto?: string
        }
        Relationships: [
          {
            foreignKeyName: "wms_de_para_endereco_id_fkey"
            columns: ["endereco_id"]
            isOneToOne: false
            referencedRelation: "wms_enderecos"
            referencedColumns: ["id"]
          },
        ]
      }
      wms_enderecos: {
        Row: {
          almoxarifado: string
          ativo: boolean
          codigo: string
          criado_em: string
          criado_por: string | null
          descricao: string | null
          id: string
          nivel: string | null
          rua: string | null
          tipo: string
        }
        ComputedFields: never
        Insert: {
          almoxarifado: string
          ativo?: boolean
          codigo: string
          criado_em?: string
          criado_por?: string | null
          descricao?: string | null
          id?: string
          nivel?: string | null
          rua?: string | null
          tipo?: string
        }
        Update: {
          almoxarifado?: string
          ativo?: boolean
          codigo?: string
          criado_em?: string
          criado_por?: string | null
          descricao?: string | null
          id?: string
          nivel?: string | null
          rua?: string | null
          tipo?: string
        }
        Relationships: []
      }
      wms_lotes_multiposicao: {
        Row: {
          almoxarifado: string
          codigo_produto: string
          lote: string
          marcado_em: string
          marcado_por: string | null
        }
        ComputedFields: never
        Insert: {
          almoxarifado: string
          codigo_produto: string
          lote?: string
          marcado_em?: string
          marcado_por?: string | null
        }
        Update: {
          almoxarifado?: string
          codigo_produto?: string
          lote?: string
          marcado_em?: string
          marcado_por?: string | null
        }
        Relationships: []
      }
      wms_movimentos: {
        Row: {
          almoxarifado: string
          codigo_produto: string
          criado_em: string
          descricao: string | null
          destino_id: string | null
          id: number
          lote: string
          observacao: string | null
          origem_id: string | null
          quantidade: number
          referencia: string | null
          tipo: string
          usuario_id: string | null
          usuario_nome: string | null
        }
        ComputedFields: never
        Insert: {
          almoxarifado: string
          codigo_produto: string
          criado_em?: string
          descricao?: string | null
          destino_id?: string | null
          id?: number
          lote?: string
          observacao?: string | null
          origem_id?: string | null
          quantidade: number
          referencia?: string | null
          tipo: string
          usuario_id?: string | null
          usuario_nome?: string | null
        }
        Update: {
          almoxarifado?: string
          codigo_produto?: string
          criado_em?: string
          descricao?: string | null
          destino_id?: string | null
          id?: number
          lote?: string
          observacao?: string | null
          origem_id?: string | null
          quantidade?: number
          referencia?: string | null
          tipo?: string
          usuario_id?: string | null
          usuario_nome?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "wms_movimentos_destino_id_fkey"
            columns: ["destino_id"]
            isOneToOne: false
            referencedRelation: "wms_enderecos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wms_movimentos_origem_id_fkey"
            columns: ["origem_id"]
            isOneToOne: false
            referencedRelation: "wms_enderecos"
            referencedColumns: ["id"]
          },
        ]
      }
      wms_saldos: {
        Row: {
          atualizado_em: string
          codigo_produto: string
          descricao: string | null
          endereco_id: string
          id: string
          lote: string
          quantidade: number
          unidade: string | null
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          codigo_produto: string
          descricao?: string | null
          endereco_id: string
          id?: string
          lote?: string
          quantidade?: number
          unidade?: string | null
        }
        Update: {
          atualizado_em?: string
          codigo_produto?: string
          descricao?: string | null
          endereco_id?: string
          id?: string
          lote?: string
          quantidade?: number
          unidade?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "wms_saldos_endereco_id_fkey"
            columns: ["endereco_id"]
            isOneToOne: false
            referencedRelation: "wms_enderecos"
            referencedColumns: ["id"]
          },
        ]
      }
      wms_saldos_backup: {
        Row: {
          almoxarifado: string | null
          atualizado_em: string | null
          codigo_produto: string | null
          descricao: string | null
          endereco: string | null
          endereco_id: string | null
          lote: string | null
          motivo: string | null
          quantidade: number | null
          snapshot_em: string
          unidade: string | null
        }
        ComputedFields: never
        Insert: {
          almoxarifado?: string | null
          atualizado_em?: string | null
          codigo_produto?: string | null
          descricao?: string | null
          endereco?: string | null
          endereco_id?: string | null
          lote?: string | null
          motivo?: string | null
          quantidade?: number | null
          snapshot_em?: string
          unidade?: string | null
        }
        Update: {
          almoxarifado?: string | null
          atualizado_em?: string | null
          codigo_produto?: string | null
          descricao?: string | null
          endereco?: string | null
          endereco_id?: string | null
          lote?: string | null
          motivo?: string | null
          quantidade?: number | null
          snapshot_em?: string
          unidade?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      item_custo_mestre: {
        Row: {
          custo_unit_max: number | null
          custo_unit_medio: number | null
          custo_unit_min: number | null
          descricao_item: string | null
          fonte_custo: string | null
          id_item: string | null
          qtd_custos_distintos: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      log_centros_custo: {
        Row: {
          centro_custo: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_consumo_relevancia_sku: {
        Row: {
          qtd_total: number | null
          sku: string | null
          ultimo_movimento: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_impacto_consumo: {
        Row: {
          ano_mes: string | null
          congelado_em: string | null
          custo_unit_medio: number | null
          desc_material: string | null
          desc_prod: string | null
          dt_producao: string | null
          empresa: string | null
          id: string | null
          impacto_rs: number | null
          material: string | null
          numero_op: string | null
          qtd_consumo: number | null
          qtd_custos_distintos: number | null
          qtd_dif: number | null
          qtd_previsto: number | null
          sku_produto_final: string | null
          tem_furo: boolean | null
          tipo_desvio: string | null
          um: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_impacto_origem: {
        Row: {
          ano_mes: string | null
          impacto_abs: number | null
          impacto_liquido: number | null
          n_furos: number | null
          n_itens: number | null
          origem: string | null
          taxa_furo_pct: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_kpis_executivo: {
        Row: {
          economia_total_rs: number | null
          impacto_liquido_rs: number | null
          materiais_cronicos: number | null
          ops_com_furo: number | null
          perda_total_rs: number | null
          taxa_furo_pct: number | null
          total_ops: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_matriz_criticidade: {
        Row: {
          ano_mes: string | null
          desc_material: string | null
          freq_ops: number | null
          impacto_abs: number | null
          impacto_liquido: number | null
          material: string | null
          quadrante: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_pareto_concentracao: {
        Row: {
          pct_top20: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_risco_obsoletos: {
        Row: {
          almoxarifado: string | null
          custo_unitario_medio: number | null
          data_validade: string | null
          descricao: string | null
          dias_sem_mov: number | null
          empresa: string | null
          faixa: string | null
          id_local: string | null
          id_produto: string | null
          lote: string | null
          saldo: number | null
          ultima_mov: string | null
          valor: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_tendencia_mensal: {
        Row: {
          ano_mes: string | null
          economia_rs: number | null
          n_furos: number | null
          perda_rs: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_teste_industrial_consumo: {
        Row: {
          ano_mes: string | null
          congelado_em: string | null
          custo_unit_medio: number | null
          desc_material: string | null
          desc_prod: string | null
          dt_producao: string | null
          empresa: string | null
          id: string | null
          impacto_rs: number | null
          material: string | null
          numero_op: string | null
          qtd_consumo: number | null
          qtd_custos_distintos: number | null
          qtd_dif: number | null
          qtd_previsto: number | null
          sku_produto_final: string | null
          tem_furo: boolean | null
          tipo_desvio: string | null
          um: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_transferencias_fabrica_loja: {
        Row: {
          created_at: string | null
          data: string | null
          descricao: string | null
          destino: string | null
          id: string | null
          id_produto: string | null
          lote_mais_antigo: string | null
          lote_movimentado: string | null
          numero_requisicao: string | null
          origem: string | null
          qtd_lote_mais_antigo: number | null
          qtd_movimentado: number | null
          quebra: boolean | null
          rota: string | null
          status: string | null
          validade_mais_antiga: string | null
          validade_movimentado: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          data?: string | null
          descricao?: string | null
          destino?: string | null
          id?: string | null
          id_produto?: string | null
          lote_mais_antigo?: string | null
          lote_movimentado?: string | null
          numero_requisicao?: string | null
          origem?: string | null
          qtd_lote_mais_antigo?: number | null
          qtd_movimentado?: number | null
          quebra?: boolean | null
          rota?: string | null
          status?: string | null
          validade_mais_antiga?: string | null
          validade_movimentado?: string | null
        }
        Update: {
          created_at?: string | null
          data?: string | null
          descricao?: string | null
          destino?: string | null
          id?: string | null
          id_produto?: string | null
          lote_mais_antigo?: string | null
          lote_movimentado?: string | null
          numero_requisicao?: string | null
          origem?: string | null
          qtd_lote_mais_antigo?: number | null
          qtd_movimentado?: number | null
          quebra?: boolean | null
          rota?: string | null
          status?: string | null
          validade_mais_antiga?: string | null
          validade_movimentado?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      _erp_almox_atlas: { Args: { p: string }; Returns: string }
      _inv_aplicar_item_wms: {
        Args: {
          p_almox: string
          p_codigo: string
          p_descricao: string
          p_extras: Json
          p_local: string
          p_lote: string
          p_qtd: number
          p_referencia: string
          p_usuario: string
        }
        Returns: string
      }
      _inv_avaliar_sku: {
        Args: { p_codigo: string; p_encerrar?: boolean; p_inv: string }
        Returns: string
      }
      _inv_destino_recontagem: {
        Args: { p_codigo: string; p_inv: string }
        Returns: string
      }
      _inv_evento: {
        Args: {
          p_codigo: string
          p_detalhe?: Json
          p_evento: string
          p_inv: string
        }
        Returns: undefined
      }
      _inv_lista_posicoes: {
        Args: { p_extras: Json; p_local: string; p_qtd: number }
        Returns: Json
      }
      _inv_rebalancear: { Args: { p_inv: string }; Returns: number }
      _wms_baixar_lote: {
        Args: {
          p_almox: string
          p_codigo: string
          p_lote: string
          p_qtd: number
          p_referencia: string
          p_usuario: string
        }
        Returns: number
      }
      _wms_codigo_local: {
        Args: { p_almox: string; p_texto: string }
        Returns: string
      }
      _wms_definir_posicoes: {
        Args: {
          p_almox: string
          p_codigo: string
          p_descricao: string
          p_lote: string
          p_posicoes: Json
          p_referencia: string
          p_usuario: string
        }
        Returns: string
      }
      _wms_fixar_posicao: {
        Args: {
          p_almox: string
          p_codigo: string
          p_descricao: string
          p_endereco: string
          p_lote: string
          p_qtd: number
          p_referencia: string
          p_usuario: string
        }
        Returns: string
      }
      _wms_resolver_endereco: {
        Args: { p_almox: string; p_texto: string }
        Returns: string
      }
      _wms_tem_mais_recente: {
        Args: {
          p_almox: string
          p_codigo: string
          p_lote: string
          p_quando: string
          p_ref: string
        }
        Returns: boolean
      }
      abast__almox_origem: {
        Args: { p_loja_origem: string; p_tipo: string }
        Returns: string
      }
      abast__aplicar_carga: {
        Args: { p_arquivo: string; p_payload: Json; p_uid: string }
        Returns: Json
      }
      abast__aplicar_consenso: {
        Args: { p_arquivo: string; p_itens: Json; p_uid: string }
        Returns: Json
      }
      abast__aplicar_malha: {
        Args: { p_arquivo: string; p_itens: Json; p_mes: string; p_uid: string }
        Returns: Json
      }
      abast__atualizar_pedido: {
        Args: { p_id: string; p_status: string; p_uid: string }
        Returns: Json
      }
      abast__criar_pedido: {
        Args: {
          p_base: string
          p_itens: Json
          p_loja: string
          p_obs: string
          p_uid: string
        }
        Returns: Json
      }
      abast__gerar_requisicao: {
        Args: { p_id: string; p_uid: string }
        Returns: undefined
      }
      abast__pode_editar_pedido: {
        Args: { p_status: string; p_uid: string }
        Returns: boolean
      }
      abast__registrar_disponibilidade: {
        Args: { p_data: string }
        Returns: Json
      }
      abast__saldo_origem: {
        Args: { p_alm: string; p_exclui?: string; p_sku: string }
        Returns: {
          estoque: number
          estoque_lido_em: string
          reservado: number
        }[]
      }
      abast__sku_saldo: { Args: { p_id: string }; Returns: string }
      abast_adicionar_itens_pedido: {
        Args: { p_id: string; p_itens: Json; p_obs: string }
        Returns: Json
      }
      abast_adicionar_materiais_pedido: {
        Args: { p_id: string; p_itens: Json; p_obs: string }
        Returns: Json
      }
      abast_aplicar_carga: {
        Args: { p_arquivo: string; p_payload: Json }
        Returns: Json
      }
      abast_aplicar_consenso: {
        Args: { p_arquivo: string; p_itens: Json }
        Returns: Json
      }
      abast_aplicar_malha: {
        Args: { p_arquivo: string; p_itens: Json; p_mes: string }
        Returns: Json
      }
      abast_aprovar_comercial: {
        Args: {
          p_aprovado: boolean
          p_id: string
          p_itens_sugeridos: Json
          p_obs: string
        }
        Returns: Json
      }
      abast_atualizar_pedido: {
        Args: { p_id: string; p_status: string }
        Returns: Json
      }
      abast_baixas_reposicao: {
        Args: { p_status: string[] }
        Returns: {
          codigo_produto: string
          data_execucao: string
          id: string
          id_local: string
          quantidade: number
          status_fluxo: string
        }[]
      }
      abast_catalogo_materiais: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      abast_cd_ajustar: {
        Args: {
          p_acao: string
          p_classe?: string
          p_motivo: string
          p_sku: string
        }
        Returns: Json
      }
      abast_cd_desfazer_ajuste: { Args: { p_id: string }; Returns: undefined }
      abast_criar_pedido: {
        Args: { p_base: string; p_itens: Json; p_loja: string; p_obs: string }
        Returns: Json
      }
      abast_criar_transferencia: {
        Args: {
          p_base: string
          p_itens: Json
          p_loja: string
          p_loja_origem: string
          p_obs: string
        }
        Returns: Json
      }
      abast_decidir_diretor: {
        Args: { p_decisao: string; p_id: string; p_obs: string }
        Returns: Json
      }
      abast_desfazer_validacao: {
        Args: { p_id: string; p_motivo: string }
        Returns: undefined
      }
      abast_designar_signatario: {
        Args: { p_ativo?: boolean; p_funcao: string; p_user_id: string }
        Returns: Json
      }
      abast_editar_item_pedido: {
        Args: { p_item: string; p_motivo?: string; p_qtd: number }
        Returns: Json
      }
      abast_eh_signatario: {
        Args: { _funcao: string; _uid: string }
        Returns: boolean
      }
      abast_excluir_item_pedido: {
        Args: { p_item: string; p_motivo?: string }
        Returns: Json
      }
      abast_importar_classificacoes: {
        Args: { p_arquivo: string; p_itens: Json }
        Returns: Json
      }
      abast_papeis_validacao: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      abast_pedido_saldos: {
        Args: { p_ids?: string[] }
        Returns: {
          almox_origem: string
          estoque: number
          estoque_lido_em: string
          item_id: string
          pedido_id: string
          reservado_outros: number
          saldo_inicial: number
        }[]
      }
      abast_pode_operar_pedidos: { Args: { _uid: string }; Returns: boolean }
      abast_pode_ver_modulos: { Args: { _uid: string }; Returns: boolean }
      abast_registrar_disponibilidade: {
        Args: { p_data?: string }
        Returns: Json
      }
      abast_retornar_status: {
        Args: { p_id: string; p_status_atual: string }
        Returns: Json
      }
      abast_saldo_produtos: {
        Args: { p_pedido: string; p_skus: string[] }
        Returns: {
          almox_origem: string
          estoque: number
          reservado_outros: number
          saldo_inicial: number
          sku: string
        }[]
      }
      abast_solicitar_materiais: {
        Args: { p_itens: Json; p_loja: string; p_obs: string }
        Returns: Json
      }
      abast_testar_aprovacao_comercial: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      abast_testar_baixas_reposicao: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      abast_testar_insumos_pedido: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      abast_validar_cd: {
        Args: { p_competencia: string; p_observacao: string }
        Returns: Json
      }
      abast_validar_portfolio: {
        Args: {
          p_competencia: string
          p_loja: string
          p_observacao: string
          p_skus: string[]
        }
        Returns: Json
      }
      almoxarifados_permitidos: { Args: { _uid: string }; Returns: string[] }
      ativ__nome: { Args: { _uid: string }; Returns: string }
      ativ__saldo: { Args: { _alm: string; _sku: string }; Returns: number }
      ativ__sync_itinerarios: { Args: { p_evento: string }; Returns: undefined }
      ativ_aprovar: {
        Args: { p_aprovado: boolean; p_obs?: string; p_pedido: string }
        Returns: Json
      }
      ativ_cancelar_evento: {
        Args: { p_evento: string; p_motivo: string }
        Returns: undefined
      }
      ativ_cancelar_pedido: {
        Args: { p_motivo: string; p_pedido: string }
        Returns: undefined
      }
      ativ_catalogo_ajustar: {
        Args: {
          p_acao: string
          p_descricao?: string
          p_sku: string
          p_unidade?: string
        }
        Returns: undefined
      }
      ativ_criar_pedido: { Args: { p_evento: string }; Returns: string }
      ativ_definir_quantidade: {
        Args: {
          p_descricao?: string
          p_perfil: string
          p_qtd: number
          p_sku: string
          p_unidade?: string
        }
        Returns: undefined
      }
      ativ_eh_comercial: { Args: { _uid: string }; Returns: boolean }
      ativ_eh_gestor: { Args: { _uid: string }; Returns: boolean }
      ativ_enviar_aprovacao: { Args: { p_pedido: string }; Returns: undefined }
      ativ_importar_perfis: {
        Args: { p_arquivo: string; p_itens: Json }
        Returns: Json
      }
      ativ_marcar_enviado: { Args: { p_pedido: string }; Returns: undefined }
      ativ_meus_papeis: { Args: Record<PropertyKey, never>; Returns: Json }
      ativ_pode_cadastrar: { Args: { _uid: string }; Returns: boolean }
      ativ_pode_operar: { Args: { _uid: string }; Returns: boolean }
      ativ_registrar_conferencia: {
        Args: {
          p_evento: string
          p_itens: Json
          p_obs?: string
          p_tipo: string
        }
        Returns: Json
      }
      ativ_salvar_evento: { Args: { p: Json }; Returns: string }
      ativ_salvar_itens: {
        Args: { p_itens: Json; p_obs?: string; p_pedido: string }
        Returns: undefined
      }
      atlas_ajustar_sequencias: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      atlas_pode_conferir: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      atlas_resolver_por_baixa: { Args: { p_baixa: string }; Returns: number }
      atlas_sincronizar_transferencias_erp: {
        Args: { p_desde?: string }
        Returns: Json
      }
      atualizar_custos_contabeis: { Args: { p_linhas: Json }; Returns: Json }
      baixa_resolver_centro_custo: {
        Args: { centro_almox: string; centro_contexto: string; motivo: string }
        Returns: string
      }
      concluir_tarefas_assinatura: {
        Args: { p_fechamento: number; p_papel?: string }
        Returns: number
      }
      congelar_producao_consumo: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      encerrar_missao_sem_contagem: {
        Args: { _missao_id: string; _motivo: string }
        Returns: undefined
      }
      equipe_aprovada_para_leitura: { Args: { _uid: string }; Returns: boolean }
      executar_plano_contagem_ciclica: {
        Args: { _plano_id: string }
        Returns: Json
      }
      executar_planos_contagem_ciclica: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      fechamento_mensal_destaques: {
        Args: { data_fim: string; data_inicio: string }
        Returns: {
          data_evento: string
          modulo: string
          texto: string
          valor: number
        }[]
      }
      fechamento_mensal_resumo: {
        Args: { data_fim: string; data_inicio: string }
        Returns: {
          acoes_concluidas: number
          acoes_criadas: number
          acoes_em_aberto: number
          modulo: string
          ordem: number
          status_geral: string
          unidade_valor: string
          valor_ou_quantidade: number
        }[]
      }
      fechamento_pnl_shelf_life: {
        Args: { data_fim: string; data_inicio: string }
        Returns: {
          perda_estimada: number
          perda_real: number
          qtd_acoes_abertas: number
          qtd_baixas_vencimento: number
          qtd_concluidas: number
          roi_operacional: number
          saving_recuperado: number
          valor_recuperado: number
        }[]
      }
      fechamento_top10_baixas: {
        Args: { data_fim: string; data_inicio: string }
        Returns: {
          almoxarifado: string
          codigo_produto: string
          data_evento: string
          descricao: string
          lote: string
          motivo: string
          solicitante: string
          valor_total: number
        }[]
      }
      fechamento_top10_geral: {
        Args: { data_fim: string; data_inicio: string }
        Returns: {
          detalhe: string
          item: string
          modulo: string
          rnk: number
          unidade: string
          valor: number
        }[]
      }
      fechamento_top10_lote: {
        Args: { data_fim: string; data_inicio: string }
        Returns: {
          almoxarifado: string
          custo_acao: number
          descricao: string
          lote: string
          quantidade: number
          responsavel: string
          saving: number
          sku: string
          tipo_acao: string
        }[]
      }
      fechamento_top10_testes: {
        Args: { data_fim: string; data_inicio: string }
        Returns: {
          custo_operacional: number
          data_evento: string
          desc_material: string
          material: string
          numero_op: string
          quantidade: number
          unidade: string
        }[]
      }
      fefo_norm_sku: { Args: { _v: string }; Returns: string }
      get_my_role: {
        Args: Record<PropertyKey, never>
        Returns: Database["public"]["Enums"]["app_role"]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      imob_cadastrar_qtd: {
        Args: { p_item: string; p_qtd: number }
        Returns: undefined
      }
      imob_inventario_abrir: { Args: { p_nome: string }; Returns: string }
      imob_inventario_cancelar: { Args: { p_inv: string }; Returns: undefined }
      imob_inventario_contar: {
        Args: {
          p_inv: string
          p_item: string
          p_local?: string
          p_obs?: string
          p_qtd: number
        }
        Returns: undefined
      }
      imob_inventario_finalizar: { Args: { p_inv: string }; Returns: number }
      imob_movimentar: {
        Args: {
          p_documento?: string
          p_item: string
          p_motivo?: string
          p_qtd: number
          p_tipo: string
        }
        Returns: number
      }
      imob_nome_usuario: { Args: Record<PropertyKey, never>; Returns: string }
      inv_adicionar_manual: {
        Args: {
          p_codigo: string
          p_fase?: string
          p_identificado?: boolean
          p_inv: string
          p_lote: string
          p_qtd: number
        }
        Returns: string
      }
      inv_almox_atlas: { Args: { p_alm: string }; Returns: string }
      inv_apurar: { Args: { p_inv: string }; Returns: number }
      inv_concluir: {
        Args: { p_fase: string; p_inv: string }
        Returns: undefined
      }
      inv_definir_local: {
        Args: { p_item: string; p_local: string }
        Returns: undefined
      }
      inv_definir_posicoes: {
        Args: { p_item: string; p_posicoes: Json }
        Returns: undefined
      }
      inv_definir_validade: {
        Args: { p_item: string; p_validade: string }
        Returns: undefined
      }
      inv_excluir: { Args: { p_inv: string; p_motivo?: string }; Returns: Json }
      inv_final_item: {
        Args: {
          p_c1: number
          p_c2: number
          p_c3: number
          p_fat?: number
          p_sis: number
        }
        Returns: number
      }
      inv_final_proximo: {
        Args: { p_c1: number; p_c2: number; p_fat?: number; p_sis: number }
        Returns: number
      }
      inv_finalizar: {
        Args: { p_forcar?: boolean; p_inv: string; p_justificativa?: string }
        Returns: number
      }
      inv_gerar_lista: { Args: { p_inv: string }; Returns: number }
      inv_info_lotes: {
        Args: { p_fase: string; p_inv: string }
        Returns: {
          id: string
          tentativas: number
          validade: string
        }[]
      }
      inv_locais: {
        Args: { p_inv: string }
        Returns: {
          id: string
          local_fisico: string
        }[]
      }
      inv_minhas_duplas: { Args: { p_inv: string }; Returns: string[] }
      inv_minhas_tarefas: {
        Args: { p_fase: string; p_inv: string }
        Returns: {
          codigo_produto: string
          criado_por_mim: boolean
          descricao: string
          dupla: string
          grupo: string
          id: string
          identificado: boolean
          lote: string
          observacao: string
          origem_item: string
          qtd: number
          registrado_em: string
          sistema: number
          unidade: string
        }[]
      }
      inv_posicoes_extra: {
        Args: { p_inv: string }
        Returns: {
          id: string
          posicoes_extra: Json
        }[]
      }
      inv_progresso: {
        Args: { p_invs: string[] }
        Returns: {
          inventario_id: string
          lotes: number
          lotes_contados: number
          skus: number
          skus_contados: number
        }[]
      }
      inv_redistribuir: { Args: { p_inv: string }; Returns: number }
      inv_registrar: {
        Args: {
          p_fase: string
          p_identificado?: boolean
          p_item: string
          p_obs?: string
          p_qtd: number
        }
        Returns: string
      }
      inv_registrar_terceira: {
        Args: { p_item: string; p_obs?: string; p_qtd: number }
        Returns: number
      }
      inv_remover_manual: { Args: { p_item: string }; Returns: undefined }
      inv_responsaveis_formalizacao: {
        Args: { p_inv: string }
        Returns: {
          email: string
          nome: string
          origem: string
          papel: string
          papel_nome: string
          user_id: string
        }[]
      }
      inv_resumo_fluxo: { Args: { p_inv: string }; Returns: Json }
      inv_sinalizacao_lotes: {
        Args: { p_fase: string; p_inv: string }
        Returns: Json
      }
      inv_sou_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      inv_sou_gestor: { Args: Record<PropertyKey, never>; Returns: boolean }
      inv_status_sku: {
        Args: { p_codigo: string; p_fase: string; p_inv: string }
        Returns: string
      }
      is_gestor: { Args: { _user_id: string }; Returns: boolean }
      limpar_movimentacoes_erp: { Args: { p_pares: Json }; Returns: number }
      log_escolher_cotacao: {
        Args: { p_cotacao: string; p_justificativa?: string }
        Returns: string
      }
      log_meu_prestador: { Args: Record<PropertyKey, never>; Returns: string }
      log_origem_fabrica: { Args: Record<PropertyKey, never>; Returns: Json }
      log_sincronizar_envio: { Args: { p_ordem: string }; Returns: undefined }
      log_sou_parceiro: { Args: Record<PropertyKey, never>; Returns: boolean }
      notas_pendentes_aplicar: {
        Args: { p_linhas: Json; p_tipo: string }
        Returns: Json
      }
      pendencias_assinatura_inventario: {
        Args: Record<PropertyKey, never>
        Returns: {
          almoxarifado: string
          arquivo: string
          data_fechamento: string
          dias_aberto: number
          email: string
          fechamento_id: number
          nome: string
          origem_responsavel: string
          papel: string
          papel_nome: string
          total_divergentes: number
          total_itens: number
          user_id: string
          valor_divergente: number
        }[]
      }
      pode_contar_item_missao: {
        Args: { _item_missao_id: string; _uid: string }
        Returns: boolean
      }
      pode_na_matriz: {
        Args: { _acao: string; _rota: string; _uid: string }
        Returns: boolean
      }
      pode_separar_requisicoes: { Args: { _uid: string }; Returns: boolean }
      pode_ver_documento_baixa: {
        Args: { _path: string; _uid: string }
        Returns: boolean
      }
      pode_ver_requisicao_separacao: {
        Args: { _origem: string; _uid: string }
        Returns: boolean
      }
      pre_inventario_auditoria: { Args: { p_almox: string }; Returns: Json }
      pre_inventario_liberar: {
        Args: { p_id: string; p_obs?: string }
        Returns: {
          almoxarifado: string
          antecedencia_dias: number
          created_at: string
          criado_por: string | null
          data_inventario: string
          historico: NonNullable<Json>
          id: string
          liberacao_obs: string | null
          liberado_em: string | null
          liberado_nome: string | null
          liberado_por: string | null
          observacao: string | null
          pendencias_na_liberacao: Json | null
          responsavel_id: string | null
          responsavel_nome: string | null
          status: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "inventarios_agendados"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      pre_inventario_pendencias: {
        Args: { p_almox: string }
        Returns: {
          quantidade: number
          rota: string
          rotulo: string
          tipo: string
          valor: number
        }[]
      }
      pre_inventario_reabrir: {
        Args: { p_id: string; p_motivo: string }
        Returns: {
          almoxarifado: string
          antecedencia_dias: number
          created_at: string
          criado_por: string | null
          data_inventario: string
          historico: NonNullable<Json>
          id: string
          liberacao_obs: string | null
          liberado_em: string | null
          liberado_nome: string | null
          liberado_por: string | null
          observacao: string | null
          pendencias_na_liberacao: Json | null
          responsavel_id: string | null
          responsavel_nome: string | null
          status: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "inventarios_agendados"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      processar_fefo: {
        Args: { _data?: string }
        Returns: {
          dia: string
          processados: number
          quebras: number
        }[]
      }
      proximo_numero_req_op: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      recalcular_classificacao_abc: {
        Args: { p_periodo_dias?: number }
        Returns: undefined
      }
      registrar_conferencia_movimentados: {
        Args: {
          p_almox: string
          p_data: string
          p_itens: Json
          p_observacao?: string
        }
        Returns: Json
      }
      separar_requisicao: {
        Args: { _itens: Json; _requisicao_id: string }
        Returns: string
      }
      sincronizar_tarefas_assinatura: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      usuario_aprovado: { Args: { _uid: string }; Returns: boolean }
      wms_aplicar_inventario: { Args: { p_inv: string }; Returns: Json }
      wms_cadastrar_endereco: {
        Args: {
          p_almox: string
          p_codigo: string
          p_descricao?: string
          p_tipo?: string
        }
        Returns: Json
      }
      wms_carregar_inventario: { Args: { p_inv: string }; Returns: Json }
      wms_definir_posicoes_lote: {
        Args: {
          p_almox: string
          p_codigo: string
          p_descricao?: string
          p_lote: string
          p_posicoes: Json
          p_referencia?: string
        }
        Returns: Json
      }
      wms_endereco_sugerido: {
        Args: { p_almox: string; p_codigo: string; p_lote: string }
        Returns: string
      }
      wms_marcar_multiposicao: {
        Args: {
          p_almox: string
          p_ativo: boolean
          p_codigo: string
          p_lote: string
        }
        Returns: undefined
      }
      wms_movimentar: {
        Args: {
          p_descricao?: string
          p_destino: string
          p_lote: string
          p_obs?: string
          p_origem: string
          p_produto: string
          p_qtd: number
          p_referencia?: string
          p_tipo: string
          p_unidade?: string
        }
        Returns: number
      }
      wms_normalizar_local: { Args: { p: string }; Returns: string }
      wms_pode_movimentar: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      wms_posicoes: {
        Args: { p_almox: string; p_codigos?: string[] }
        Returns: {
          codigo_produto: string
          endereco: string
          lote: string
          quantidade: number
        }[]
      }
      wms_preencher_inventario: { Args: { p_inv: string }; Returns: number }
      wms_recompor_posicoes: {
        Args: { p_almox?: string; p_aplicar?: boolean }
        Returns: Json
      }
      wms_registrar_contagem: {
        Args: {
          p_almox: string
          p_codigo: string
          p_descricao?: string
          p_endereco: string
          p_lote: string
          p_qtd: number
          p_referencia?: string
        }
        Returns: string
      }
      wms_sincronizar_locais: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      wms_tipo_por_codigo: { Args: { c: string }; Returns: string }
    }
    Enums: {
      app_role:
        | "ADMINISTRADOR"
        | "INVENTARIANTE"
        | "CONSULTA"
        | "GERENTE"
        | "AUDITOR"
        | "COORDENADOR_CONTROLE"
        | "VENDEDOR"
        | "OPERADOR_ESTOQUE"
        | "DIRETOR_OPERACOES"
        | "COORDENADOR_FINANCEIRO"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: [
        "ADMINISTRADOR",
        "INVENTARIANTE",
        "CONSULTA",
        "GERENTE",
        "AUDITOR",
        "COORDENADOR_CONTROLE",
        "VENDEDOR",
        "OPERADOR_ESTOQUE",
        "DIRETOR_OPERACOES",
        "COORDENADOR_FINANCEIRO",
      ],
    },
  },
} as const
