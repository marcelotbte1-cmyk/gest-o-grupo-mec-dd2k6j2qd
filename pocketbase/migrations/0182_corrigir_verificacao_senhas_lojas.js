migrate(
  (app) => {
    // 22 contas de loja e gerente
    const contas = [
      { id: 'vrhc5d6lqngg5dm', email: 'loja01@grupomec.com.br', tipo: 'loja' },
      { id: 'at2qu49meksz3ux', email: 'gerente01@grupomec.com.br', tipo: 'gerente' },
      { id: '9xxhap1flntc6ps', email: 'loja02@grupomec.com.br', tipo: 'loja' },
      { id: 'zun26zgj66o02hp', email: 'gerente02@grupomec.com.br', tipo: 'gerente' },
      { id: '4obprh1yuktch0s', email: 'loja03@grupomec.com.br', tipo: 'loja' },
      { id: 'reqsv10u8855atp', email: 'gerente03@grupomec.com.br', tipo: 'gerente' },
      { id: '0417u59ke7qcmge', email: 'loja04@grupomec.com.br', tipo: 'loja' },
      { id: 'wixtwknutlgdydm', email: 'gerente04@grupomec.com.br', tipo: 'gerente' },
      { id: 'q11v0to4c59sau6', email: 'loja05@grupomec.com.br', tipo: 'loja' },
      { id: 'byz66zw31ygpyvi', email: 'gerente05@grupomec.com.br', tipo: 'gerente' },
      { id: '9wrvhbuagsruz8v', email: 'loja06@grupomec.com.br', tipo: 'loja' },
      { id: 'yuimps9yj58yn2g', email: 'gerente06@grupomec.com.br', tipo: 'gerente' },
      { id: '6d8zb25rlkh0ysx', email: 'loja07@grupomec.com.br', tipo: 'loja' },
      { id: 'xv30vntxgdqruh1', email: 'gerente07@grupomec.com.br', tipo: 'gerente' },
      { id: 'ykif6wolexam633', email: 'loja08@grupomec.com.br', tipo: 'loja' },
      { id: 'cwsrzhst9ny78f9', email: 'gerente08@grupomec.com.br', tipo: 'gerente' },
      { id: 'okxn9s85rhnstuh', email: 'loja09@grupomec.com.br', tipo: 'loja' },
      { id: 'pcl4y1yukyh06yq', email: 'gerente09@grupomec.com.br', tipo: 'gerente' },
      { id: '5z76ixax7ze2hz4', email: 'loja10@grupomec.com.br', tipo: 'loja' },
      { id: 'xyd48dj9ufb5z7o', email: 'gerente10@grupomec.com.br', tipo: 'gerente' },
      { id: 'stmn3h3nq8kqzi5', email: 'loja11@grupomec.com.br', tipo: 'loja' },
      { id: 'fhlulcgjcy7kqi4', email: 'gerente11@grupomec.com.br', tipo: 'gerente' },
    ]

    for (let i = 0; i < contas.length; i++) {
      const item = contas[i]
      let user = null
      try {
        user = app.findRecordById('_pb_users_auth_', item.id)
      } catch (e) {
        // Fallback por email se id não bater
        try {
          user = app.findFirstRecordByData('_pb_users_auth_', 'email', item.email)
        } catch (e2) {
          user = null
        }
      }

      if (user) {
        user.setVerified(true)
        user.set('ativo', true)
        user.set('trocar_senha_proximo_login', true)

        const senha = item.tipo === 'loja' ? 'MecLoja@2026!' : 'MecGerente@2026!'
        user.setPassword(senha)

        app.save(user)
      }
    }
  },
  () => {
    // Reversão no-op idempotente
  },
)
