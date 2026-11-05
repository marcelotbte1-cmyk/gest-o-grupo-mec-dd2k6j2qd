migrate(
  (app) => {
    // Campos novos em 'configuracoes_loja' para a proposta de pesos por dia
    // com base no realizado de 2025 (alinhamento posicional de dia da semana).
    //
    // Regra de negócio:
    // 1. 'pesos_diarios_propostos' — mapa data 'YYYY-MM-DD' → peso (venda de 2025 do
    //    dia posicionalmente equivalente), gravado ao aplicar a proposta na loja.
    // 2. 'pesos_diarios_competencia' — competência ('YYYY-MM') à qual o mapa se refere.
    // 3. 'pesos_diarios_fator' — fator de crescimento uniforme aplicado na geracao
    //    da distribuição diária (meta mensal vigente ÷ soma das vendas 2025 do mês).
    // 4. 'pesos_diarios_gravado_em' — data/hora da última aplicação (texto ISO).
    // 5. 'pesos_diarios_aplicado_por' — id do usuário que aplicou (auditoria simples).

    const col = app.findCollectionByNameOrId('configuracoes_loja')

    const adicionarCampo = (nome, tipo) => {
      const existe = col.fields.find((f) => f.name === nome)
      if (existe) return
      col.fields.add(
        new Field({
          type: tipo,
          name: nome,
          ...(tipo === 'text' ? {} : {}),
        }),
      )
    }

    adicionarCampo('pesos_diarios_propostos', 'json')
    adicionarCampo('pesos_diarios_competencia', 'text')
    adicionarCampo('pesos_diarios_fator', 'number')
    adicionarCampo('pesos_diarios_gravado_em', 'text')
    adicionarCampo('pesos_diarios_aplicado_por', 'text')

    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('configuracoes_loja')
    const nomes = [
      'pesos_diarios_propostos',
      'pesos_diarios_competencia',
      'pesos_diarios_fator',
      'pesos_diarios_gravado_em',
      'pesos_diarios_aplicado_por',
    ]
    for (const n of nomes) {
      const f = col.fields.find((x) => x.name === n)
      if (f) col.fields.removeByName(n)
    }
    app.save(col)
  },
)
