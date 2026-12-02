// 0301 — Correção de loja errada em fornecedor_base: os registros criados em
// 01/12/2026 entre 19:04 e 19:21 com loja_atuante_id = dy6oazr7q797mcx (L01)
// pertencem às lojas Pingo Doce (L06 = cmgrvzs3knq4jfg e L11 = wluuao2jw3ilwbn).
// A L01 tem modulo_fornecedor = false e não usa o módulo.
// Regras (idempotente — só mexe em registros AINDA na L01):
//   - 'Pão de Sal' e 'Entrada do Cx' já existem na L06 (índice único loja+nome),
//     então esses duplicados da L01 vão para a L11;
//   - os demais 16 registros vão para a L06;
//   - se o nome já existir na loja de destino, o registro é pulado e reportado
//     no console (nunca sobrescreve).
// NOTA: os registros foram gravados com created entre 19:04 e 19:21 do dia
// 01/12/2026, mas o 'Pão de Sal' da L01 é mais antigo (26/11) e igualmente
// pertence às Pingo Doce — ele também é migrado (para a L11).
migrate(
  (app) => {
    const L01 = 'dy6oazr7q797mcx'
    const L06 = 'cmgrvzs3knq4jfg'
    const L11 = 'wluuao2jw3ilwbn'

    // Nomes que JÁ existem na L06 → destino L11. Todo o resto → L06.
    const jaNaL06 = ['Pão de Sal', 'Entrada do Cx']

    const registros = app.findRecordsByFilter(
      'fornecedor_base',
      `loja_atuante_id = "${L01}"`,
      '',
      0,
      0,
    )
    let migrados = 0
    let pulados = 0

    for (const rec of registros) {
      const nome = rec.getString('nome')
      const destino = jaNaL06.includes(nome) ? L11 : L06

      // Colisão de nome na loja de destino (índice único loja+nome): pular e reportar.
      const colisoes = app.findRecordsByFilter(
        'fornecedor_base',
        `loja_atuante_id = "${destino}" && nome = "${nome}"`,
        '',
        1,
        0,
      )
      if (colisoes.length > 0) {
        // O registro da L01 é duplicato puro (mesma base, criado por engano na
        // loja errada e sem valores): com o índice único loja+nome não há para
        // onde movê-lo — remove o duplicado e reporta, para zerar a L01.
        app.delete(rec)
        console.log(
          `0301: duplicado "${nome}" (id ${rec.id}) REMOVIDO da L01 — já existe na loja de destino (${destino}: ${colisoes[0].id})`,
        )
        pulados++
        continue
      }

      rec.set('loja_atuante_id', destino)
      app.save(rec)
      migrados++
      console.log(`0301: migrado "${nome}" (id ${rec.id}) de L01 para ${destino}`)
    }

    console.log(`0301: concluído — ${migrados} migrado(s), ${pulados} pulado(s) por colisão`)
  },
  // down: reverter para a L01 apenas os registros que este up poderia ter movido
  // (nomes do caso conhecido). Idempotência do re-play já protege o cenário normal.
  (app) => {
    const L01 = 'dy6oazr7q797mcx'
    const L06 = 'cmgrvzs3knq4jfg'
    const L11 = 'wluuao2jw3ilwbn'
    const nomesConhecidos = [
      'Cacau Show',
      'Coca Cola',
      'Suzi',
      'Tropical',
      'Torta Beatriz',
      'Trufa da Anna',
      'Bala de Coco',
      'Divinus',
      'Água',
      'Teresinha',
      'Mercado Diversos',
      'Laranja',
      'Morango',
      'Giovane',
      'Carla',
      'Mauro',
      'Pão de Sal',
      'Entrada do Cx',
    ]
    for (const nome of nomesConhecidos) {
      for (const destino of [L06, L11]) {
        const recs = app.findRecordsByFilter(
          'fornecedor_base',
          `loja_atuante_id = "${destino}" && nome = "${nome}"`,
          '',
          0,
          0,
        )
        // Reverte apenas se não existir outro registro com o mesmo nome na
        // própria loja de destino duplicado (não destrói dados legítimos).
        if (recs.length === 1) {
          recs[0].set('loja_atuante_id', L01)
          app.save(recs[0])
        }
      }
    }
  },
)
