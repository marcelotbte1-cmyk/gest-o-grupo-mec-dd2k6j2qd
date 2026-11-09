/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    try {
      const record = app.findRecordById('holerites', 'cmepqgzvm69y8eq')
      if (!record) {
        return
      }

      const token = record.getString('token_assinatura')
      const tokenExpira = record.getString('token_expira')

      // Limpar campos de assinatura
      record.set('status', 'aguardando_assinatura')
      record.set('assinado_em', null)
      record.set('assinatura_cpf', '')
      record.set('assinatura_nome', '')
      record.set('ip_assinatura', '')
      record.set('assinatura_imagem', null)
      // Preservar token e expiração originais
      record.set('token_assinatura', token)
      record.set('token_expira', tokenExpira)

      app.save(record)

      // Auditoria
      try {
        const adminUser = app.findFirstRecordByFilter('users', "perfil = 'Administrador'")
        if (adminUser) {
          const auditCol = app.findCollectionByNameOrId('auditoria')
          const audit = new Record(auditCol)
          audit.set('usuario_id', adminUser.id)
          audit.set('entidade', 'holerites')
          audit.set('registro_id', 'cmepqgzvm69y8eq')
          audit.set('campo', 'REVERSÃO DE ASSINATURA DE TESTE')
          audit.set('valor_anterior', 'assinado')
          audit.set('valor_novo', 'aguardando_assinatura')
          audit.set(
            'justificativa',
            'Reversão de assinatura de teste da Morgana Bortoli (competência 2026-10). Link e token de assinatura preservados para novo teste.',
          )
          app.save(audit)
        }
      } catch (eAudit) {
        console.log('Aviso ao registrar auditoria na migração 0207:', eAudit)
      }
    } catch (err) {
      console.log('Registro cmepqgzvm69y8eq não modificado na migração 0207:', err)
    }
  },
  (app) => {
    // no-op revert
  },
)
