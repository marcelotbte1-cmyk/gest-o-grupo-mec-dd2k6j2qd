migrate(
  (app) => {
    try {
      const record = app.findRecordById('ferias_periodos', 'p7iflwsxw0hdxp7')
      if (record) {
        record.set('periodo1_inicio', '2027-08-01 00:00:00.000Z')
        record.set('periodo1_fim', '2027-08-15 00:00:00.000Z')
        record.set('periodo1_dias', 15)
        record.set('periodo2_inicio', '2027-12-10 00:00:00.000Z')
        record.set('periodo2_fim', '2027-12-19 00:00:00.000Z')
        record.set('periodo2_dias', 10)
        record.set('periodo3_inicio', '')
        record.set('periodo3_fim', '')
        record.set('periodo3_dias', 0)
        record.set('abono_pecuniario_dias', 5)
        record.set('abono_pecuniario_data', '2027-08-01 00:00:00.000Z')
        record.set('abono_pecuniario_obs', 'Abono pecuniário 5 dias testado')
        record.set('saldo_restante', 0)
        app.save(record)
      }
    } catch (e) {
      // Ignora erro se registro não existir
    }
  },
  (app) => {},
)
