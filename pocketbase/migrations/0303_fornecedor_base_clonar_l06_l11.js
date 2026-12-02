// 0303 — FORNECEDORES-BASE: clonar a base da L06 (cmgrvzs3knq4jfg) para a L11 (wluuao2jw3ilwbn).
// Copiar, não mover: a base da L06 permanece intacta (19 registros).
// Idempotente: se já existir registro na L11 com o mesmo nome (ex. 'Pão de Sal'),
// atualiza os campos com os valores da L06 em vez de duplicar (índice único loja+nome).
migrate(
  (app) => {
    const L06 = 'cmgrvzs3knq4jfg'
    const L11 = 'wluuao2jw3ilwbn'
    const col = app.findCollectionByNameOrId('fornecedor_base')

    const origem = app.findRecordsByFilter(
      col.id,
      'loja_atuante_id = {:L06} && ativo = true',
      'nome',
      500,
      0,
      { L06: L06 },
    )

    let criados = 0
    let atualizados = 0

    for (let i = 0; i < origem.length; i++) {
      const f = origem[i]
      const nome = f.getString('nome')

      const existentes = app.findRecordsByFilter(
        col.id,
        'loja_atuante_id = {:L11} && nome = {:nome}',
        'nome',
        2,
        0,
        { L11: L11, nome: nome },
      )

      if (existentes.length > 0) {
        // Já existe na L11: atualiza os campos com os valores da L06 (não duplica).
        const r = existentes[0]
        let mudou = false
        const campos = ['contato', 'telefone', 'documento', 'chave_pix', 'observacao']
        for (let c = 0; c < campos.length; c++) {
          const novo = f.getString(campos[c])
          if (r.getString(campos[c]) !== novo) {
            r.set(campos[c], novo)
            mudou = true
          }
        }
        const novoValor = f.getFloat('valor_referencia')
        if (r.getFloat('valor_referencia') !== novoValor) {
          r.set('valor_referencia', novoValor)
          mudou = true
        }
        if (r.getBool('ativo') !== true) {
          r.set('ativo', true)
          mudou = true
        }
        if (mudou) {
          app.save(r)
          atualizados++
        }
      } else {
        // Não existe na L11: cria cópia fiel do registro da L06.
        const novo = new Record(col)
        novo.set('loja_atuante_id', L11)
        novo.set('nome', nome)
        novo.set('contato', f.getString('contato'))
        novo.set('telefone', f.getString('telefone'))
        novo.set('documento', f.getString('documento'))
        novo.set('chave_pix', f.getString('chave_pix'))
        novo.set('valor_referencia', f.getFloat('valor_referencia'))
        novo.set('observacao', f.getString('observacao'))
        novo.set('ativo', f.getBool('ativo'))
        app.save(novo)
        criados++
      }
    }

    console.log(
      '[0303] fornecedor_base L06 -> L11: criados=' + criados + ', atualizados=' + atualizados,
    )
  },
  (app) => {
    // down: remove os clones criados na L11 cujos nomes existem na base da L06,
    // preservando registros que já existiam na L11 antes (nada a reverter de dados alterados).
    const L06 = 'cmgrvzs3knq4jfg'
    const L11 = 'wluuao2jw3ilwbn'
    const col = app.findCollectionByNameOrId('fornecedor_base')

    const origem = app.findRecordsByFilter(col.id, 'loja_atuante_id = {:L06}', 'nome', 500, 0, {
      L06: L06,
    })

    for (let i = 0; i < origem.length; i++) {
      const clones = app.findRecordsByFilter(
        col.id,
        'loja_atuante_id = {:L11} && nome = {:nome}',
        'nome',
        10,
        0,
        { L11: L11, nome: origem[i].getString('nome') },
      )
      for (let j = 0; j < clones.length; j++) {
        app.delete(clones[j])
      }
    }
  },
)
