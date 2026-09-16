/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // 1. Ampliar coleção 'colaboradores' com novos campos sem apagar dados
    const colColaboradores = app.findCollectionByNameOrId('colaboradores')
    if (colColaboradores) {
      const helperAdd = (nome) => {
        let has = false
        try {
          colColaboradores.fields.getByName(nome)
          has = true
        } catch (_) {
          has = false
        }
        if (!has) {
          colColaboradores.fields.add(new TextField({ name: nome, required: false }))
        }
      }

      helperAdd('nacionalidade')
      helperAdd('profissao')
      helperAdd('ctps_numero')
      helperAdd('ctps_serie')
      helperAdd('endereco_numero')

      app.save(colColaboradores)
    }

    // 2. Localizar ou criar tipo de documento correspondente
    let tipoTermoId = ''
    try {
      const colTipos = app.findCollectionByNameOrId('rh_tipos_documentos')
      try {
        const existente = app.findFirstRecordByData(
          'rh_tipos_documentos',
          'nome',
          'Termo aditivo de confidencialidade e sigilo',
        )
        tipoTermoId = existente.id
      } catch (_) {
        try {
          const existente2 = app.findFirstRecordByData(
            'rh_tipos_documentos',
            'nome',
            'Termo de Confidencialidade e Sigilo',
          )
          tipoTermoId = existente2.id
        } catch (_) {
          const recTipo = new Record(colTipos)
          recTipo.set('nome', 'Termo de Confidencialidade e Sigilo')
          recTipo.set(
            'descricao',
            'Termo de confidencialidade, sigilo e proteção de dados e informações do Grupo MeC',
          )
          recTipo.set('ativo', true)
          app.save(recTipo)
          tipoTermoId = recTipo.id
        }
      }
    } catch (eTipo) {
      console.log('Aviso ao verificar rh_tipos_documentos:', eTipo)
    }

    // 3. Cadastrar Modelo de Exemplo "Termo de Confidencialidade e Sigilo"
    try {
      const colModelos = app.findCollectionByNameOrId('rh_modelos_documentos')
      let modeloExiste = false
      try {
        app.findFirstRecordByData(
          'rh_modelos_documentos',
          'nome',
          'Termo de Confidencialidade e Sigilo — Modelo Padrão Grupo MeC',
        )
        modeloExiste = true
      } catch (_) {
        modeloExiste = false
      }

      if (!modeloExiste) {
        const recModelo = new Record(colModelos)
        recModelo.set('nome', 'Termo de Confidencialidade e Sigilo — Modelo Padrão Grupo MeC')
        recModelo.set('categoria', 'Termo aditivo de confidencialidade e sigilo')
        if (tipoTermoId) {
          recModelo.set('tipo_documento_id', tipoTermoId)
        }
        recModelo.set('versao', '1.0')
        recModelo.set('ativo', true)
        recModelo.set(
          'conteudo_modelo',
          `TERMO DE CONFIDENCIALIDADE E SIGILO

Pelo presente instrumento particular, as Partes abaixo qualificadas celebram o presente Termo de Confidencialidade e Sigilo, o qual se regerá pela legislação vigente e pelas cláusulas e condições adiante estipuladas:

EMPREGADORA:

{{empresa.razao_social}}, pessoa jurídica de direito privado, regularmente inscrita no CNPJ/MF sob o nº {{empresa.cnpj}}, com sede administrativa, neste ato representada na forma de seus atos constitutivos.

COLABORADOR(A):

{{colaborador.nome}}, nacionalidade: {{colaborador.nacionalidade}}, estado civil: {{colaborador.estado_civil}}, profissão: {{colaborador.profissao}}, portador(a) da Cédula de Identidade RG nº {{colaborador.rg}}, inscrito(a) no CPF/MF sob o nº {{colaborador.cpf}}, portador(a) da CTPS nº {{colaborador.ctps_numero}}, série {{colaborador.ctps_serie}}, residente e domiciliado(a) na {{colaborador.endereco}}, nº {{colaborador.endereco_numero}}, Bairro: {{colaborador.bairro}}, CEP: {{colaborador.cep}}, no município de {{colaborador.cidade}}.

CLÁUSULA PRIMEIRA – DAS INFORMAÇÕES CONFIDENCIAIS

Toda informação disponibilizada ao COLABORADOR, em razão do desempenho de suas funções e atividades, sejam elas verbais e/ou escritas, transmitidas e/ou divulgadas pela empresa, será considerada confidencial, restrita e de propriedade exclusiva desta, dentre elas, mas não se limitando a: informações das empresas e dos sócios, informações de franquia, valores, custos, movimentação de numerário, senhas, métodos e rotinas de trabalho, documentos e quaisquer outras informações transmitidas ao COLABORADOR por qualquer meio físico, verbal, eletrônico ou magnético.

CLÁUSULA SEGUNDA – DA ABRANGÊNCIA

O presente Termo abrange toda e qualquer informação à qual o COLABORADOR tenha acesso, relacionada a todas as empresas administradas por CINTIA MESQUITA LIMA e/ou MARCELO SANTOS REIS, em conjunto ou separadamente, seja essa administração decorrente da composição do quadro societário da empresa, por força da existência de procuração pública nomeando-o(s), ou ainda, pelo exercício da administração de fato, ainda que não formalizada documentalmente, independentemente de serem as informações sigilosas pertencentes à empresa empregadora do COLABORADOR, mas das quais tenha ciência e conhecimento em decorrência do contrato de trabalho mantido com a EMPREGADORA, aplicando-se o mesmo às informações que tenha acesso e que sejam relacionadas aos sócios de qualquer uma dessas empresas.

CLÁUSULA TERCEIRA – DO USO E DA NÃO DIVULGAÇÃO

O COLABORADOR concorda em usar as informações recebidas com o propósito exclusivo de fazer cumprir o estabelecido e acordado no contrato de trabalho, para o estrito desempenho das atividades da empresa. O COLABORADOR que receber quaisquer informações da EMPREGADORA deverá mantê-las sob absoluto sigilo e confidencialidade, obrigando-se a: não usar, divulgar, revelar, ceder a qualquer título, vender, discutir perante terceiros ou dispor das informações confidenciais para nenhuma pessoa, física ou jurídica, e para nenhuma outra finalidade que não seja exclusivamente relacionada ao trabalho desenvolvido pela EMPREGADORA, zelando ainda pela prevenção de extravio ou perda de quaisquer documentos e/ou informações confidenciais, devendo comunicar à EMPREGADORA, imediatamente, a ocorrência de incidentes desta natureza.

CLÁUSULA QUARTA – DAS CÓPIAS E REGISTROS

O COLABORADOR que receber e/ou tiver acesso a qualquer informação fica desde já expressamente proibido de produzir cópias, backup, fotografias, prints ou registros por qualquer meio ou forma de quaisquer dos documentos ou informações a ele fornecidos ou que tenham chegado a seu conhecimento em virtude do contrato de trabalho, além daquelas estritamente imprescindíveis ao desenvolvimento de suas atividades laborais, considerando que todas sejam informações confidenciais, sob pena de incorrer nas responsabilidades previstas neste instrumento. Caso o COLABORADOR, antes da assinatura deste termo, tenha se apropriado de quaisquer documentos, cópias, mídias, fotografias ou qualquer outra informação da empresa, deverá restituí-la de imediato, sob pena de responder civil e criminalmente pela apropriação indevida dos mesmos.

CLÁUSULA QUINTA – DA VIOLAÇÃO E DAS PENALIDADES

O COLABORADOR reconhece e aceita que, na hipótese de violação de quaisquer das cláusulas deste Termo, ou de qualquer forma de descumprimento de seu dever de sigilo, ainda que não descrita explicitamente neste instrumento, estará sujeito às sanções e penalidades legais, inclusive à rescisão do contrato de trabalho por justa causa, nos termos do artigo 482 da Consolidação das Leis do Trabalho (CLT), sem prejuízo da responsabilidade por perdas e danos a que der causa, lucros cessantes, danos diretos e indiretos e quaisquer outros prejuízos, patrimoniais ou morais, que surjam em decorrência deste descumprimento, inclusive de ordem concorrencial, criminal e de responsabilidade civil.

CLÁUSULA SEXTA – DO PRAZO E DA RETROATIVIDADE

O COLABORADOR fica ciente de que as obrigações de confidencialidade, bem como as responsabilidades e obrigações correlatas derivadas do presente Termo, vigorarão a todo tempo, permanecendo integralmente válidas e eficazes inclusive após o desligamento da empresa ou extinção do contrato de trabalho, na medida em que a referida informação confidencial permanecerá sendo de propriedade exclusiva da EMPREGADORA. As disposições deste instrumento aplicam-se retroativamente a qualquer informação já recebida ou acessada pelo COLABORADOR antes da data de sua assinatura.

CLÁUSULA SÉTIMA – DAS DISPOSIÇÕES GERAIS

O presente Termo possui natureza irrevogável e irretratável, obrigando as partes, seus representantes legais, sucessores e cessionários a qualquer título. O seu não cumprimento acarretará todos os efeitos de ordem criminal, civil e administrativa contra seus transgressores.

Taubaté, {{data_atual}}.

______________________________________
{{colaborador.nome}}
Colaborador(a)

______________________________________
{{empresa.razao_social}}
Empregadora`,
        )
        app.save(recModelo)
      }
    } catch (eMod) {
      console.log('Aviso ao semear modelo Termo de Confidencialidade:', eMod)
    }
  },
  (app) => {},
)
