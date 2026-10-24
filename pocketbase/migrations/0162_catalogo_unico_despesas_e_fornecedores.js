/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // Migração 0162: Catálogo único de Grupos, Descrições e Fornecedores por Grupo de Lojas
    // e Remapeamento idempotente de despesas_lancamentos mantendo valores centavo a centavo.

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
      'lvl',
      'ecad',
      'acit',
      'ecf',
      'vidi',
      'oms',
      'ibac',
      'amc',
      'ea',
      'sp',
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

    const capitalizarTitulo = (texto) => {
      if (!texto) return ''
      const palavras = String(texto).trim().split(/\s+/)
      return palavras
        .map((p, idx) => {
          if (!p) return ''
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
        .replace(/[^a-z0-9]/g, '')
    }

    // Catálogo extraído das planilhas oficiais
    const CATALOGO_ITENS = [
      { cod: '100', grupo: 'Serviços/Consumo', desc: 'Água (Serviço de Abastecimento)' },
      { cod: '100', grupo: 'Serviços/Consumo', desc: 'Água (Consumo de Loja e Clientes)' },
      { cod: '100', grupo: 'Serviços/Consumo', desc: 'Energia Elétrica' },
      { cod: '100', grupo: 'Serviços/Consumo', desc: 'Telefone Loja (Fixo/Celular)' },
      { cod: '100', grupo: 'Serviços/Consumo', desc: 'Pacote Internet' },
      { cod: '100', grupo: 'Serviços/Consumo', desc: 'Mensalidade Sistema PDV' },
      { cod: '100', grupo: 'Serviços/Consumo', desc: 'Sistema de Finanças / F360' },
      { cod: '100', grupo: 'Serviços/Consumo', desc: 'Mensalidade OMS - Omnichannel' },
      { cod: '100', grupo: 'Serviços/Consumo', desc: 'Contador' },
      { cod: '100', grupo: 'Serviços/Consumo', desc: 'Gás de Cozinha' },
      { cod: '100', grupo: 'Serviços/Consumo', desc: 'Seguros' },
      { cod: '100', grupo: 'Serviços/Consumo', desc: 'Mensalidade VIDI' },
      { cod: '100', grupo: 'Serviços/Consumo', desc: 'Mensalidade SEED Digital' },
      { cod: '100', grupo: 'Serviços/Consumo', desc: 'Mensalidade Vitrine Retail' },
      { cod: '100', grupo: 'Serviços/Consumo', desc: 'Faxineira - Limpeza Vitrine' },
      { cod: '100', grupo: 'Serviços/Consumo', desc: 'Material de Limpeza' },
      { cod: '100', grupo: 'Serviços/Consumo', desc: 'Material de Apoio' },
      { cod: '100', grupo: 'Serviços/Consumo', desc: 'Embalagens' },
      { cod: '100', grupo: 'Serviços/Consumo', desc: 'Material Descartável/Embalagens' },
      { cod: '100', grupo: 'Serviços/Consumo', desc: 'Gráfica/Adesivos/Vitrine' },
      { cod: '100', grupo: 'Serviços/Consumo', desc: 'Material de Escritório' },
      { cod: '100', grupo: 'Serviços/Consumo', desc: 'Bobina ECF/Talão Nota Fiscal' },
      { cod: '100', grupo: 'Serviços/Consumo', desc: 'Dedetização' },
      { cod: '100', grupo: 'Serviços/Consumo', desc: 'Correio/Cartório' },
      { cod: '100', grupo: 'Serviços/Consumo', desc: 'Despesas Jurídicas' },
      { cod: '100', grupo: 'Serviços/Consumo', desc: 'Ar Condicionado' },
      { cod: '100', grupo: 'Serviços/Consumo', desc: 'Outros (Consumo)' },
      { cod: '200', grupo: 'Despesas Financeiras', desc: 'Juros sobre Empréstimos Bancários' },
      { cod: '200', grupo: 'Despesas Financeiras', desc: 'Hipoteca, Seguro Fiança etc' },
      { cod: '200', grupo: 'Despesas Financeiras', desc: 'Taxa sobre Antecipação de Recebiveis' },
      { cod: '200', grupo: 'Despesas Financeiras', desc: 'Juros e Multas sobre Atraso de Boletos' },
      { cod: '200', grupo: 'Despesas Financeiras', desc: 'Outros (Despesas Financeiras)' },
      { cod: '300', grupo: 'Divulgação', desc: 'Aromatização da Loja' },
      { cod: '300', grupo: 'Divulgação', desc: 'Rateio de Publicidade Cacau Show' },
      { cod: '300', grupo: 'Divulgação', desc: 'Banner Digital + Rádio (Sonorização de Loja)' },
      { cod: '300', grupo: 'Divulgação', desc: 'Mercadoria para Degustação' },
      { cod: '300', grupo: 'Divulgação', desc: 'Brindes, Sorteios e Semelhantes' },
      { cod: '300', grupo: 'Divulgação', desc: 'Rádio - Gomus (Sonorização)' },
      { cod: '300', grupo: 'Divulgação', desc: 'Embalagem OMNI' },
      { cod: '300', grupo: 'Divulgação', desc: 'ECAD' },
      { cod: '300', grupo: 'Divulgação', desc: 'Divulgação Mídias Digitais' },
      { cod: '300', grupo: 'Divulgação', desc: 'Divulgação de Influencer' },
      { cod: '300', grupo: 'Divulgação', desc: 'Material de Divulgação IBAC' },
      { cod: '300', grupo: 'Divulgação', desc: 'Precificadores' },
      { cod: '300', grupo: 'Divulgação', desc: 'Material de Comunicação Interna' },
      { cod: '300', grupo: 'Divulgação', desc: 'Coquetéis' },
      { cod: '300', grupo: 'Divulgação', desc: 'Publicidade/Mkt' },
      { cod: '400', grupo: 'Funcionários', desc: 'Salários Fixos' },
      { cod: '400', grupo: 'Funcionários', desc: 'Horas Extras' },
      { cod: '400', grupo: 'Funcionários', desc: 'Salários Temporários' },
      { cod: '400', grupo: 'Funcionários', desc: 'Cesta Básica (Alelo)' },
      { cod: '400', grupo: 'Funcionários', desc: 'Alimentação' },
      { cod: '400', grupo: 'Funcionários', desc: 'Vale Transporte' },
      { cod: '400', grupo: 'Funcionários', desc: 'Ajuda de Custo Combustível' },
      { cod: '400', grupo: 'Funcionários', desc: 'Férias' },
      { cod: '400', grupo: 'Funcionários', desc: '13º Salário' },
      { cod: '400', grupo: 'Funcionários', desc: 'Prêmios e Comissões' },
      { cod: '400', grupo: 'Funcionários', desc: 'Bonificação Motivacional' },
      { cod: '400', grupo: 'Funcionários', desc: 'FGTS' },
      { cod: '400', grupo: 'Funcionários', desc: 'INSS Funcionários' },
      { cod: '400', grupo: 'Funcionários', desc: 'Assistência Médica/Odontológica' },
      { cod: '400', grupo: 'Funcionários', desc: 'Seguro de Vida Funcionários' },
      { cod: '400', grupo: 'Funcionários', desc: 'Farmácia' },
      { cod: '400', grupo: 'Funcionários', desc: 'Uniforme' },
      { cod: '400', grupo: 'Funcionários', desc: 'Sindicato' },
      { cod: '400', grupo: 'Funcionários', desc: 'Exame Médico' },
      { cod: '400', grupo: 'Funcionários', desc: 'Cursos e Treinamentos' },
      { cod: '400', grupo: 'Funcionários', desc: 'Multa Rescisória (Rescisão Contratual)' },
      { cod: '400', grupo: 'Funcionários', desc: 'Cesta Show - Alelo' },
      { cod: '400', grupo: 'Funcionários', desc: 'Outros (Funcionários) - RV' },
      { cod: '500', grupo: 'Impostos', desc: 'IPI (Cacau Show)' },
      { cod: '500', grupo: 'Impostos', desc: 'ST (Cacau Show)' },
      { cod: '500', grupo: 'Impostos', desc: 'Diferença de Alíquota do ICMS' },
      { cod: '500', grupo: 'Impostos', desc: 'DARF' },
      { cod: '500', grupo: 'Impostos', desc: 'Imposto sobre Venda (Lucro Pres / Real)' },
      { cod: '500', grupo: 'Impostos', desc: 'COFINS' },
      { cod: '500', grupo: 'Impostos', desc: 'PIS' },
      { cod: '500', grupo: 'Impostos', desc: 'IRPJ (DARF)' },
      { cod: '500', grupo: 'Impostos', desc: 'CSLL' },
      { cod: '501', grupo: 'Impostos', desc: 'ISS' },
      { cod: '500', grupo: 'Impostos', desc: 'Outros (Impostos)' },
      { cod: '600', grupo: 'Custo de Ocupação', desc: 'Aluguel Fixo Loja' },
      { cod: '600', grupo: 'Custo de Ocupação', desc: 'Aluguel Percentual' },
      { cod: '600', grupo: 'Custo de Ocupação', desc: '13° Aluguel' },
      { cod: '600', grupo: 'Custo de Ocupação', desc: 'Condomínio' },
      { cod: '600', grupo: 'Custo de Ocupação', desc: 'Fundo de Promoção' },
      { cod: '600', grupo: 'Custo de Ocupação', desc: 'Aluguel Estoque Extra' },
      { cod: '600', grupo: 'Custo de Ocupação', desc: 'Aluguel Ponto Extra' },
      { cod: '600', grupo: 'Custo de Ocupação', desc: 'IPTU' },
      { cod: '600', grupo: 'Custo de Ocupação', desc: 'Fundo de Reserva' },
      { cod: '700', grupo: 'Manutenção', desc: 'Alvenaria, Pintura, Hidráulica' },
      { cod: '700', grupo: 'Manutenção', desc: 'Elétrica' },
      { cod: '700', grupo: 'Manutenção', desc: 'Móveis' },
      { cod: '700', grupo: 'Manutenção', desc: 'Informática' },
      { cod: '700', grupo: 'Manutenção', desc: 'Ar Condicionado' },
      { cod: '700', grupo: 'Manutenção', desc: 'Costureira/Lavanderia' },
      { cod: '700', grupo: 'Manutenção', desc: 'Chaveiro' },
      { cod: '700', grupo: 'Manutenção', desc: 'Outros (Manutenção)' },
      { cod: '800', grupo: 'Diversos', desc: 'Outros (Diversos)' },
      { cod: '900', grupo: 'Perdas', desc: 'Perdas de Mercadorias em Geral' },
      { cod: '900', grupo: 'Perdas', desc: 'Notas Falsas' },
      { cod: '900', grupo: 'Perdas', desc: 'Outros (Perdas)' },
      { cod: '900', grupo: 'Perdas', desc: 'Ajuste de Inventário' },
      { cod: '1000', grupo: 'Taxas e Tarifas', desc: 'Taxas de Cartão' },
      { cod: '1000', grupo: 'Taxas e Tarifas', desc: 'Taxa de Royalties de Café/Fondue' },
      { cod: '1000', grupo: 'Taxas e Tarifas', desc: 'Aluguel da Máquina de Cartão' },
      { cod: '1000', grupo: 'Taxas e Tarifas', desc: 'Aluguel da Máquina de Café' },
      { cod: '1000', grupo: 'Taxas e Tarifas', desc: 'Associação Comercial - ACIT' },
      { cod: '1000', grupo: 'Taxas e Tarifas', desc: 'Tarifas Municipais/Estaduais' },
      { cod: '1000', grupo: 'Taxas e Tarifas', desc: 'Taxas Bancárias' },
      { cod: '1000', grupo: 'Taxas e Tarifas', desc: 'Outros (Taxas e Tarifas)' },
      { cod: '1100', grupo: 'Transportes', desc: 'Combustível Veículo da Loja' },
      { cod: '1100', grupo: 'Transportes', desc: 'Manutenção Veículo da Loja' },
      { cod: '1100', grupo: 'Transportes', desc: 'Estacionamento' },
      { cod: '1100', grupo: 'Transportes', desc: 'Entrega de Pedidos (Motoboy, Carro, Van)' },
      { cod: '1100', grupo: 'Transportes', desc: 'Fretes' },
      {
        cod: '1100',
        grupo: 'Transportes',
        desc: 'Deslocamentos Compras, Convenções e Treinamentos',
      },
      { cod: '1400', grupo: 'Materiais Não Vendáveis', desc: 'Embalagens Nobel Pack' },
      { cod: '1400', grupo: 'Materiais Não Vendáveis', desc: 'Embalagens de Outros Fornecedores' },
      { cod: '1400', grupo: 'Materiais Não Vendáveis', desc: 'Mat Apoio à Venda (IBAC)' },
      {
        cod: '1400',
        grupo: 'Materiais Não Vendáveis',
        desc: 'Mat Apoio à Venda (Outros Fornecedores)',
      },
      { cod: '1400', grupo: 'Materiais Não Vendáveis', desc: 'Outros (Materiais Não Vendáveis)' },
      { cod: '1500', grupo: 'Imobilizados', desc: 'Aquisição Equipamentos Loja' },
      { cod: '1600', grupo: 'Taxas e-Commerce', desc: 'Taxa iFood (Comissão+Transação)' },
      { cod: '1600', grupo: 'Taxas e-Commerce', desc: 'Taxa iFood (Mensalidade)' },
      { cod: '1600', grupo: 'Taxas e-Commerce', desc: 'Taxa e-Commerce Cacau Show' },
      { cod: 'xxxx', grupo: 'Despesas Off', desc: 'Aquamix e Mat Apoio Café' },
      { cod: 'xxxx', grupo: 'Despesas Off', desc: 'Embalagens Nobel Pack' },
      { cod: 'xxxx', grupo: 'Despesas Off', desc: 'Mat Descartáveis' },
      { cod: 'xxxx', grupo: 'Despesas Off', desc: 'Fitas e Laços' },
      { cod: 'xxxx', grupo: 'Despesas Off', desc: 'Taxa de Cartões (Planilha)' },
      { cod: 'xxxx', grupo: 'Despesas Off', desc: 'Taxa de Mídia de Produtos (LVL)' },
      { cod: 'xxxx', grupo: 'Despesas Off', desc: 'Alelo - Renda Variável' },
      { cod: 'xxxx', grupo: 'Despesas Off', desc: 'Alelo - Cesta Show' },
      { cod: 'xxxx', grupo: 'Despesas Off', desc: 'Taxas Cartão - Planilha' },
      { cod: 'xxxx', grupo: 'Despesas Off', desc: 'Outros' },
      { cod: 'xxxx', grupo: 'Despesas Sócios', desc: 'Consórcio' },
      { cod: 'xxxx', grupo: 'Despesas Sócios', desc: 'Cartão de Crédito' },
      { cod: 'xxxx', grupo: 'Despesas Sócios', desc: 'Retiradas / Investimentos' },
      { cod: 'xxxx', grupo: 'Despesas Sócios', desc: 'Plano de Saúde' },
    ]

    const CATALOGO_FORNECEDORES = [
      { nome: 'Ibac', grupo: 'Cacau Show' },
      { nome: 'Ibac-Gelatos e Sobremesas', grupo: 'Cacau Show' },
      { nome: 'Ibac - Páscoa', grupo: 'Cacau Show' },
      { nome: 'Ibac - Natal', grupo: 'Cacau Show' },
      { nome: 'Coca-Cola', grupo: 'Pingo Doce' },
      { nome: 'Mercados Insumos Diversos', grupo: 'Cacau Show' },
      { nome: 'Congelatto Cacau', grupo: 'Cacau Show' },
      { nome: 'Bridor Croissant', grupo: 'Cacau Show' },
      { nome: 'Xodó Pão de Queijo', grupo: 'Cacau Show' },
      { nome: 'Chocodoce', grupo: 'Cacau Show' },
      { nome: 'Casa Valduga', grupo: 'Cacau Show' },
      { nome: 'Br Spply', grupo: 'Cacau Show' },
      { nome: 'Nespresso', grupo: 'Cacau Show' },
      { nome: 'Monouso', grupo: 'Cacau Show' },
      { nome: 'Três Corações', grupo: 'Cacau Show' },
      { nome: 'Oxford Canecas', grupo: 'Cacau Show' },
      { nome: 'Cestas de Vime', grupo: 'Cacau Show' },
      { nome: 'Água Cacau Show', grupo: 'Cacau Show' },
      { nome: 'Fondue Frutas', grupo: 'Cacau Show' },
      { nome: 'Royalties Linha', grupo: 'Cacau Show' },
      { nome: 'Royalties Páscoa', grupo: 'Cacau Show' },
      { nome: 'Royalties Natal', grupo: 'Cacau Show' },
      { nome: 'Royalties DR NCL', grupo: 'Cacau Show' },
      { nome: 'Royalties Café', grupo: 'Cacau Show' },
      { nome: 'AMC', grupo: 'Under Down' },
      { nome: 'Adidas', grupo: 'Under Down' },
      { nome: 'Royalties', grupo: 'Under Down' },
      { nome: 'Guess', grupo: 'Under Down' },
      { nome: 'Reserva (Arezzo)', grupo: 'Under Down' },
      { nome: 'Reserva - Perfumes (Ginga Brands)', grupo: 'Under Down' },
      { nome: 'Dress-To', grupo: 'Under Down' },
      { nome: 'Farm (Me Leva - Agk Densen)', grupo: 'Under Down' },
      { nome: 'Farm (Me Leva - PCF Imp)', grupo: 'Under Down' },
      { nome: 'Royalties Farm - Me Leva', grupo: 'Under Down' },
      { nome: 'Farm (Fábula)', grupo: 'Under Down' },
      { nome: 'Osklen (Terras de Aventura)', grupo: 'Under Down' },
      { nome: 'Shoulder', grupo: 'Under Down' },
      { nome: 'Linda de Morrer', grupo: 'Under Down' },
      { nome: 'Cintos', grupo: 'Under Down' },
      { nome: 'Carteiras', grupo: 'Under Down' },
      { nome: 'Chaveiros EA Presentes', grupo: 'Under Down' },
      { nome: 'Bijouterias', grupo: 'Under Down' },
      { nome: 'Bonés', grupo: 'Under Down' },
      { nome: 'Água Pingo Doce', grupo: 'Pingo Doce' },
      { nome: 'Bolos e Tortas (Mauro)', grupo: 'Pingo Doce' },
      { nome: 'Bolos de Pote', grupo: 'Pingo Doce' },
      { nome: 'Congelatto Pingo Doce', grupo: 'Pingo Doce' },
      { nome: 'Silmor (Pão de Queijo)', grupo: 'Pingo Doce' },
      { nome: 'Suzi (Pão de Queijo)', grupo: 'Pingo Doce' },
      { nome: 'Xodó de Minas (Pão de Queijo)', grupo: 'Pingo Doce' },
      { nome: 'Salgados Giovanni', grupo: 'Pingo Doce' },
      { nome: 'Sorvepan', grupo: 'Pingo Doce' },
      { nome: 'Suco Tropical', grupo: 'Pingo Doce' },
      { nome: 'Chocodoce', grupo: 'Pingo Doce' },
      { nome: 'Ambev', grupo: 'Pingo Doce' },
      { nome: 'Cozinha', grupo: 'Pingo Doce' },
      { nome: 'Panificadora Reis', grupo: 'Pingo Doce' },
      { nome: 'Dolce Gusto', grupo: 'Pingo Doce' },
      { nome: 'Laranja', grupo: 'Pingo Doce' },
      { nome: 'Rodrigo (Morangos)', grupo: 'Pingo Doce' },
      { nome: 'Jonas (Morangos)', grupo: 'Pingo Doce' },
      { nome: 'Salgados (Carla)', grupo: 'Pingo Doce' },
      { nome: 'Torta de Frango (Teresinha)', grupo: 'Pingo Doce' },
      { nome: 'Bom Bocado', grupo: 'Pingo Doce' },
      { nome: 'Dorivale', grupo: 'Pingo Doce' },
      { nome: 'Mercado Livre', grupo: 'Pingo Doce' },
      { nome: 'Balas de Coco', grupo: 'Pingo Doce' },
      { nome: 'Trufa da Ana', grupo: 'Pingo Doce' },
    ]

    // 0. CALCULAR TOTAIS POR LOJA × MÊS ANTES DO REMAPEAMENTO PARA CONFERÊNCIA CENTAVO A CENTAVO
    const totaisAntes = {}
    let qtdLancAntes = 0
    let somaGeralAntes = 0
    try {
      const lancs = app.findRecordsByFilter('despesas_lancamentos', '1 = 1', 'id', 20000, 0)
      qtdLancAntes = lancs.length
      for (let i = 0; i < lancs.length; i++) {
        const l = lancs[i]
        const lojaId = l.getString('loja_id')
        const comp =
          l.getString('competencia') ||
          l.getInt('ano') + '-' + String(l.getInt('mes')).padStart(2, '0')
        const val = l.getFloat('valor')
        const chave = lojaId + '||' + comp
        totaisAntes[chave] = (totaisAntes[chave] || 0) + val
        somaGeralAntes += val
      }
      console.log(
        `[0162] Lançamentos antes: ${qtdLancAntes}, Total Geral: ${somaGeralAntes.toFixed(2)}`,
      )
    } catch (eTot) {
      console.log('[0162] Erro ao calcular totais antes:', eTot)
    }

    // 1. SINCRONIZAR GRUPOS DE DESPESAS (despesas_grupos)
    const gruposCol = app.findCollectionByNameOrId('despesas_grupos')
    const mapaGruposPorNome = new Map()
    try {
      const gruposExistentes = app.findRecordsByFilter('despesas_grupos', '1 = 1', 'nome', 500, 0)
      for (let i = 0; i < gruposExistentes.length; i++) {
        const g = gruposExistentes[i]
        mapaGruposPorNome.set(normalizarChave(g.getString('nome')), g)
      }
    } catch (eG) {
      console.log('[0162] Erro ao listar grupos existentes:', eG)
    }

    // Coleta nomes únicos de grupos da planilha
    const gruposUnicosPlanilha = new Map()
    for (const item of CATALOGO_ITENS) {
      const nomeCap = capitalizarTitulo(item.grupo)
      const chaveNorm = normalizarChave(nomeCap)
      if (!gruposUnicosPlanilha.has(chaveNorm)) {
        gruposUnicosPlanilha.set(chaveNorm, nomeCap)
      }
    }

    for (const [chaveNorm, nomeCap] of gruposUnicosPlanilha.entries()) {
      if (!mapaGruposPorNome.has(chaveNorm)) {
        try {
          const recG = new Record(gruposCol, {
            nome: nomeCap,
            marca: 'Todas',
            ativo: true,
            ordem: 0,
            observacoes: 'Catálogo oficial de despesas',
          })
          app.save(recG)
          mapaGruposPorNome.set(chaveNorm, recG)
          console.log(`[0162] Grupo criado: ${nomeCap}`)
        } catch (eCriaG) {
          console.log(`[0162] Erro ao criar grupo ${nomeCap}:`, eCriaG)
        }
      } else {
        const recG = mapaGruposPorNome.get(chaveNorm)
        if (recG.getString('nome') !== nomeCap) {
          try {
            recG.set('nome', nomeCap)
            app.save(recG)
          } catch (eUpG) {}
        }
      }
    }

    // 2. SINCRONIZAR DESCRIÇÕES (despesas_descricoes)
    const descricoesCol = app.findCollectionByNameOrId('despesas_descricoes')
    const mapaDescricoesPorChave = new Map() // chaveNormalizadaDesc -> Record
    try {
      const descExistentes = app.findRecordsByFilter('despesas_descricoes', '1 = 1', 'id', 2000, 0)
      for (let i = 0; i < descExistentes.length; i++) {
        const d = descExistentes[i]
        const chaveNorm = normalizarChave(d.getString('descricao_padronizada'))
        if (!mapaDescricoesPorChave.has(chaveNorm)) {
          mapaDescricoesPorChave.set(chaveNorm, d)
        }
      }
    } catch (eD) {
      console.log('[0162] Erro ao listar descrições existentes:', eD)
    }

    for (const item of CATALOGO_ITENS) {
      const nomeDescCap = capitalizarTitulo(item.desc)
      const chaveDescNorm = normalizarChave(nomeDescCap)
      const nomeGrupoCap = capitalizarTitulo(item.grupo)
      const grupoRec = mapaGruposPorNome.get(normalizarChave(nomeGrupoCap))

      if (!mapaDescricoesPorChave.has(chaveDescNorm)) {
        try {
          const recD = new Record(descricoesCol, {
            descricao_padronizada: nomeDescCap,
            grupo_id: grupoRec ? grupoRec.id : null,
            grupos_nomes: [nomeGrupoCap],
            marcas: ['Cacau Show', 'Pingo Doce', 'Under Down', 'Havaianas'],
            lojas_codigos: [
              'L1',
              'L2',
              'L3',
              'L4',
              'L5',
              'L6',
              'L7',
              'L8',
              'L9',
              'L10',
              'L11',
              'CANAIS',
            ],
            codigos_originais: item.cod && item.cod !== 'xxxx' ? item.cod : '',
            variacoes_encontradas: item.desc,
            ativo: true,
            observacoes: 'Catálogo oficial de descrições',
          })
          app.save(recD)
          mapaDescricoesPorChave.set(chaveDescNorm, recD)
          console.log(`[0162] Descrição criada: ${nomeDescCap}`)
        } catch (eCriaD) {
          console.log(`[0162] Erro ao criar descrição ${nomeDescCap}:`, eCriaD)
        }
      } else {
        const recD = mapaDescricoesPorChave.get(chaveDescNorm)
        let alterou = false
        if (recD.getString('descricao_padronizada') !== nomeDescCap) {
          recD.set('descricao_padronizada', nomeDescCap)
          alterou = true
        }
        if (grupoRec && !recD.getString('grupo_id')) {
          recD.set('grupo_id', grupoRec.id)
          alterou = true
        }
        const codOrig = recD.getString('codigos_originais')
        if (!codOrig && item.cod && item.cod !== 'xxxx') {
          recD.set('codigos_originais', item.cod)
          alterou = true
        }
        if (alterou) {
          try {
            app.save(recD)
          } catch (eUpD) {}
        }
      }
    }

    // 3. SINCRONIZAR FORNECEDORES (despesas_fornecedores)
    // Regra: Fornecedores presentes em mais de um grupo ficam cadastrados UMA vez com presença nos grupos (ex.: Chocodoce)
    const fornecedoresCol = app.findCollectionByNameOrId('despesas_fornecedores')
    const mapaFornecedoresPorChave = new Map() // chaveNormalizadaNome -> Record
    try {
      const fornExistentes = app.findRecordsByFilter(
        'despesas_fornecedores',
        '1 = 1',
        'id',
        3000,
        0,
      )
      for (let i = 0; i < fornExistentes.length; i++) {
        const f = fornExistentes[i]
        const chaveNorm = normalizarChave(f.getString('nome_padronizado'))
        if (!mapaFornecedoresPorChave.has(chaveNorm)) {
          mapaFornecedoresPorChave.set(chaveNorm, f)
        }
      }
    } catch (eF) {
      console.log('[0162] Erro ao listar fornecedores existentes:', eF)
    }

    // Agrupa fornecedores da planilha por nome normalizado
    const mapaFornecAgrupado = new Map() // chaveNorm -> { nomeCap, marcas: Set, variacoes: Set }
    for (const fItem of CATALOGO_FORNECEDORES) {
      const nomeCap = capitalizarTitulo(fItem.nome)
      const chaveNorm = normalizarChave(nomeCap)
      if (!mapaFornecAgrupado.has(chaveNorm)) {
        mapaFornecAgrupado.set(chaveNorm, {
          nomeCap,
          marcas: new Set(),
          variacoes: new Set(),
        })
      }
      const entry = mapaFornecAgrupado.get(chaveNorm)
      entry.marcas.add(fItem.grupo)
      entry.variacoes.add(fItem.nome)
    }

    for (const [chaveNorm, entry] of mapaFornecAgrupado.entries()) {
      if (!mapaFornecedoresPorChave.has(chaveNorm)) {
        try {
          const recF = new Record(fornecedoresCol, {
            nome_padronizado: entry.nomeCap,
            cnpj: '',
            contato: '',
            marcas: Array.from(entry.marcas),
            lojas_codigos: [],
            variacoes_encontradas: Array.from(entry.variacoes).join('; '),
            ativo: true,
            observacoes: 'Catálogo oficial de fornecedores por grupo de lojas',
          })
          app.save(recF)
          mapaFornecedoresPorChave.set(chaveNorm, recF)
          console.log(
            `[0162] Fornecedor criado: ${entry.nomeCap} (${Array.from(entry.marcas).join(', ')})`,
          )
        } catch (eCriaF) {
          console.log(`[0162] Erro ao criar fornecedor ${entry.nomeCap}:`, eCriaF)
        }
      } else {
        const recF = mapaFornecedoresPorChave.get(chaveNorm)
        let alterou = false
        if (recF.getString('nome_padronizado') !== entry.nomeCap) {
          recF.set('nome_padronizado', entry.nomeCap)
          alterou = true
        }
        // Incorpora marcas da planilha que possam faltar
        let marcasAtuais = []
        try {
          const mRaw = recF.get('marcas')
          if (Array.isArray(mRaw)) marcasAtuais = [...mRaw]
        } catch (_) {}
        const setMarcas = new Set(marcasAtuais)
        let adicionouMarca = false
        for (const m of entry.marcas) {
          if (!setMarcas.has(m)) {
            setMarcas.add(m)
            adicionouMarca = true
          }
        }
        if (adicionouMarca) {
          recF.set('marcas', Array.from(setMarcas))
          alterou = true
        }
        if (alterou) {
          try {
            app.save(recF)
          } catch (eUpF) {}
        }
      }
    }

    // 4. REMAPEAMENTO IDEMPOTENTE DE despesas_lancamentos
    // Realoca lançamentos apontando grupo_id e descricao_id corretos sem alterar NENHUM valor
    console.log('[0162] Iniciando remapeamento de despesas_lancamentos...')
    try {
      const lancamentos = app.findRecordsByFilter('despesas_lancamentos', '1 = 1', 'id', 20000, 0)
      let remapCount = 0

      for (let i = 0; i < lancamentos.length; i++) {
        const lanc = lancamentos[i]
        let alterou = false

        // Nome de texto do lançamento para buscar a descrição equivalente
        const nomeTexto = lanc.getString('fornecedor_nome') || lanc.getString('observacao') || ''
        const chaveTextoNorm = normalizarChave(nomeTexto)

        // Se for despesa e não tiver descricao_id associada
        if (!lanc.getString('descricao_id') && chaveTextoNorm) {
          // 1º Tenta casamento direto pelo mapa de descrições
          let descAlvo = mapaDescricoesPorChave.get(chaveTextoNorm)

          // 2º Se não achou exato, busca por prefixo/inclusão (ex: "Água (Serviço de Abastecimento)" casa com "Água")
          if (!descAlvo) {
            for (const [k, d] of mapaDescricoesPorChave.entries()) {
              if (
                k === chaveTextoNorm ||
                k.startsWith(chaveTextoNorm) ||
                chaveTextoNorm.startsWith(k)
              ) {
                descAlvo = d
                break
              }
            }
          }

          if (descAlvo) {
            lanc.set('descricao_id', descAlvo.id)
            const gId = descAlvo.getString('grupo_id')
            if (gId && lanc.getString('grupo_id') !== gId) {
              lanc.set('grupo_id', gId)
            }
            alterou = true
            remapCount++
          }
        } else if (lanc.getString('descricao_id')) {
          // Se já tem descricao_id mas o grupo_id está vazio ou divergente do cadastro padronizado
          const descId = lanc.getString('descricao_id')
          try {
            const descRec = app.findRecordById('despesas_descricoes', descId)
            const grupoIdPadrao = descRec.getString('grupo_id')
            if (grupoIdPadrao && lanc.getString('grupo_id') !== grupoIdPadrao) {
              lanc.set('grupo_id', grupoIdPadrao)
              alterou = true
            }
          } catch (_) {}
        }

        // Se for fornecedor e o fornecedor_id estiver associado, sincroniza nome com Title Case se necessário
        if (lanc.getString('fornecedor_id')) {
          const fId = lanc.getString('fornecedor_id')
          try {
            const fRec = app.findRecordById('despesas_fornecedores', fId)
            const nomeFornPadrao = fRec.getString('nome_padronizado')
            if (nomeFornPadrao && lanc.getString('fornecedor_nome') !== nomeFornPadrao) {
              lanc.set('fornecedor_nome', nomeFornPadrao)
              alterou = true
            }
          } catch (_) {}
        }

        if (alterou) {
          app.save(lanc)
        }
      }
      console.log(`[0162] Remapeamento concluído: ${remapCount} lançamentos atualizados.`)
    } catch (eRemap) {
      console.log('[0162] Erro durante remapeamento de despesas_lancamentos:', eRemap)
    }

    // 5. VALIDAÇÃO DE CONFERÊNCIA CENTAVO A CENTAVO (ANTES VS DEPOIS)
    const totaisDepois = {}
    let qtdLancDepois = 0
    let somaGeralDepois = 0
    try {
      const lancsDepois = app.findRecordsByFilter('despesas_lancamentos', '1 = 1', 'id', 20000, 0)
      qtdLancDepois = lancsDepois.length
      for (let i = 0; i < lancsDepois.length; i++) {
        const l = lancsDepois[i]
        const lojaId = l.getString('loja_id')
        const comp =
          l.getString('competencia') ||
          l.getInt('ano') + '-' + String(l.getInt('mes')).padStart(2, '0')
        const val = l.getFloat('valor')
        const chave = lojaId + '||' + comp
        totaisDepois[chave] = (totaisDepois[chave] || 0) + val
        somaGeralDepois += val
      }

      // Validar conferência centavo a centavo
      let divergencias = 0
      const todasChaves = new Set([...Object.keys(totaisAntes), ...Object.keys(totaisDepois)])
      for (const ch of todasChaves) {
        const vAntes = totaisAntes[ch] || 0
        const vDepois = totaisDepois[ch] || 0
        const diff = Math.abs(vAntes - vDepois)
        if (diff > 0.009) {
          console.log(
            `[0162] ALERTA DIVERGÊNCIA: chave ${ch} antes=${vAntes.toFixed(2)}, depois=${vDepois.toFixed(2)} (dif=${diff.toFixed(2)})`,
          )
          divergencias++
        }
      }

      if (divergencias === 0 && Math.abs(somaGeralAntes - somaGeralDepois) < 0.01) {
        console.log(
          `[0162] SUCESSO: Totais por loja × mês batem CENTAVO A CENTAVO (${somaGeralDepois.toFixed(2)} vs ${somaGeralAntes.toFixed(2)}). Nenhuma alteração de valor!`,
        )
      } else {
        throw new Error(
          `[0162] FALHA DE CONFERÊNCIA: ${divergencias} divergências encontradas! Soma antes: ${somaGeralAntes}, soma depois: ${somaGeralDepois}`,
        )
      }
    } catch (eConf) {
      console.log('[0162] Erro na validação de totais:', eConf)
      throw eConf
    }
  },
  (app) => {
    // Migração de dados idempotente: down migration noop
  },
)
