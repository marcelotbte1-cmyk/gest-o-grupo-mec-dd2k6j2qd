// LIMPEZA DE FECHAMENTO CONGELADO EM FOLHAS ABERTAS — Bug da folha
// 70jcgs515pfws4h (Joice Sabrina, Cacau Show Taubaté Shopping, 11/2026): a folha
// foi fechada e depois voltou para 'Em preenchimento', mas dados_fechamento,
// fechado_em, enviado_para_assinatura_em e os saldos repassados permaneceram
// gravados, exibindo uma decisão de destinação que não existe mais.
//
// Regra: toda folha com status 'Em preenchimento' ou 'Conferência' que tenha
// qualquer rastro de fechamento é limpa — dados_fechamento, fechado_em,
// fechado_por_id, enviado_para_assinatura_em e saldo_repassado_* zerados.
// Folhas assinadas pelo funcionário (assinatura_funcionario_cpf) ficam intactas.
//
// Idempotente: rodar de novo não muda nada (folha sem rastro não é tocada).
// JSVM do PocketBase: sem objeto em Record.set() e sem $app.runTransaction() —
// set campo a campo e $app.save(rec) direto (padrão 0255/ponto_batch).
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('ponto_folhas')
    const folhas = app.findRecordsByFilter(
      col,
      "status = 'Em preenchimento' || status = 'Conferência'",
      '',
      0,
      0,
    )
    let limpas = 0
    for (let i = 0; i < folhas.length; i++) {
      const folha = folhas[i]
      // Folhas assinadas pelo funcionário ficam intactas.
      const cpfFunc = String(folha.getString('assinatura_funcionario_cpf') || '').trim()
      if (cpfFunc !== '') continue

      const temDados = String(folha.getString('dados_fechamento') || '').trim() !== ''
      const temFechadoEm = String(folha.getString('fechado_em') || '').trim() !== ''
      const temEnviado = String(folha.getString('enviado_para_assinatura_em') || '').trim() !== ''
      const repNormal = folha.getInt('saldo_repassado_normal_minutos')
      const repFer = folha.getInt('saldo_repassado_feriado_minutos')
      const temRepasse = repNormal !== 0 || repFer !== 0
      if (!temDados && !temFechadoEm && !temEnviado && !temRepasse) continue

      folha.set('dados_fechamento', '')
      folha.set('fechado_em', '')
      folha.set('fechado_por_id', '')
      folha.set('enviado_para_assinatura_em', '')
      folha.set('saldo_repassado_normal_minutos', 0)
      folha.set('saldo_repassado_feriado_minutos', 0)
      app.save(folha)
      limpas++
    }
    console.log('[0288] folhas abertas com fechamento congelado limpas: ' + limpas)
  },
  (app) => {
    // down: no-op — a limpeza é um backfill de dados, não reversível sem backup.
  },
)
