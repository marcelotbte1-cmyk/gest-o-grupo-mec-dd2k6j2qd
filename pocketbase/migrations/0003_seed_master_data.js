migrate(
  (app) => {
    const empresasCol = app.findCollectionByNameOrId('empresas')
    const lojasCol = app.findCollectionByNameOrId('lojas')
    const pdvsCol = app.findCollectionByNameOrId('pdvs')
    const meiosCol = app.findCollectionByNameOrId('meios_pagamento')
    const lojaMeiosCol = app.findCollectionByNameOrId('loja_meios_pagamento')
    const contasCol = app.findCollectionByNameOrId('contas_bancarias')
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')
    const usuariosLojasCol = app.findCollectionByNameOrId('usuarios_lojas')
    const configCol = app.findCollectionByNameOrId('configuracoes_loja')
    const regrasCol = app.findCollectionByNameOrId('regras')

    // 1. Criar/Garantir Usuário Administrador Principal
    let adminUser
    try {
      adminUser = app.findFirstRecordByData('_pb_users_auth_', 'email', 'marcelotbte1@gmail.com')
    } catch (_) {
      adminUser = new Record(usersCol)
      adminUser.set('email', 'marcelotbte1@gmail.com')
      adminUser.set('name', 'Marcelo (Administrador Grupo MeC)')
      adminUser.setPassword('Skip@Pass')
      adminUser.setVerified(true)
      app.save(adminUser)
    }

    // Criar Usuários Representativos por perfil
    const defaultUsers = [
      { email: 'financeiro@grupomec.com.br', name: 'Coordenação Financeira', perfil: 'Financeiro' },
      {
        email: 'auxiliar.fin@grupomec.com.br',
        name: 'Auxiliar Financeiro',
        perfil: 'Auxiliar financeiro',
      },
      {
        email: 'gerente.loja1@grupomec.com.br',
        name: 'Cesar (Gerente Loja 01)',
        perfil: 'Gerente',
        lojaCodigo: 'Loja 01',
      },
      {
        email: 'funcionario.loja1@grupomec.com.br',
        name: 'Operador Loja 01',
        perfil: 'Funcionário',
        lojaCodigo: 'Loja 01',
      },
      {
        email: 'gerente.loja2@grupomec.com.br',
        name: 'Vinicius (Gerente Loja 02)',
        perfil: 'Gerente',
        lojaCodigo: 'Loja 02',
      },
      {
        email: 'gerente.loja3@grupomec.com.br',
        name: 'Thaisa (Gerente Loja 03)',
        perfil: 'Gerente',
        lojaCodigo: 'Loja 03',
      },
      {
        email: 'gerente.loja4@grupomec.com.br',
        name: 'Mariana (Gerente Loja 04)',
        perfil: 'Gerente',
        lojaCodigo: 'Loja 04',
      },
      {
        email: 'gerente.loja6@grupomec.com.br',
        name: 'Claudia (Gerente Loja 06)',
        perfil: 'Gerente',
        lojaCodigo: 'Loja 06',
      },
    ]

    const createdUserRecords = {}
    for (const u of defaultUsers) {
      try {
        createdUserRecords[u.email] = app.findFirstRecordByData('_pb_users_auth_', 'email', u.email)
      } catch (_) {
        const rec = new Record(usersCol)
        rec.set('email', u.email)
        rec.set('name', u.name)
        rec.setPassword('Skip@Pass')
        rec.setVerified(true)
        app.save(rec)
        createdUserRecords[u.email] = rec
      }
    }

    // 2. Empresas (11 CNPJs do Grupo MeC)
    const empresasData = [
      {
        cnpj: '14.497.797/0001-99',
        razao: 'Chocotau Comércio de Produtos Alimentícios Ltda. ME.',
        fantasia: 'Cacau Show Taubaté Shopping',
        obs: 'Loja de Shopping',
      },
      {
        cnpj: '15.380.688/0001-50',
        razao: 'Chococentro Comércio de Produtos Alimentícios Ltda. ME.',
        fantasia: 'Cacau Show Centro I',
        obs: 'Loja de Rua',
      },
      {
        cnpj: '16.923.729/0001-70',
        razao: 'Fortau Comércio de Vestuários Ltda. ME.',
        fantasia: 'Under Down',
        obs: 'Loja de Shopping',
      },
      {
        cnpj: '39.780.915/0001-00',
        razao: 'MCTau Comércio de Calçados Ltda. ME.',
        fantasia: 'Havaianas Taubaté Shopping',
        obs: 'Loja de Shopping',
      },
      {
        cnpj: '18.529.408/0001-10',
        razao: 'Chocopinda Comercio de Produtos Alimentícios Ltda. ME.',
        fantasia: 'Cacau Show Shopping Patio Pinda',
        obs: 'Loja de Shopping',
      },
      {
        cnpj: '24.703.991/0001-37',
        razao: 'Rimadoce Comércio de Produtos Alimentícios Ltda. ME.',
        fantasia: 'Pingo Doce Taubate Shopping',
        obs: 'Loja de Shopping',
      },
      {
        cnpj: '25.159.006/0001-37',
        razao: 'Chocowhinter Comércio de Produtos Alimentícios Ltda. – ME',
        fantasia: 'Cacau Show Taubaté Centro II',
        obs: 'Loja de Rua',
      },
      {
        cnpj: '43.960.410/0001-97',
        razao: 'Chocosanta Comércio de Produtos Alimentícios Ltda. – ME',
        fantasia: 'Cacau Show Santa Teresinha',
        obs: 'Loja de Rua',
      },
      {
        cnpj: '43.872.256/0001-00',
        razao: 'MCentro Comércio de Calçados Ltda. ME.',
        fantasia: 'Havaianas Taubaté Centro',
        obs: 'Loja de Rua',
      },
      {
        cnpj: '46.924.736/0001-57',
        razao: 'MCPinda Comércio de Calçados Ltda. ME.',
        fantasia: 'Havaianas Shopping Patio Pinda',
        obs: 'Loja de Shopping',
      },
      {
        cnpj: '66.799.813/0001-00',
        razao: 'Rimacentro Doceria Ltda. ME.',
        fantasia: 'Pingo Doce taubaté Centro',
        obs: 'Loja de Rua',
      },
    ]

    const empresaRecords = {}
    for (const ed of empresasData) {
      let rec
      try {
        rec = app.findFirstRecordByData('empresas', 'cnpj', ed.cnpj)
      } catch (_) {
        rec = new Record(empresasCol)
        rec.set('cnpj', ed.cnpj)
        rec.set('razao_social', ed.razao)
        rec.set('nome_fantasia', ed.fantasia)
        rec.set('status', 'Ativo')
        rec.set('observacoes', ed.obs)
        app.save(rec)
      }
      empresaRecords[ed.cnpj] = rec
    }

    // 3. Lojas (11 Lojas com parametrizações exatas da planilha)
    const lojasData = [
      {
        codigo: 'Loja 01',
        cnpj: '14.497.797/0001-99',
        nome: 'Cacau Show Taubaté Shopping',
        segmento: 'Franquia Cacau Show',
        local_tipo: 'Loja de Shopping',
        cidade: 'Taubaté/SP',
        gerente: 'Cesar',
        responsavel: 'Funcionário',
        caixas: 3,
        gis: 0.7,
        telemetria: true,
        fornecedor: false,
        pdvs: [
          { codigo: 'PDV01', fornecedor: 'Software Show', fundo: 200 },
          { codigo: 'PDV02', fornecedor: 'Software Show', fundo: 500 },
          { codigo: 'PDV03', fornecedor: 'Software Show', fundo: 500 },
        ],
        conta: { banco: 'Itaú', agencia: '1801', conta: '97855-0' },
      },
      {
        codigo: 'Loja 02',
        cnpj: '15.380.688/0001-50',
        nome: 'Cacau Show Centro I',
        segmento: 'Franquia Cacau Show',
        local_tipo: 'Loja de Rua',
        cidade: 'Taubaté/SP',
        gerente: 'Vinicius',
        responsavel: 'Funcionário',
        caixas: 3,
        gis: null,
        telemetria: true,
        fornecedor: false,
        pdvs: [
          { codigo: 'PDV01', fornecedor: 'Software Show', fundo: 200 },
          { codigo: 'PDV02', fornecedor: 'Software Show', fundo: 500 },
        ],
        conta: { banco: 'Itaú', agencia: '1801', conta: '97854-3' },
      },
      {
        codigo: 'Loja 03',
        cnpj: '16.923.729/0001-70',
        nome: 'Under Down',
        segmento: 'Multimarcas Vestuário',
        local_tipo: 'Loja de Shopping',
        cidade: 'Taubaté/SP',
        gerente: 'Thaisa',
        responsavel: 'Funcionário',
        caixas: 1,
        gis: 0.7,
        telemetria: false,
        fornecedor: false,
        pdvs: [{ codigo: 'PDV01', fornecedor: 'Gestão Click', fundo: 200 }],
        conta: { banco: 'Itaú', agencia: '1801', conta: '97856-8' },
      },
      {
        codigo: 'Loja 04',
        cnpj: '39.780.915/0001-00',
        nome: 'Havaianas Taubaté Shopping',
        segmento: 'Franquia da Havaianas',
        local_tipo: 'Loja de Shopping',
        cidade: 'Taubaté/SP',
        gerente: 'Mariana',
        responsavel: 'Funcionário',
        caixas: 2,
        gis: 0.7,
        telemetria: false,
        fornecedor: false,
        pdvs: [{ codigo: 'PDV01', fornecedor: 'CIGAM', fundo: 200 }],
        conta: { banco: 'Itaú', agencia: '1801', conta: '97840-2' },
      },
      {
        codigo: 'Loja 05',
        cnpj: '18.529.408/0001-10',
        nome: 'Cacau Show Shopping Patio Pinda',
        segmento: 'Franquia Cacau Show',
        local_tipo: 'Loja de Shopping',
        cidade: 'Pindamonhangaba/SP',
        gerente: 'Márcia',
        responsavel: 'Funcionário',
        caixas: 2,
        gis: 0.7,
        telemetria: true,
        fornecedor: false,
        pdvs: [
          { codigo: 'PDV01', fornecedor: 'Software Show', fundo: 1000 },
          { codigo: 'PDV02', fornecedor: 'Software Show', fundo: 200 },
        ],
        conta: { banco: 'Itaú', agencia: '1801', conta: '97852-7' },
      },
      {
        codigo: 'Loja 06',
        cnpj: '24.703.991/0001-37',
        nome: 'Pingo Doce Taubate Shopping',
        segmento: 'Doceria e Cafeteria',
        local_tipo: 'Loja de Shopping',
        cidade: 'Taubaté/SP',
        gerente: 'Claudia',
        responsavel: 'Funcionário',
        caixas: 1,
        gis: 0.7,
        telemetria: false,
        fornecedor: true,
        pdvs: [{ codigo: 'PDV01', fornecedor: 'Datacaixa', fundo: 1000 }],
        conta: { banco: 'Itaú', agencia: '1801', conta: '97930-1' },
      },
      {
        codigo: 'Loja 07',
        cnpj: '25.159.006/0001-37',
        nome: 'Cacau Show Taubaté Centro II',
        segmento: 'Franquia Cacau Show',
        local_tipo: 'Loja de Rua',
        cidade: 'Taubaté/SP',
        gerente: 'Vinicius',
        responsavel: 'Funcionário',
        caixas: 2,
        gis: null,
        telemetria: true,
        fornecedor: false,
        pdvs: [
          { codigo: 'PDV01', fornecedor: 'Software Show', fundo: 1000 },
          { codigo: 'PDV02', fornecedor: 'Software Show', fundo: 200 },
        ],
        conta: { banco: 'Itaú', agencia: '1801', conta: '97853-5' },
      },
      {
        codigo: 'Loja 08',
        cnpj: '43.960.410/0001-97',
        nome: 'Cacau Show Santa Teresinha',
        segmento: 'Franquia Cacau Show',
        local_tipo: 'Loja de Rua',
        cidade: 'Taubaté/SP',
        gerente: 'Ninive',
        responsavel: 'Funcionário',
        caixas: 2,
        gis: null,
        telemetria: true,
        fornecedor: false,
        pdvs: [
          { codigo: 'PDV01', fornecedor: 'Software Show', fundo: 1000 },
          { codigo: 'PDV02', fornecedor: 'Software Show', fundo: 200 },
        ],
        conta: { banco: 'Itaú', agencia: '1801', conta: '97843-6' },
      },
      {
        codigo: 'Loja 09',
        cnpj: '43.872.256/0001-00',
        nome: 'Havaianas Taubaté Centro',
        segmento: 'Franquia da Havaianas',
        local_tipo: 'Loja de Rua',
        cidade: 'Taubaté/SP',
        gerente: 'Julia',
        responsavel: 'Funcionário',
        caixas: 1,
        gis: null,
        telemetria: false,
        fornecedor: false,
        pdvs: [{ codigo: 'PDV01', fornecedor: 'CIGAM', fundo: 200 }],
        conta: { banco: 'Itaú', agencia: '1801', conta: '97842-8' },
      },
      {
        codigo: 'Loja 10',
        cnpj: '46.924.736/0001-57',
        nome: 'Havaianas Shopping Patio Pinda',
        segmento: 'Franquia da Havaianas',
        local_tipo: 'Loja de Shopping',
        cidade: 'Pindamonhangaba/SP',
        gerente: 'Jennifer',
        responsavel: 'Funcionário',
        caixas: 1,
        gis: 0.7,
        telemetria: false,
        fornecedor: false,
        pdvs: [{ codigo: 'PDV01', fornecedor: 'CIGAM', fundo: 200 }],
        conta: { banco: 'Itaú', agencia: '1801', conta: '97841-0' },
      },
      {
        codigo: 'Loja 11',
        cnpj: '66.799.813/0001-00',
        nome: 'Pingo Doce taubaté Centro',
        segmento: 'Doceria e Cafeteria',
        local_tipo: 'Loja de Rua',
        cidade: 'Taubaté/SP',
        gerente: 'Flavia',
        responsavel: 'Funcionário',
        caixas: 1,
        gis: null,
        telemetria: false,
        fornecedor: true,
        pdvs: [{ codigo: 'PDV01', fornecedor: 'Datacaixa', fundo: 1000 }],
        conta: { banco: 'Itaú', agencia: '1801', conta: '97230-6' },
      },
    ]

    const lojaRecords = {}
    for (const ld of lojasData) {
      let rec
      try {
        rec = app.findFirstRecordByData('lojas', 'codigo', ld.codigo)
      } catch (_) {
        rec = new Record(lojasCol)
        rec.set('codigo', ld.codigo)
        rec.set('empresa_id', empresaRecords[ld.cnpj].id)
        rec.set('nome', ld.nome)
        rec.set('segmento', ld.segmento)
        rec.set('local_tipo', ld.local_tipo)
        rec.set('cidade', ld.cidade)
        rec.set('gerente', ld.gerente)
        rec.set('responsavel_fechamento', ld.responsavel)
        rec.set('qtd_caixas', ld.caixas)
        rec.set('percentual_gis', ld.gis)
        rec.set('modulo_telemetria', ld.telemetria)
        rec.set('modulo_fornecedor', ld.fornecedor)
        app.save(rec)
      }
      lojaRecords[ld.codigo] = rec

      // Criar PDVs da loja
      for (const p of ld.pdvs) {
        try {
          app.findFirstRecordByFilter('pdvs', `loja_id = '${rec.id}' && codigo = '${p.codigo}'`)
        } catch (_) {
          const pdvRec = new Record(pdvsCol)
          pdvRec.set('loja_id', rec.id)
          pdvRec.set('codigo', p.codigo)
          pdvRec.set('fornecedor', p.fornecedor)
          pdvRec.set('fundo_fixo', p.fundo)
          pdvRec.set('ativo', true)
          app.save(pdvRec)
        }
      }

      // Criar Conta Bancária Itaú
      try {
        app.findFirstRecordByFilter(
          'contas_bancarias',
          `loja_id = '${rec.id}' && conta = '${ld.conta.conta}'`,
        )
      } catch (_) {
        const contaRec = new Record(contasCol)
        contaRec.set('loja_id', rec.id)
        contaRec.set('banco', ld.conta.banco)
        contaRec.set('agencia', ld.conta.agencia)
        contaRec.set('conta', ld.conta.conta)
        contaRec.set('tipo_conta', 'Corrente')
        contaRec.set('cnpj_titular', ld.cnpj)
        app.save(contaRec)
      }
    }

    // 4. Vincular Administrador a todas as lojas
    for (const ld of lojasData) {
      const lojaRec = lojaRecords[ld.codigo]
      try {
        app.findFirstRecordByFilter(
          'usuarios_lojas',
          `usuario_id = '${adminUser.id}' && loja_id = '${lojaRec.id}'`,
        )
      } catch (_) {
        const ulRec = new Record(usuariosLojasCol)
        ulRec.set('usuario_id', adminUser.id)
        ulRec.set('loja_id', lojaRec.id)
        ulRec.set('perfil', 'Administrador')
        ulRec.set('loja_principal', ld.codigo === 'Loja 01')
        ulRec.set('ativo', true)
        app.save(ulRec)
      }

      // Financeiro e Auxiliar autorizados em todas as lojas
      const finUser = createdUserRecords['financeiro@grupomec.com.br']
      try {
        app.findFirstRecordByFilter(
          'usuarios_lojas',
          `usuario_id = '${finUser.id}' && loja_id = '${lojaRec.id}'`,
        )
      } catch (_) {
        const ul = new Record(usuariosLojasCol)
        ul.set('usuario_id', finUser.id)
        ul.set('loja_id', lojaRec.id)
        ul.set('perfil', 'Financeiro')
        ul.set('loja_principal', ld.codigo === 'Loja 01')
        ul.set('ativo', true)
        app.save(ul)
      }

      const auxUser = createdUserRecords['auxiliar.fin@grupomec.com.br']
      try {
        app.findFirstRecordByFilter(
          'usuarios_lojas',
          `usuario_id = '${auxUser.id}' && loja_id = '${lojaRec.id}'`,
        )
      } catch (_) {
        const ul = new Record(usuariosLojasCol)
        ul.set('usuario_id', auxUser.id)
        ul.set('loja_id', lojaRec.id)
        ul.set('perfil', 'Auxiliar financeiro')
        ul.set('loja_principal', ld.codigo === 'Loja 01')
        ul.set('ativo', true)
        app.save(ul)
      }
    }

    // Vincular usuários de loja específica
    for (const u of defaultUsers) {
      if (u.lojaCodigo) {
        const userRec = createdUserRecords[u.email]
        const lojaRec = lojaRecords[u.lojaCodigo]
        try {
          app.findFirstRecordByFilter(
            'usuarios_lojas',
            `usuario_id = '${userRec.id}' && loja_id = '${lojaRec.id}'`,
          )
        } catch (_) {
          const ul = new Record(usuariosLojasCol)
          ul.set('usuario_id', userRec.id)
          ul.set('loja_id', lojaRec.id)
          ul.set('perfil', u.perfil)
          ul.set('loja_principal', true)
          ul.set('ativo', true)
          app.save(ul)
        }
      }
    }

    // 5. Catálogo Global de Meios de Pagamento
    const catalogoMeios = [
      { nome: 'Dinheiro', categoria: 'Dinheiro', operador: 'Itau' },
      { nome: 'PIX SITEF', categoria: 'PIX', operador: 'Itau' },
      { nome: 'Débito SITEF', categoria: 'Débito', operador: 'Cielo' },
      { nome: 'Crédito SITEF', categoria: 'Crédito', operador: 'Cielo' },
      { nome: 'PIX Rede/Link/POS', categoria: 'PIX', operador: 'Rede' },
      { nome: 'Débito Rede/Link/POS', categoria: 'Débito', operador: 'Rede' },
      { nome: 'Crédito Rede/Link/POS', categoria: 'Crédito', operador: 'Rede' },
      { nome: 'PIX CNPJ', categoria: 'PIX', operador: 'Itau' },
      { nome: 'PIX', categoria: 'PIX', operador: 'Itau' },
      { nome: 'Alelo/Voucher', categoria: 'Voucher/Benefício', operador: 'Alelo' },
      { nome: 'Alelo Refeição', categoria: 'Voucher/Benefício', operador: 'Alelo' },
      { nome: 'Ticket', categoria: 'Voucher/Benefício', operador: 'Ticket' },
      { nome: 'Pluxee', categoria: 'Voucher/Benefício', operador: 'Pluxee' },
      { nome: 'VR', categoria: 'Voucher/Benefício', operador: 'VR' },
      { nome: 'Voucher', categoria: 'Voucher/Benefício', operador: 'Loja' },
      { nome: 'iFood', categoria: 'Ecommerce', operador: 'iFood' },
      { nome: 'Vale Presente/Cashback', categoria: 'Voucher/Benefício', operador: 'Loja' },
      { nome: 'Linx Gift Card / Vale Presente', categoria: 'Voucher/Benefício', operador: 'Loja' },
      { nome: 'Ecommerce', categoria: 'Ecommerce', operador: 'Itau' },
      { nome: 'Moedas', categoria: 'Outro', operador: 'Loja' },
      { nome: 'Consumo Funcionários', categoria: 'Interno', operador: 'Loja' },
      { nome: 'Corporativo c/ Nf', categoria: 'Interno', operador: 'Loja' },
      { nome: 'Corporativo s/ Nf', categoria: 'Interno', operador: 'Loja' },
      { nome: 'Gremios', categoria: 'Interno', operador: 'Loja' },
      { nome: 'Mazza dinheiro', categoria: 'Dinheiro', operador: 'Itau' },
      { nome: 'Mazza Pix POS / LINK / CNPJ', categoria: 'PIX', operador: 'Rede' },
      { nome: 'Mazza debito POS / LINK', categoria: 'Débito', operador: 'Rede' },
      { nome: 'MAZZA crédito POS / LINK', categoria: 'Crédito', operador: 'Rede' },
      { nome: 'MAZZA vale Presente', categoria: 'Voucher/Benefício', operador: 'Itau' },
      { nome: 'Cielo Débito', categoria: 'Débito', operador: 'Cielo' },
      { nome: 'Cielo Crédito', categoria: 'Crédito', operador: 'Cielo' },
      { nome: 'Cartão Deb', categoria: 'Débito', operador: 'Rede' },
      { nome: 'Cartão Cred', categoria: 'Crédito', operador: 'Rede' },
      { nome: 'Cartão Credito Parcelado', categoria: 'Crédito', operador: 'Rede' },
      { nome: 'Visa/Elo Deb', categoria: 'Débito', operador: 'Rede' },
      { nome: 'Master Deb', categoria: 'Débito', operador: 'Rede' },
      { nome: 'Visa/Elo Cred 1X', categoria: 'Crédito', operador: 'Rede' },
      { nome: 'Visa/Elocred 2X', categoria: 'Crédito', operador: 'Rede' },
      { nome: 'Visa/Elo Cred 3X', categoria: 'Crédito', operador: 'Rede' },
      { nome: 'Master Cred 1X', categoria: 'Crédito', operador: 'Rede' },
      { nome: 'Master Cred 2X', categoria: 'Crédito', operador: 'Rede' },
      { nome: 'Master Cred 3X', categoria: 'Crédito', operador: 'Rede' },
      { nome: 'Cartões Maiores Que 6X', categoria: 'Crédito', operador: 'Rede' },
      { nome: 'Outros/American/Dinners', categoria: 'Crédito', operador: 'American' },
      { nome: 'Pix Cnpj / Cielo', categoria: 'PIX', operador: 'Itau' },
      { nome: 'Pix Qr Code - Rede', categoria: 'PIX', operador: 'Itau' },
      { nome: 'Boletos/Consumo', categoria: 'Interno', operador: 'Loja' },
      { nome: 'Boletos/Promissórias', categoria: 'Outro', operador: 'Loja' },
      { nome: 'Cheques', categoria: 'Outro', operador: 'Loja' },
      { nome: 'Vale Omini', categoria: 'Voucher/Benefício', operador: 'Loja' },
      { nome: 'Devoluções Omni', categoria: 'Voucher/Benefício', operador: 'Loja' },
    ]

    const meioRecords = {}
    for (const m of catalogoMeios) {
      let rec
      try {
        rec = app.findFirstRecordByData('meios_pagamento', 'nome', m.nome)
      } catch (_) {
        rec = new Record(meiosCol)
        rec.set('nome', m.nome)
        rec.set('categoria', m.categoria)
        rec.set('operador', m.operador)
        rec.set('ativo', true)
        app.save(rec)
      }
      meioRecords[m.nome] = rec
    }

    // 6. Configurar Meios de Pagamento por Loja (amostra representativa para MVP e todas as 11)
    const defaultMeiosCacau = [
      'Dinheiro',
      'PIX SITEF',
      'Débito SITEF',
      'Crédito SITEF',
      'PIX Rede/Link/POS',
      'Débito Rede/Link/POS',
      'Crédito Rede/Link/POS',
      'PIX CNPJ',
      'Alelo/Voucher',
      'iFood',
      'Vale Presente/Cashback',
      'Ecommerce',
      'Moedas',
    ]
    const defaultMeiosVestuario = [
      'Dinheiro',
      'Visa/Elo Deb',
      'Master Deb',
      'Visa/Elo Cred 1X',
      'Visa/Elocred 2X',
      'Visa/Elo Cred 3X',
      'Master Cred 1X',
      'Master Cred 2X',
      'Master Cred 3X',
      'Cartões Maiores Que 6X',
      'Outros/American/Dinners',
      'Moedas',
    ]
    const defaultMeiosHavaianas = [
      'Dinheiro',
      'Cartão Deb',
      'Cartão Cred',
      'Cartão Credito Parcelado',
      'Outros/American/Dinners',
      'Pix Cnpj / Cielo',
      'Pix Qr Code - Rede',
      'Linx Gift Card / Vale Presente',
      'Moedas',
    ]
    const defaultMeiosDoceria = [
      'Dinheiro',
      'PIX',
      'Cielo Débito',
      'Cielo Crédito',
      'Ticket',
      'Alelo Refeição',
      'Pluxee',
      'VR',
      'iFood',
      'Voucher',
      'Consumo Funcionários',
      'Moedas',
    ]

    for (const ld of lojasData) {
      const lojaRec = lojaRecords[ld.codigo]
      let meiosList = defaultMeiosCacau
      if (ld.segmento === 'Multimarcas Vestuário') meiosList = defaultMeiosVestuario
      else if (ld.segmento === 'Franquia da Havaianas') meiosList = defaultMeiosHavaianas
      else if (ld.segmento === 'Doceria e Cafeteria') meiosList = defaultMeiosDoceria

      for (const mNome of meiosList) {
        const meioRec = meioRecords[mNome]
        if (!meioRec) continue
        try {
          app.findFirstRecordByFilter(
            'loja_meios_pagamento',
            `loja_id = '${lojaRec.id}' && meio_pagamento_id = '${meioRec.id}'`,
          )
        } catch (_) {
          const lm = new Record(lojaMeiosCol)
          lm.set('loja_id', lojaRec.id)
          lm.set('meio_pagamento_id', meioRec.id)
          lm.set('ativo', true)
          // "Moedas" e "Consumo Funcionários" não compõem venda
          const naoCompoeVenda = [
            'Moedas',
            'Consumo Funcionários',
            'Boletos/Consumo',
            'Cheques',
          ].includes(mNome)
          lm.set('compoe_venda', !naoCompoeVenda)
          lm.set('conciliar', !naoCompoeVenda)
          lm.set(
            'adquirente',
            mNome.toLowerCase().includes('cielo')
              ? 'Cielo'
              : mNome.toLowerCase().includes('rede')
                ? 'Rede'
                : 'Itau',
          )
          app.save(lm)
        }
      }

      // Configurações da Loja (chaves operacionais)
      const configs = [
        {
          chave: 'tolerancia_fechamento_pdv',
          valor: '1.00',
          descricao: 'Tolerância em R$ para conciliação PDV x Fechamento (R003)',
        },
        {
          chave: 'tolerancia_sobra_falta',
          valor: '0.10',
          descricao: 'Tolerância em R$ para conferência de caixa (R004)',
        },
        {
          chave: 'fundo_fixo_total',
          valor: String(ld.pdvs.reduce((acc, p) => acc + p.fundo, 0)),
          descricao: 'Fundo fixo total configurado da loja',
        },
        {
          chave: 'fluxo_envelope',
          valor: ['Loja 03', 'Loja 06', 'Loja 11'].includes(ld.codigo)
            ? 'entrega_marcelo'
            : 'deposito_bancario',
          descricao: 'Tipo de fluxo do envelope semanal',
        },
        {
          chave: 'comprovante_caixinha_obrigatorio',
          valor: 'true',
          descricao: 'Exigir comprovante em saídas de caixinha',
        },
        { chave: 'temp_min', valor: '22.0', descricao: 'Temperatura mínima normal (°C)' },
        { chave: 'temp_max', valor: '24.8', descricao: 'Temperatura máxima normal (°C)' },
      ]

      for (const c of configs) {
        try {
          app.findFirstRecordByFilter(
            'configuracoes_loja',
            `loja_id = '${lojaRec.id}' && chave = '${c.chave}'`,
          )
        } catch (_) {
          const cRec = new Record(configCol)
          cRec.set('loja_id', lojaRec.id)
          cRec.set('chave', c.chave)
          cRec.set('valor', c.valor)
          cRec.set('descricao', c.descricao)
          app.save(cRec)
        }
      }
    }

    // 7. Motor de Regras - Semear Regras Gerais e Parametrizadas (R001 - R015)
    const regrasGerais = [
      {
        id: 'R001',
        escopo: 'Grupo',
        modulo: 'Fechamento',
        nome: 'Total do Dia',
        gatilho: 'Ao salvar/alterar fechamento',
        logica: 'Somar meios ativos configurados com compõe venda',
        parametro: 'Meios ativos por loja',
        tolerancia: 1.0,
        prioridade: 'Crítica',
        acao_ok: 'Atualizar total do dia automaticamente',
        acao_div: 'Bloquear envio se houver item sem classificação',
      },
      {
        id: 'R002',
        escopo: 'Grupo',
        modulo: 'Fechamento',
        nome: 'Ticket Médio',
        gatilho: 'Ao informar tickets',
        logica: 'Ticket Médio = Total do Dia / Quantidade de Tickets',
        parametro: 'Nenhum',
        tolerancia: null,
        prioridade: 'Alta',
        acao_ok: 'Exibir indicador automaticamente',
        acao_div: 'Alerta se venda > 0 e tickets = 0',
      },
      {
        id: 'R003',
        escopo: 'Grupo',
        modulo: 'Conciliação',
        nome: 'PDV x Fechamento',
        gatilho: 'Após envio do fechamento / importação PDV',
        logica: 'Diferença = Total do Dia - Total do PDV',
        parametro: 'Tolerância monetária',
        tolerancia: 1.0,
        prioridade: 'Crítica',
        acao_ok: 'Status = Conciliado',
        acao_div: 'Status = Divergência e criar ocorrência PDV',
      },
      {
        id: 'R004',
        escopo: 'Grupo',
        modulo: 'Caixa',
        nome: 'Sobra / Falta de Caixa',
        gatilho: 'Ao concluir contagem dinheiro',
        logica: 'Diferença = Contado - Esperado. Positivo = Sobra; Negativo = Falta',
        parametro: 'Tolerância monetária',
        tolerancia: 0.1,
        prioridade: 'Alta',
        acao_ok: 'Status = Conferido',
        acao_div: 'Criar ocorrência Falta de caixa ou Sobra de caixa',
      },
      {
        id: 'R005',
        escopo: 'Grupo',
        modulo: 'Workflow',
        nome: 'Validação antes do Envio',
        gatilho: 'Ao clicar Enviar Fechamento',
        logica: 'Permitir envio somente se campos obrigatórios preenchidos',
        parametro: 'Obrigatoriedade por loja',
        tolerancia: null,
        prioridade: 'Crítica',
        acao_ok: 'Status = Enviado pela loja',
        acao_div: 'Manter Em preenchimento e listar pendências',
      },
      {
        id: 'R006',
        escopo: 'Grupo',
        modulo: 'Workflow',
        nome: 'Fluxo de Status',
        gatilho: 'Ações de workflow',
        logica:
          'Em preenchimento > Enviado > Em conferência > Conciliado/Divergência > Corrigido > Aprovado',
        parametro: 'Perfis autorizados',
        tolerancia: null,
        prioridade: 'Crítica',
        acao_ok: 'Registrar transição e histórico',
        acao_div: 'Bloquear transição não autorizada',
      },
      {
        id: 'R007',
        escopo: 'Grupo',
        modulo: 'Auditoria',
        nome: 'Alteração após Envio',
        gatilho: 'Ao editar fechamento enviado',
        logica: 'Registrar usuário, data/hora, anterior, novo e justificativa obrigatória',
        parametro: 'Perfis autorizados',
        tolerancia: null,
        prioridade: 'Crítica',
        acao_ok: 'Salvar alteração e registrar em auditoria',
        acao_div: 'Bloquear usuário sem permissão',
      },
      {
        id: 'R008',
        escopo: 'Grupo',
        modulo: 'Caixinha',
        nome: 'Saldo da Caixinha',
        gatilho: 'A cada movimentação',
        logica: 'Saldo final = Saldo anterior + Entradas - Saídas',
        parametro: 'Saldo inicial por loja',
        tolerancia: 0.1,
        prioridade: 'Alta',
        acao_ok: 'Atualizar saldo automaticamente',
        acao_div: 'Gerar pendência se saldo inconsistente/negativo',
      },
      {
        id: 'R009',
        escopo: 'Grupo',
        modulo: 'Caixinha',
        nome: 'Comprovantes de Saída',
        gatilho: 'Ao registrar saída',
        logica: 'Quando comprovante for obrigatório, exigir anexo',
        parametro: 'Comprovante obrigatório',
        tolerancia: null,
        prioridade: 'Alta',
        acao_ok: 'Permitir conclusão',
        acao_div: 'Manter pendente e exigir anexo',
      },
      {
        id: 'R010',
        escopo: 'Grupo',
        modulo: 'Caixinha',
        nome: 'Entrada de Moedas',
        gatilho: 'Semanalmente',
        logica: 'Registrar moedas como entrada na caixinha vinculada aos fechamentos',
        parametro: 'Periodicidade = semanal',
        tolerancia: 0.1,
        prioridade: 'Média',
        acao_ok: 'Atualizar saldo da caixinha',
        acao_div: 'Gerar pendência se moeda sem entrada',
      },
      {
        id: 'R011',
        escopo: 'Grupo',
        modulo: 'Adquirentes',
        nome: 'Fechamento x Adquirente',
        gatilho: 'Após importar Cielo/Rede',
        logica: 'Conciliar por loja, data, meio, bandeira, valor e lote',
        parametro: 'Tolerância monetária',
        tolerancia: 0.1,
        prioridade: 'Crítica',
        acao_ok: 'Status = Conciliado',
        acao_div: 'Criar ocorrência Cielo/Rede',
      },
      {
        id: 'R012',
        escopo: 'Grupo',
        modulo: 'Recebíveis',
        nome: 'Recebível Esperado',
        gatilho: 'Transação da adquirente',
        logica: 'Registrar bruto, taxa, líquido e data prevista',
        parametro: 'Taxas/agenda adquirente',
        tolerancia: 0.1,
        prioridade: 'Alta',
        acao_ok: 'Status = Previsto',
        acao_div: 'Marcar Dados incompletos para análise',
      },
      {
        id: 'R013',
        escopo: 'Grupo',
        modulo: 'Banco',
        nome: 'Recebíveis x Itaú',
        gatilho: 'Importar extrato bancário',
        logica: 'Associar crédito a recebível por valor e janela de data',
        parametro: 'Janela de data',
        tolerancia: 0.1,
        prioridade: 'Crítica',
        acao_ok: 'Status = Liquidado/Conciliado',
        acao_div: 'Criar ocorrência Divergência Itaú',
      },
      {
        id: 'R014',
        escopo: 'Grupo',
        modulo: 'Depósito',
        nome: 'Envelope x Crédito Bancário',
        gatilho: 'Ao protocolar depósito',
        logica: 'Comparar valor do envelope com crédito bancário',
        parametro: 'Tolerância monetária',
        tolerancia: 0.1,
        prioridade: 'Alta',
        acao_ok: 'Status = Depositado/Conciliado',
        acao_div: 'Criar ocorrência Depósito divergente',
      },
      {
        id: 'R015',
        escopo: 'Grupo',
        modulo: 'Metas',
        nome: '% Atingimento',
        gatilho: 'Ao atualizar vendas',
        logica: '% Atingimento = Realizado acumulado / Meta vigente',
        parametro: 'Meta por loja/período',
        tolerancia: null,
        prioridade: 'Média',
        acao_ok: 'Atualizar dashboard',
        acao_div: 'Sinalizar ausência de meta',
      },
    ]

    for (const r of regrasGerais) {
      try {
        app.findFirstRecordByData('regras', 'id_regra', r.id)
      } catch (_) {
        const regRec = new Record(regrasCol)
        regRec.set('id_regra', r.id)
        regRec.set('escopo', r.escopo)
        regRec.set('modulo', r.modulo)
        regRec.set('nome', r.nome)
        regRec.set('gatilho', r.gatilho)
        regRec.set('logica', r.logica)
        regRec.set('parametro', r.parametro)
        regRec.set('tolerancia', r.tolerancia)
        regRec.set('prioridade', r.prioridade)
        regRec.set('acao_ok', r.acao_ok)
        regRec.set('acao_divergencia', r.acao_div)
        regRec.set('status', 'Validado')
        app.save(regRec)
      }
    }
  },
  (app) => {
    // rollback
  },
)
