/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // Conectivos em minúsculas (de, da, do, das, dos, e, para, com) exceto no início
    const CONECTIVOS = ['de', 'da', 'do', 'dos', 'das', 'e', 'para', 'com']
    const SIGLAS = [
      'cmv',
      'mei',
      'cnpj',
      'cpf',
      'fgts',
      'inss',
      'dre',
      'ilo',
      'darf',
      'simples',
      'irpj',
      'csll',
      'pis',
      'cofins',
    ]

    const capitalizarPalavra = (palavra, idx) => {
      if (!palavra) return ''
      const lower = palavra.toLowerCase()
      if (idx > 0 && CONECTIVOS.includes(lower)) return lower
      if (/^[0-9]+$/.test(palavra)) return palavra
      if (palavra.includes('.') && palavra.length <= 5) return palavra.toUpperCase()
      if (SIGLAS.includes(lower)) return lower.toUpperCase()

      if (lower.includes('-')) {
        return lower
          .split('-')
          .map((sub, sIdx) => {
            if ((idx > 0 || sIdx > 0) && CONECTIVOS.includes(sub)) return sub
            if (SIGLAS.includes(sub)) return sub.toUpperCase()
            return sub.charAt(0).toUpperCase() + sub.slice(1)
          })
          .join('-')
      }

      if (lower.includes('/')) {
        return lower
          .split('/')
          .map((sub, sIdx) => {
            if ((idx > 0 || sIdx > 0) && CONECTIVOS.includes(sub)) return sub
            if (SIGLAS.includes(sub)) return sub.toUpperCase()
            return sub.charAt(0).toUpperCase() + sub.slice(1)
          })
          .join('/')
      }

      return lower.charAt(0).toUpperCase() + lower.slice(1)
    }

    const capitalizarTexto = (str) => {
      if (!str) return ''
      const palavras = String(str).trim().split(/\s+/)
      return palavras
        .map((p, idx) => {
          if (!p) return ''
          // Parênteses
          const m = p.match(/^(\(?)(.*?)(\)?)$/)
          if (m && (m[1] || m[3])) {
            const pre = m[1]
            const core = m[2]
            const post = m[3]
            if (!core) return p
            return pre + capitalizarPalavra(core, idx === 0 && !pre ? 0 : 1) + post
          }
          return capitalizarPalavra(p, idx)
        })
        .filter(Boolean)
        .join(' ')
    }

    const normalizarChave = (str) => {
      if (!str) return ''
      return String(str)
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')
    }

    // 1. Normalizar despesas_grupos
    try {
      const grupos = app.findRecordsByFilter('despesas_grupos', '1 = 1', 'nome', 500, 0)
      for (let i = 0; i < grupos.length; i++) {
        const g = grupos[i]
        const nomeAtual = g.getString('nome')
        const nomeCap = capitalizarTexto(nomeAtual)
        if (nomeCap && nomeCap !== nomeAtual) {
          try {
            g.set('nome', nomeCap)
            app.save(g)
          } catch (e) {
            console.log('Erro ao normalizar grupo:', e)
          }
        }
      }
    } catch (eGrupos) {
      console.log('Erro ao processar despesas_grupos:', eGrupos)
    }

    // 2. Normalizar despesas_descricoes
    try {
      const descricoes = app.findRecordsByFilter('despesas_descricoes', '1 = 1', 'id', 2000, 0)
      for (let i = 0; i < descricoes.length; i++) {
        const d = descricoes[i]
        const descAtual = d.getString('descricao_padronizada')
        const descCap = capitalizarTexto(descAtual)
        if (descCap && descCap !== descAtual) {
          try {
            d.set('descricao_padronizada', descCap)
            app.save(d)
          } catch (e) {
            console.log('Erro ao normalizar descricao:', e)
          }
        }
      }
    } catch (eDesc) {
      console.log('Erro ao processar despesas_descricoes:', eDesc)
    }

    // 3. Normalizar despesas_fornecedores: casar fornecedores existentes ignorando capitalização para não duplicar
    const mapaFornecedorUnico = new Map() // chaveNormalizada -> idDoPrincipal
    try {
      const fornecedores = app.findRecordsByFilter(
        'despesas_fornecedores',
        '1 = 1',
        'created',
        3000,
        0,
      )
      for (let i = 0; i < fornecedores.length; i++) {
        const f = fornecedores[i]
        const nomeAtual = f.getString('nome_padronizado')
        const chaveNorm = normalizarChave(nomeAtual)
        const nomeCap = capitalizarTexto(nomeAtual)

        if (!mapaFornecedorUnico.has(chaveNorm)) {
          // É o fornecedor principal para essa chave
          mapaFornecedorUnico.set(chaveNorm, f.id)
          if (nomeCap && nomeCap !== nomeAtual) {
            try {
              f.set('nome_padronizado', nomeCap)
              app.save(f)
            } catch (e) {
              console.log('Erro ao atualizar fornecedor:', e)
            }
          }
        } else {
          // Fornecedor duplicado por diferença de capitalização prévia:
          // Re-aponta lançamentos e parcelas para o fornecedor principal
          const principalId = mapaFornecedorUnico.get(chaveNorm)
          try {
            const lancs = app.findRecordsByFilter(
              'despesas_lancamentos',
              `fornecedor_id = '${f.id}'`,
              'id',
              1000,
              0,
            )
            for (let j = 0; j < lancs.length; j++) {
              lancs[j].set('fornecedor_id', principalId)
              app.save(lancs[j])
            }
            const parcs = app.findRecordsByFilter(
              'despesas_parcelas',
              `fornecedor_id = '${f.id}'`,
              'id',
              1000,
              0,
            )
            for (let k = 0; k < parcs.length; k++) {
              parcs[k].set('fornecedor_id', principalId)
              app.save(parcs[k])
            }
            // Exclui o registro duplicado
            app.delete(f)
          } catch (eDup) {
            console.log('Erro ao deduplicar fornecedor:', eDup)
          }
        }
      }
    } catch (eForn) {
      console.log('Erro ao processar despesas_fornecedores:', eForn)
    }

    // 4. Normalizar despesas_lancamentos (fornecedor_nome)
    try {
      const lancamentos = app.findRecordsByFilter(
        'despesas_lancamentos',
        '1 = 1',
        'created',
        10000,
        0,
      )
      for (let i = 0; i < lancamentos.length; i++) {
        const l = lancamentos[i]
        const nomeFornAtual = l.getString('fornecedor_nome')
        const nomeFornCap = capitalizarTexto(nomeFornAtual)
        let alterado = false
        if (nomeFornCap && nomeFornCap !== nomeFornAtual) {
          l.set('fornecedor_nome', nomeFornCap)
          alterado = true
        }
        if (alterado) {
          try {
            app.save(l)
          } catch (e) {
            /* ignore */
          }
        }
      }
    } catch (eLanc) {
      console.log('Erro ao processar despesas_lancamentos:', eLanc)
    }

    // 5. Normalizar despesas_parcelas (fornecedor_nome, descricao)
    try {
      const parcelas = app.findRecordsByFilter('despesas_parcelas', '1 = 1', 'created', 10000, 0)
      for (let i = 0; i < parcelas.length; i++) {
        const p = parcelas[i]
        const fnAtual = p.getString('fornecedor_nome')
        const fnCap = capitalizarTexto(fnAtual)
        const dAtual = p.getString('descricao')
        const dCap = capitalizarTexto(dAtual)
        let alterado = false
        if (fnCap && fnCap !== fnAtual) {
          p.set('fornecedor_nome', fnCap)
          alterado = true
        }
        if (dCap && dCap !== dAtual) {
          p.set('descricao', dCap)
          alterado = true
        }
        if (alterado) {
          try {
            app.save(p)
          } catch (e) {
            /* ignore */
          }
        }
      }
    } catch (eParc) {
      console.log('Erro ao processar despesas_parcelas:', eParc)
    }
  },
  (app) => {
    // down migration: noop
  },
)
