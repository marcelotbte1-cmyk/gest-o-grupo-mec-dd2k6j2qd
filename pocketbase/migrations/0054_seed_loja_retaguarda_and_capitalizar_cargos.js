/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // 1. Garantir que a Loja "Retaguarda" (código RET) exista na coleção lojas
    try {
      const lojasCol = app.findCollectionByNameOrId('lojas')
      let lojaRet
      try {
        lojaRet = app.findFirstRecordByData('lojas', 'codigo', 'RET')
      } catch (_) {
        // Obter uma empresa padrão para o campo obrigatório empresa_id
        let primeiraEmpresaId = null
        try {
          const empresas = app.findRecordsByFilter('empresas', '1 = 1', 'razao_social', 1, 0)
          if (empresas.length > 0) {
            primeiraEmpresaId = empresas[0].id
          }
        } catch (_) {}

        lojaRet = new Record(lojasCol)
        lojaRet.set('codigo', 'RET')
        lojaRet.set('nome', 'Retaguarda')
        lojaRet.set('segmento', 'Doceria e Cafeteria')
        lojaRet.set('local_tipo', 'Loja de Rua')
        lojaRet.set('cidade', 'Taubaté/SP')
        lojaRet.set('gerente', 'Administrativo')
        lojaRet.set('responsavel_fechamento', 'Funcionário')
        lojaRet.set('qtd_caixas', 0)
        lojaRet.set('percentual_gis', 0)
        lojaRet.set('modulo_telemetria', false)
        lojaRet.set('modulo_fornecedor', false)
        lojaRet.set('token_admissao', 'retaguarda')
        if (primeiraEmpresaId) {
          lojaRet.set('empresa_id', primeiraEmpresaId)
        }
        app.save(lojaRet)
        console.log('Loja Retaguarda (RET) criada com sucesso.')
      }
    } catch (err) {
      console.log('Erro ao garantir registro de loja Retaguarda:', err)
    }

    // 2. Capitalizar cargos existentes no banco de dados (ex: "ADMINISTRATIVO" -> "Administrativo", "AUX DE COZINHA" -> "Aux de Cozinha")
    try {
      const CONECTIVOS = ['de', 'da', 'do', 'dos', 'das', 'e']
      const capitalizar = (str) => {
        if (!str) return ''
        const palavras = str.trim().split(/\s+/)
        return palavras
          .map((palavra, idx) => {
            const lower = palavra.toLowerCase()
            if (idx > 0 && CONECTIVOS.includes(lower)) return lower
            if (/^[0-9]+$/.test(palavra)) return palavra
            if (palavra.includes('.') && palavra.length <= 4) return palavra.toUpperCase()
            if (lower.includes('-')) {
              return lower
                .split('-')
                .map((sub, sIdx) => {
                  if (sIdx > 0 && CONECTIVOS.includes(sub)) return sub
                  return sub.charAt(0).toUpperCase() + sub.slice(1)
                })
                .join('-')
            }
            if (lower.includes('/')) {
              return lower
                .split('/')
                .map((sub, sIdx) => {
                  if (sIdx > 0 && CONECTIVOS.includes(sub)) return sub
                  return sub.charAt(0).toUpperCase() + sub.slice(1)
                })
                .join('/')
            }
            return lower.charAt(0).toUpperCase() + lower.slice(1)
          })
          .join(' ')
      }

      const todosCargos = app.findRecordsByFilter('cargos', '1 = 1', 'nome', 500, 0)
      for (let i = 0; i < todosCargos.length; i++) {
        const c = todosCargos[i]
        const nomeAtual = c.getString('nome')
        const nomeCap = capitalizar(nomeAtual)
        if (nomeCap && nomeCap !== nomeAtual) {
          try {
            c.set('nome', nomeCap)
            app.save(c)
          } catch (e) {
            console.log(`Não foi possível renomear cargo ${nomeAtual} para ${nomeCap}:`, e)
          }
        }
      }
    } catch (errCargos) {
      console.log('Erro ao atualizar capitalização de cargos existentes:', errCargos)
    }
  },
  (app) => {
    // down migration
    try {
      const lojaRet = app.findFirstRecordByData('lojas', 'codigo', 'RET')
      if (lojaRet) app.delete(lojaRet)
    } catch (_) {}
  },
)
