migrate(
  (app) => {
    // Backfill (Parte 2 do menu por perfil de loja):
    // marca visualizar=true nos 7 módulos do menu de loja/gerente para TODOS
    // os perfis de loja/gerente já existentes na matriz de permissões.
    // Perfis de escritório (Admin, Financeiro, RH, customizados) NÃO são tocados.
    // Idempotente: sem o registro de parâmetros ou sem perfis de loja, é no-op.
    try {
      const param = app.findFirstRecordByFilter(
        'parametros_rh',
        "chave = 'permissoes_granulares_config'",
      )
      if (!param) {
        console.log('[MIGRATION 0223] permissoes_granulares_config ausente — nada a fazer')
        return
      }

      const valStr = param.get('valor') || ''
      if (!valStr) {
        console.log('[MIGRATION 0223] valor vazio em permissoes_granulares_config — nada a fazer')
        return
      }

      const config = JSON.parse(valStr)

      // Mesmos 7 módulos do gate do menu em Layout.tsx e dos checkboxes do
      // editor de perfis (MODULOS_MENU_LOJA em AdminUsuarios.tsx)
      const MODULOS_MENU_LOJA = [
        'fechamentos',
        'historico_fechamentos',
        'caixinha',
        'metas',
        'ponto',
        'holerites',
        'manutencao',
      ]

      // Só perfis de loja/gerente: chaves normalizadas exatas (perfis
      // customizados/de escritório ficam de fora por não baterem a lista)
      const PERFIS_LOJA = ['Gerente de Loja', 'Gerente', 'Loja', 'Funcionário', 'Funcionario']

      let perfisTocados = 0
      for (const perfil of PERFIS_LOJA) {
        const linha = config[perfil]
        if (!linha || typeof linha !== 'object') continue
        for (const modulo of MODULOS_MENU_LOJA) {
          const atual = linha[modulo]
          if (!atual || typeof atual !== 'object') {
            linha[modulo] = { visualizar: true, criar: false, editar: false, excluir: false }
          } else if (atual.visualizar !== true) {
            linha[modulo] = { ...atual, visualizar: true }
          }
        }
        perfisTocados++
      }

      if (perfisTocados === 0) {
        console.log('[MIGRATION 0223] nenhum perfil de loja na matriz — nada a fazer')
        return
      }

      param.set('valor', JSON.stringify(config))
      app.save(param)
      console.log(`[MIGRATION 0223] backfill aplicado em ${perfisTocados} perfil(is) de loja`)
    } catch (err) {
      console.warn('[MIGRATION 0223] Erro no backfill de permissoes_granulares_config:', err)
    }
  },
  (app) => {},
)
