// BLOQUEIO DE COMPETÊNCIA FECHADA — Pix Fornecedor e Fornecedor (L06/L11).
// Autoridade no servidor: quando o Financeiro fecha a competência de uma loja
// (coleção competencias_fechadas), a loja não pode mais criar/editar/excluir
// lançamentos daquele mês. O front repete o mesmo bloqueio com toast
// (src/services/pixFornecedor.ts · verificarCompetenciaFechada) — aqui é a
// garantia real. Reabrir a competência volta a permitir tudo.
//
// Administrador/Financeiro (escritório) nunca são bloqueados: são eles que
// fecham/reabrem e corrigem. A loja fica trancada. FAIL-OPEN: qualquer falha
// interna de leitura deste hook NUNCA impede o save — só loga aviso; o 400 é
// devolvido APENAS quando existe o registro de competência fechada.
//
// IMPORTANTE (JSVM): callbacks rodam em escopo isolado — funções top-level
// chamadas dentro do callback não são visíveis ("Hook scoping error"). TODA a
// lógica fica INLINE no corpo de cada callback, repetida nos três eventos.
// Nenhum $app no corpo top-level do arquivo.

onRecordCreate(
  (e) => {
    let bloqueio = null
    try {
      let auth = null
      try {
        auth = e.auth
      } catch (_) {
        auth = null
      }
      if (auth) {
        let perfil = ''
        try {
          perfil = String(auth.get('perfil') || '')
            .trim()
            .toLowerCase()
        } catch (_) {
          perfil = ''
        }
        if (
          perfil === 'administrador' ||
          perfil === 'admin' ||
          perfil === 'financeiro' ||
          perfil === 'auxiliar financeiro'
        ) {
          perfil = 'escritorio'
        }
        if (perfil !== 'escritorio') {
          const lojaId = String(e.record.getString('loja_atuante_id') || '')
          const modulo = e.collection.name === 'pix_fornecedor' ? 'pix_fornecedor' : 'fornecedores'
          let dataRef = String(e.record.getString('data') || '') // pix_fornecedor
          if (!dataRef) dataRef = String(e.record.getString('mes') || '') // fornecedor_valores
          if (lojaId && dataRef) {
            const partes = dataRef.split(/[T\s-]/)
            const mesComp = partes.length >= 2 ? partes[0] + '-' + partes[1] : ''
            if (mesComp.length === 7) {
              let fechadas = []
              try {
                fechadas = $app.findRecordsByFilter(
                  'competencias_fechadas',
                  'loja_id = "' +
                    lojaId +
                    '" && modulo = "' +
                    modulo +
                    '" && mes = "' +
                    mesComp +
                    '"',
                  '',
                  1,
                  0,
                )
              } catch (erroConsulta) {
                console.warn('pix_fechamento: falha ao consultar (create liberado)', erroConsulta)
                fechadas = []
              }
              if (fechadas.length > 0) {
                bloqueio =
                  'Competência fechada: lançamentos de ' +
                  mesComp.split('-')[1] +
                  '/' +
                  mesComp.split('-')[0] +
                  ' desta loja não podem mais ser criados. Solicite a reabertura ao Financeiro.'
              }
            }
          }
        }
      }
    } catch (erroGeral) {
      console.warn('pix_fechamento: falha geral no create (liberado)', erroGeral)
      bloqueio = null
    }
    if (bloqueio) return e.json(400, { error: bloqueio })
    return e.next()
  },
  'pix_fornecedor',
  'fornecedor_valores',
)

onRecordUpdate(
  (e) => {
    let bloqueio = null
    try {
      let auth = null
      try {
        auth = e.auth
      } catch (_) {
        auth = null
      }
      if (auth) {
        let perfil = ''
        try {
          perfil = String(auth.get('perfil') || '')
            .trim()
            .toLowerCase()
        } catch (_) {
          perfil = ''
        }
        if (
          perfil === 'administrador' ||
          perfil === 'admin' ||
          perfil === 'financeiro' ||
          perfil === 'auxiliar financeiro'
        ) {
          perfil = 'escritorio'
        }
        if (perfil !== 'escritorio') {
          const lojaId = String(e.record.getString('loja_atuante_id') || '')
          const modulo = e.collection.name === 'pix_fornecedor' ? 'pix_fornecedor' : 'fornecedores'
          let dataRef = String(e.record.getString('data') || '') // pix_fornecedor
          if (!dataRef) dataRef = String(e.record.getString('mes') || '') // fornecedor_valores
          if (lojaId && dataRef) {
            const partes = dataRef.split(/[T\s-]/)
            const mesComp = partes.length >= 2 ? partes[0] + '-' + partes[1] : ''
            if (mesComp.length === 7) {
              let fechadas = []
              try {
                fechadas = $app.findRecordsByFilter(
                  'competencias_fechadas',
                  'loja_id = "' +
                    lojaId +
                    '" && modulo = "' +
                    modulo +
                    '" && mes = "' +
                    mesComp +
                    '"',
                  '',
                  1,
                  0,
                )
              } catch (erroConsulta) {
                console.warn('pix_fechamento: falha ao consultar (update liberado)', erroConsulta)
                fechadas = []
              }
              if (fechadas.length > 0) {
                bloqueio =
                  'Competência fechada: lançamentos de ' +
                  mesComp.split('-')[1] +
                  '/' +
                  mesComp.split('-')[0] +
                  ' desta loja não podem mais ser editados. Solicite a reabertura ao Financeiro.'
              }
            }
          }
        }
      }
    } catch (erroGeral) {
      console.warn('pix_fechamento: falha geral no update (liberado)', erroGeral)
      bloqueio = null
    }
    if (bloqueio) return e.json(400, { error: bloqueio })
    return e.next()
  },
  'pix_fornecedor',
  'fornecedor_valores',
)

onRecordDelete(
  (e) => {
    let bloqueio = null
    try {
      let auth = null
      try {
        auth = e.auth
      } catch (_) {
        auth = null
      }
      if (auth) {
        let perfil = ''
        try {
          perfil = String(auth.get('perfil') || '')
            .trim()
            .toLowerCase()
        } catch (_) {
          perfil = ''
        }
        if (
          perfil === 'administrador' ||
          perfil === 'admin' ||
          perfil === 'financeiro' ||
          perfil === 'auxiliar financeiro'
        ) {
          perfil = 'escritorio'
        }
        if (perfil !== 'escritorio') {
          const lojaId = String(e.record.getString('loja_atuante_id') || '')
          const modulo = e.collection.name === 'pix_fornecedor' ? 'pix_fornecedor' : 'fornecedores'
          let dataRef = String(e.record.getString('data') || '') // pix_fornecedor
          if (!dataRef) dataRef = String(e.record.getString('mes') || '') // fornecedor_valores
          if (lojaId && dataRef) {
            const partes = dataRef.split(/[T\s-]/)
            const mesComp = partes.length >= 2 ? partes[0] + '-' + partes[1] : ''
            if (mesComp.length === 7) {
              let fechadas = []
              try {
                fechadas = $app.findRecordsByFilter(
                  'competencias_fechadas',
                  'loja_id = "' +
                    lojaId +
                    '" && modulo = "' +
                    modulo +
                    '" && mes = "' +
                    mesComp +
                    '"',
                  '',
                  1,
                  0,
                )
              } catch (erroConsulta) {
                console.warn('pix_fechamento: falha ao consultar (delete liberado)', erroConsulta)
                fechadas = []
              }
              if (fechadas.length > 0) {
                bloqueio =
                  'Competência fechada: lançamentos de ' +
                  mesComp.split('-')[1] +
                  '/' +
                  mesComp.split('-')[0] +
                  ' desta loja não podem mais ser excluídos. Solicite a reabertura ao Financeiro.'
              }
            }
          }
        }
      }
    } catch (erroGeral) {
      console.warn('pix_fechamento: falha geral no delete (liberado)', erroGeral)
      bloqueio = null
    }
    if (bloqueio) return e.json(400, { error: bloqueio })
    return e.next()
  },
  'pix_fornecedor',
  'fornecedor_valores',
)
