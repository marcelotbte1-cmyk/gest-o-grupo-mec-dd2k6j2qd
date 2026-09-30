/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // 1. Deduplicar ferias_periodos: agrupar por colaborador_id + inicio_aquisitivo + fim_aquisitivo
    // Manter o registro mais antigo (created) e excluir os duplicados.
    // Antes de excluir, se houver registros em ferias_eventos apontando para os duplicados,
    // reapontá-los para o período sobrevivente (ou remover órfãos se já duplicados).

    const periodos = app.findRecordsByFilter('ferias_periodos', '1=1', 'created', 5000, 0)

    // Chave de agrupamento: `${colaborador_id}|${inicio_aquisitivo}|${fim_aquisitivo}`
    const grupos = new Map()
    for (const p of periodos) {
      const colabId = p.getString('colaborador_id')
      const ini = (p.getString('inicio_aquisitivo') || '').substring(0, 10)
      const fim = (p.getString('fim_aquisitivo') || '').substring(0, 10)
      const chave = `${colabId}|${ini}|${fim}`

      if (!grupos.has(chave)) {
        grupos.set(chave, [])
      }
      grupos.get(chave).push(p)
    }

    let registrosExcluidos = 0
    const colaboradoresAfetadosSet = new Set()

    grupos.forEach((lista, chave) => {
      if (lista.length <= 1) return

      // O primeiro da lista ordenada por created ASC é o mais antigo (sobrevivente)
      const sobrevivente = lista[0]
      const duplicados = lista.slice(1)
      const colabId = sobrevivente.getString('colaborador_id')

      colaboradoresAfetadosSet.add(colabId)

      for (const dup of duplicados) {
        const dupId = dup.id

        // 1.1 Se houver ferias_eventos apontando para o dupId, reapontar ou limpar
        if (app.hasTable('ferias_eventos')) {
          try {
            const evs = app.findRecordsByFilter(
              'ferias_eventos',
              `periodo_id = '${dupId}'`,
              'created',
              100,
              0,
            )
            for (const ev of evs) {
              ev.set('periodo_id', sobrevivente.id)
              app.save(ev)
            }
          } catch (errEv) {
            console.log(`Erro ao reapontar eventos do período ${dupId}:`, errEv)
          }
        }

        // 1.2 Preservar dados de gozo (periodo1/2/3, abono) no sobrevivente se o duplicado tiver dados e o sobrevivente não
        let alterouSobrevivente = false
        if (!sobrevivente.getString('periodo1_inicio') && dup.getString('periodo1_inicio')) {
          sobrevivente.set('periodo1_inicio', dup.getString('periodo1_inicio'))
          sobrevivente.set('periodo1_fim', dup.getString('periodo1_fim'))
          sobrevivente.set('periodo1_dias', dup.getInt('periodo1_dias'))
          alterouSobrevivente = true
        }
        if (!sobrevivente.getString('periodo2_inicio') && dup.getString('periodo2_inicio')) {
          sobrevivente.set('periodo2_inicio', dup.getString('periodo2_inicio'))
          sobrevivente.set('periodo2_fim', dup.getString('periodo2_fim'))
          sobrevivente.set('periodo2_dias', dup.getInt('periodo2_dias'))
          alterouSobrevivente = true
        }
        if (!sobrevivente.getString('periodo3_inicio') && dup.getString('periodo3_inicio')) {
          sobrevivente.set('periodo3_inicio', dup.getString('periodo3_inicio'))
          sobrevivente.set('periodo3_fim', dup.getString('periodo3_fim'))
          sobrevivente.set('periodo3_dias', dup.getInt('periodo3_dias'))
          alterouSobrevivente = true
        }
        if (
          dup.getInt('abono_pecuniario_dias') > 0 &&
          sobrevivente.getInt('abono_pecuniario_dias') === 0
        ) {
          sobrevivente.set('abono_pecuniario_dias', dup.getInt('abono_pecuniario_dias'))
          sobrevivente.set('abono_pecuniario_data', dup.getString('abono_pecuniario_data'))
          sobrevivente.set('abono_pecuniario_obs', dup.getString('abono_pecuniario_obs'))
          alterouSobrevivente = true
        }

        if (alterouSobrevivente) {
          app.save(sobrevivente)
        }

        // 1.3 Excluir o registro duplicado
        app.delete(dup)
        registrosExcluidos++
      }
    })

    console.log(
      `[MIGRATION 0081] Deduplicação concluída: ${registrosExcluidos} registros excluídos em ferias_periodos. Total de ${colaboradoresAfetadosSet.size} colaboradores afetados.`,
    )
  },
  (app) => {
    // Reversão limpa
  },
)
