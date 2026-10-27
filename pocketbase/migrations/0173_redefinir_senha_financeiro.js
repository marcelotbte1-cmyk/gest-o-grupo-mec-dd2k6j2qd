migrate(
  (app) => {
    // Redefine a senha provisória do usuário financeiro@grupomec.com.br
    const finUser = app.findFirstRecordByData(
      '_pb_users_auth_',
      'email',
      'financeiro@grupomec.com.br',
    )
    if (finUser) {
      finUser.setPassword('MecFinanceiro2026!')
      app.save(finUser)

      // Registrar auditoria
      try {
        const auditoriaCol = app.findCollectionByNameOrId('auditoria')
        const adminUser = app.findFirstRecordByData(
          '_pb_users_auth_',
          'email',
          'marcelotbte1@gmail.com',
        )
        const audit = new Record(auditoriaCol)
        audit.set('usuario_id', adminUser ? adminUser.id : finUser.id)
        audit.set('entidade', 'users')
        audit.set('registro_id', finUser.id)
        audit.set('campo', 'REDEFINIR_SENHA')
        audit.set('valor_anterior', 'Senha anterior protegida (hash preservado)')
        audit.set('valor_novo', 'Nova senha provisória definida')
        audit.set(
          'justificativa',
          'Redefinição de senha provisória executada para Coordenação Financeira (financeiro@grupomec.com.br).',
        )
        app.save(audit)
      } catch (err) {
        console.warn('Aviso ao registrar auditoria da redefinição:', err)
      }
    }
  },
  () => {
    // Reversão no-op
  },
)
