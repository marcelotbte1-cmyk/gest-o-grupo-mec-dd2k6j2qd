/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    // Saneamento defensivo dos campos 'marcas' e 'lojas_codigos' em despesas_fornecedores e despesas_descricoes
    const normalizarValorDefensivo = (val) => {
      if (!val) return []
      if (typeof val === 'string') {
        const s = val.trim()
        if (!s) return []
        if (s.startsWith('[') && s.endsWith(']')) {
          try {
            const parsed = JSON.parse(s)
            return normalizarValorDefensivo(parsed)
          } catch (_) {}
        }
        return s
          .split(',')
          .map((p) => p.trim())
          .filter((p) => p.length > 0)
      }
      if (Array.isArray(val)) {
        // Caso especial: array de números (ex: char codes [91, 57, ...])
        const todosNum = val.length > 0 && val.every((x) => typeof x === 'number')
        if (todosNum) {
          try {
            const str = String.fromCharCode(...val)
            const norm = normalizarValorDefensivo(str)
            if (norm.length > 0) return norm
          } catch (_) {}
        }
        const out = []
        for (const item of val) {
          if (typeof item === 'string') {
            const s = item.trim()
            if (s) {
              if (s.startsWith('[') && s.endsWith(']')) {
                out.push(...normalizarValorDefensivo(s))
              } else if (s.includes(',')) {
                out.push(...normalizarValorDefensivo(s))
              } else {
                out.push(s)
              }
            }
          } else if (Array.isArray(item)) {
            out.push(...normalizarValorDefensivo(item))
          }
        }
        return Array.from(new Set(out))
      }
      return []
    }

    // 1. despesas_fornecedores
    try {
      const fornecedores = app.findAllRecords('despesas_fornecedores')
      for (const f of fornecedores) {
        let mudou = false
        const rawMarcas = f.get('marcas')
        const normMarcas = normalizarValorDefensivo(rawMarcas)
        if (JSON.stringify(rawMarcas) !== JSON.stringify(normMarcas)) {
          f.set('marcas', normMarcas)
          mudou = true
        }
        const rawLojas = f.get('lojas_codigos')
        const normLojas = normalizarValorDefensivo(rawLojas)
        if (JSON.stringify(rawLojas) !== JSON.stringify(normLojas)) {
          f.set('lojas_codigos', normLojas)
          mudou = true
        }
        if (mudou) {
          app.save(f)
        }
      }
    } catch (e) {
      console.log('[0165] Erro ao sanear despesas_fornecedores:', e)
    }

    // 2. despesas_descricoes
    try {
      const descricoes = app.findAllRecords('despesas_descricoes')
      for (const d of descricoes) {
        let mudou = false
        const rawMarcas = d.get('marcas')
        const normMarcas = normalizarValorDefensivo(rawMarcas)
        if (JSON.stringify(rawMarcas) !== JSON.stringify(normMarcas)) {
          d.set('marcas', normMarcas)
          mudou = true
        }
        const rawLojas = d.get('lojas_codigos')
        const normLojas = normalizarValorDefensivo(rawLojas)
        if (JSON.stringify(rawLojas) !== JSON.stringify(normLojas)) {
          d.set('lojas_codigos', normLojas)
          mudou = true
        }
        if (mudou) {
          app.save(d)
        }
      }
    } catch (e) {
      console.log('[0165] Erro ao sanear despesas_descricoes:', e)
    }
  },
  (app) => {
    // Reversão no-op segura
  },
)
