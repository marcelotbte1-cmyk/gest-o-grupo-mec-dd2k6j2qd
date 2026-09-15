/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // 1. Ampliar ferias_periodos com os campos dos 3 períodos e abono de dias
    const perCol = app.findCollectionByNameOrId('ferias_periodos')
    if (perCol) {
      const helperAdd = (nome, Tipo, opts = {}) => {
        let has = false
        try {
          perCol.fields.getByName(nome)
          has = true
        } catch (_) {
          has = false
        }
        if (!has) {
          perCol.fields.add(new Tipo({ name: nome, required: false, ...opts }))
        }
      }

      helperAdd('periodo1_inicio', DateField)
      helperAdd('periodo1_fim', DateField)
      helperAdd('periodo1_dias', NumberField)
      helperAdd('periodo2_inicio', DateField)
      helperAdd('periodo2_fim', DateField)
      helperAdd('periodo2_dias', NumberField)
      helperAdd('periodo3_inicio', DateField)
      helperAdd('periodo3_fim', DateField)
      helperAdd('periodo3_dias', NumberField)
      helperAdd('abono_pecuniario_dias', NumberField)
      helperAdd('abono_pecuniario_data', DateField)
      helperAdd('abono_pecuniario_obs', TextField)
      helperAdd('saldo_restante', NumberField)
      helperAdd('necessita_revisao_manual', BoolField)
      helperAdd('historico_migracao', TextField)

      app.save(perCol)
    }

    // 2. rh_modelos_documentos: adicionar tipo_documento_id (relação com rh_tipos_documentos) e permitir categoria flexível
    const modelosCol = app.findCollectionByNameOrId('rh_modelos_documentos')
    const tiposDocsCol = app.findCollectionByNameOrId('rh_tipos_documentos')
    if (modelosCol && tiposDocsCol) {
      let hasTipoId = false
      try {
        modelosCol.fields.getByName('tipo_documento_id')
        hasTipoId = true
      } catch (_) {
        hasTipoId = false
      }

      if (!hasTipoId) {
        modelosCol.fields.add(
          new RelationField({
            name: 'tipo_documento_id',
            collectionId: tiposDocsCol.id,
            maxSelect: 1,
            required: false,
            cascadeDelete: false,
          }),
        )
      }

      try {
        const catField = modelosCol.fields.getByName('categoria')
        if (catField) {
          catField.required = false
        }
      } catch (_) {}

      app.save(modelosCol)
    }

    // 3. documentos_colaborador: adicionar tipo_documento_id (relação com rh_tipos_documentos)
    const docsCol = app.findCollectionByNameOrId('documentos_colaborador')
    if (docsCol && tiposDocsCol) {
      let hasTipoId = false
      try {
        docsCol.fields.getByName('tipo_documento_id')
        hasTipoId = true
      } catch (_) {
        hasTipoId = false
      }

      if (!hasTipoId) {
        docsCol.fields.add(
          new RelationField({
            name: 'tipo_documento_id',
            collectionId: tiposDocsCol.id,
            maxSelect: 1,
            required: false,
            cascadeDelete: false,
          }),
        )
      }

      try {
        const tipoField = docsCol.fields.getByName('tipo')
        if (tipoField) {
          tipoField.required = false
        }
      } catch (_) {}

      app.save(docsCol)
    }

    // 4. Migração de dados existentes em ferias_eventos para ferias_periodos
    if (app.hasTable('ferias_eventos') && perCol) {
      try {
        const eventos = app.findRecordsByFilter('ferias_eventos', '1=1', '-created', 1000, 0)
        for (const ev of eventos) {
          const periodoId = ev.getString('periodo_id')
          if (!periodoId) continue

          try {
            const per = app.findRecordById('ferias_periodos', periodoId)
            let alterou = false

            const dataIni = ev.getString('inicio_realizado') || ev.getString('inicio_planejado')
            const dataFim = ev.getString('fim_realizado') || ev.getString('fim_planejado')
            const dias = ev.getInt('dias_realizados') || ev.getInt('dias_planejados') || 0
            const abono = ev.getInt('venda_abono_dias') || 0

            if (!per.getString('periodo1_inicio') && dataIni) {
              per.set('periodo1_inicio', dataIni)
              if (dataFim) per.set('periodo1_fim', dataFim)
              if (dias > 0) per.set('periodo1_dias', dias)
              alterou = true
            } else if (!per.getString('periodo2_inicio') && dataIni) {
              per.set('periodo2_inicio', dataIni)
              if (dataFim) per.set('periodo2_fim', dataFim)
              if (dias > 0) per.set('periodo2_dias', dias)
              alterou = true
            } else if (!per.getString('periodo3_inicio') && dataIni) {
              per.set('periodo3_inicio', dataIni)
              if (dataFim) per.set('periodo3_fim', dataFim)
              if (dias > 0) per.set('periodo3_dias', dias)
              alterou = true
            } else if (dataIni) {
              per.set('necessita_revisao_manual', true)
              per.set(
                'historico_migracao',
                `Evento adicional preservado: ${dataIni} a ${dataFim} (${dias}d)`,
              )
              alterou = true
            }

            if (abono > 0 && !per.getInt('abono_pecuniario_dias')) {
              per.set('abono_pecuniario_dias', abono)
              alterou = true
            }

            const diasDireito = per.getInt('dias_direito') || 30
            const p1 = per.getInt('periodo1_dias') || 0
            const p2 = per.getInt('periodo2_dias') || 0
            const p3 = per.getInt('periodo3_dias') || 0
            const ab = per.getInt('abono_pecuniario_dias') || 0
            const saldo = diasDireito - p1 - p2 - p3 - ab
            per.set('saldo_restante', saldo)

            if (alterou) {
              app.save(per)
            }
          } catch (errPer) {
            console.log('Aviso ao migrar período individual:', errPer)
          }
        }
      } catch (errEv) {
        console.log('Aviso ao consultar ferias_eventos:', errEv)
      }
    }

    // 5. Vincular modelos de documentos existentes aos rh_tipos_documentos
    if (tiposDocsCol && modelosCol) {
      try {
        const tipos = app.findRecordsByFilter('rh_tipos_documentos', '1=1', 'nome', 500, 0)
        const modelos = app.findRecordsByFilter('rh_modelos_documentos', '1=1', 'nome', 500, 0)

        for (const m of modelos) {
          if (!m.getString('tipo_documento_id')) {
            const cat = m.getString('categoria') || ''
            const nomeMod = m.getString('nome') || ''
            let tipoMatch = tipos.find((t) => {
              const tNome = t.getString('nome').toLowerCase()
              return (
                (cat && cat.toLowerCase().includes(tNome)) ||
                (nomeMod && nomeMod.toLowerCase().includes(tNome)) ||
                (tNome.includes('contrato') && cat.includes('Contrato')) ||
                (tNome.includes('advertência') && cat.includes('Advertência')) ||
                (tNome.includes('suspensão') && cat.includes('Suspensão')) ||
                (tNome.includes('regulamento') &&
                  (nomeMod.toLowerCase().includes('regulamento') ||
                    cat.toLowerCase().includes('Regulamento')))
              )
            })

            if (!tipoMatch && tipos.length > 0) {
              tipoMatch =
                tipos.find((t) => t.getString('nome').toLowerCase() === 'outro') || tipos[0]
            }

            if (tipoMatch) {
              m.set('tipo_documento_id', tipoMatch.id)
              app.save(m)
            }
          }
        }
      } catch (errMod) {
        console.log('Aviso ao mapear tipo_documento em modelos:', errMod)
      }
    }

    // 6. Vincular documentos_colaborador existentes ao tipo_documento_id
    if (tiposDocsCol && docsCol) {
      try {
        const tipos = app.findRecordsByFilter('rh_tipos_documentos', '1=1', 'nome', 500, 0)
        const docs = app.findRecordsByFilter('documentos_colaborador', '1=1', 'created', 1000, 0)

        for (const d of docs) {
          if (!d.getString('tipo_documento_id')) {
            const tipoStr = d.getString('tipo') || ''
            const desc = d.getString('descricao') || ''
            let tipoMatch = tipos.find((t) => {
              const tNome = t.getString('nome').toLowerCase()
              return (
                (tipoStr && tNome === tipoStr.toLowerCase()) ||
                (desc && desc.toLowerCase().includes(tNome))
              )
            })

            if (!tipoMatch && tipos.length > 0) {
              tipoMatch =
                tipos.find((t) => t.getString('nome').toLowerCase() === 'outro') || tipos[0]
            }

            if (tipoMatch) {
              d.set('tipo_documento_id', tipoMatch.id)
              app.save(d)
            }
          }
        }
      } catch (errDocs) {
        console.log('Aviso ao mapear tipo_documento em documentos_colaborador:', errDocs)
      }
    }
  },
  (app) => {
    // Reversão segura
  },
)
