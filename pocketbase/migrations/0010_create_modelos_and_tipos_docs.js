/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // 1. rh_tipos_documentos (nome, descricao, ativo)
    if (!app.hasTable('rh_tipos_documentos')) {
      const colTiposDocs = new Collection({
        name: 'rh_tipos_documentos',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          { name: 'nome', type: 'text', required: true },
          { name: 'descricao', type: 'text' },
          { name: 'ativo', type: 'bool' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: ['CREATE UNIQUE INDEX idx_rh_tipos_docs_nome ON rh_tipos_documentos (nome)'],
      })
      app.save(colTiposDocs)

      // Seed inicial de tipos de documento
      const tiposIniciais = [
        { nome: 'Documento Pessoal', descricao: 'RG, CPF, CNH, Título de Eleitor, Certidão' },
        { nome: 'Contrato', descricao: 'Contrato de trabalho e termos aditivos assinados' },
        {
          nome: 'Exame Admissional/Periódico',
          descricao: 'ASO admissional, periódico, demissional ou retorno',
        },
        { nome: 'Atestado', descricao: 'Atestados médicos e odontológicos de afastamento' },
        { nome: 'Termo', descricao: 'Termo de confidencialidade, entrega de EPI, uso de imagem' },
        { nome: 'Advertência', descricao: 'Advertências disciplinares formais aplicadas' },
        { nome: 'Suspensão', descricao: 'Suspensões disciplinares com registro de dias' },
        {
          nome: 'Comprovante de Endereço',
          descricao: 'Contas de consumo ou comprovantes residenciais',
        },
        { nome: 'Outro', descricao: 'Outros documentos diversos do colaborador' },
      ]

      for (const t of tiposIniciais) {
        try {
          app.findFirstRecordByData('rh_tipos_documentos', 'nome', t.nome)
        } catch (_) {
          const rec = new Record(colTiposDocs)
          rec.set('nome', t.nome)
          rec.set('descricao', t.descricao)
          rec.set('ativo', true)
          app.save(rec)
        }
      }
    }

    // 2. rh_modelos_documentos (nome, categoria, descricao, arquivo, conteudo_modelo, ativo, versao, usuario_id)
    if (!app.hasTable('rh_modelos_documentos')) {
      const colModelos = new Collection({
        name: 'rh_modelos_documentos',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          { name: 'nome', type: 'text', required: true },
          {
            name: 'categoria',
            type: 'select',
            required: true,
            values: [
              'Modelos de Contratos de Trabalho',
              'Termos Aditivos',
              'Modelos de Advertências',
              'Modelos de Suspensões',
              'Regras e Regulamentos do Grupo MeC',
              'Outros Documentos de RH',
            ],
            maxSelect: 1,
          },
          { name: 'descricao', type: 'text' },
          { name: 'conteudo_modelo', type: 'text' },
          {
            name: 'arquivo',
            type: 'file',
            maxSelect: 1,
            maxSize: 15728640, // 15MB
            mimeTypes: [
              'application/pdf',
              'application/msword',
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
              'text/plain',
              'image/jpeg',
              'image/png',
            ],
          },
          { name: 'ativo', type: 'bool' },
          { name: 'versao', type: 'text' },
          {
            name: 'usuario_id',
            type: 'relation',
            collectionId: '_pb_users_auth_',
            cascadeDelete: false,
            maxSelect: 1,
            required: false,
          },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_rh_mod_cat ON rh_modelos_documentos (categoria)',
          'CREATE INDEX idx_rh_mod_ativo ON rh_modelos_documentos (ativo)',
        ],
      })
      app.save(colModelos)

      // Seed com modelos padrão práticos do Grupo MeC
      const modelosSeed = [
        {
          nome: 'Contrato Individual de Trabalho por Prazo Determinado (Experiência)',
          categoria: 'Modelos de Contratos de Trabalho',
          versao: '1.0',
          descricao: 'Contrato padrão de admissão com cláusulas de experiência do Grupo MeC',
          conteudo_modelo: `CONTRATO DE TRABALHO A TÍTULO DE EXPERIÊNCIA

Pelo presente instrumento particular, de um lado:
EMPREGADOR: GRUPO MeC / LOJA {{loja.nome}} (Loja de Registro: {{loja.registro}} | CNPJ: {{empresa.cnpj}})
E de outro lado:
EMPREGADO(A): {{colaborador.nome}}
CPF: {{colaborador.cpf}} | RG: {{colaborador.rg}}
Endereço: {{colaborador.endereco}}, {{colaborador.bairro}}, {{colaborador.cidade}} - CEP {{colaborador.cep}}

As partes celebram o presente Contrato de Experiência sob as seguintes cláusulas:

1. O(A) EMPREGADO(A) é contratado(a) para exercer a função de {{colaborador.cargo}}, prestando serviços na unidade {{loja.atuante}}.
2. A admissão dá-se em {{colaborador.data_admissao}}, vigorando inicialmente a título de experiência conforme a CLT.
3. O(A) EMPREGADO(A) se compromete a zelar pelas normas, regulamento interno e integridade dos processos do Grupo MeC.

Local e data: {{loja.cidade}}, {{data_atual}}.

______________________________________
GRUPO MeC ({{loja.registro}})

______________________________________
{{colaborador.nome}}
CPF: {{colaborador.cpf}}`,
        },
        {
          nome: 'Notificação Disciplinar — Advertência por Escrito',
          categoria: 'Modelos de Advertências',
          versao: '1.0',
          descricao: 'Modelo formal de advertência com descrição do fato e ciência do colaborador',
          conteudo_modelo: `NOTIFICAÇÃO DISCIPLINAR — ADVERTÊNCIA FORMAL

Ao Colaborador(a): {{colaborador.nome}}
Cargo: {{colaborador.cargo}}
Loja Atuante: {{loja.atuante}} | Loja Registro: {{loja.registro}}
CPF: {{colaborador.cpf}}

Fica Vossa Senhoria NOTIFICADO(A) e formalmente ADVERTIDO(A) pelo não cumprimento das obrigações contratuais e disciplinares estabelecidas no Regulamento Interno do Grupo MeC.

Reiteramos que a reincidência em faltas desta natureza poderá ensejar penalidades mais graves previstas no artigo 482 da Consolidação das Leis do Trabalho (CLT), inclusive suspensão disciplinar ou rescisão do contrato de trabalho por justa causa.

Data: {{data_atual}}

______________________________________
GRUPO MeC — Gestão de Recursos Humanos

CIÊNCIA DO COLABORADOR:
Em _____/_____/_________

______________________________________
{{colaborador.nome}}
CPF: {{colaborador.cpf}}`,
        },
        {
          nome: 'Termo de Rescisão / Comunicação de Desligamento',
          categoria: 'Outros Documentos de RH',
          versao: '1.0',
          descricao: 'Comunicação formal de encerramento contratual',
          conteudo_modelo: `COMUNICAÇÃO DE RESCISÃO CONTRATUAL

A(o) Colaborador(a): {{colaborador.nome}}
Cargo: {{colaborador.cargo}}
Loja Atuante: {{loja.atuante}}
CPF: {{colaborador.cpf}} | RG: {{colaborador.rg}}
Data de Admissão: {{colaborador.data_admissao}}
Data de Rescisão: {{colaborador.data_rescisao}}

Comunicamos por meio deste que a partir da data de rescisão acima fixada estarão encerradas as suas atividades profissionais junto à empresa sob o CNPJ {{empresa.cnpj}}, filial {{loja.registro}}.

Solicitamos o comparecimento no setor de Recursos Humanos para a homologação das verbas rescisórias e entrega da documentação pertinente.

Data: {{data_atual}}

______________________________________
GRUPO MeC — Departamento de Pessoal

______________________________________
{{colaborador.nome}}`,
        },
      ]

      for (const m of modelosSeed) {
        try {
          const rec = new Record(colModelos)
          rec.set('nome', m.nome)
          rec.set('categoria', m.categoria)
          rec.set('versao', m.versao)
          rec.set('descricao', m.descricao)
          rec.set('conteudo_modelo', m.conteudo_modelo)
          rec.set('ativo', true)
          app.save(rec)
        } catch (e) {
          console.log('Aviso ao semear modelo:', e)
        }
      }
    }
  },
  (app) => {
    try {
      const c1 = app.findCollectionByNameOrId('rh_modelos_documentos')
      app.delete(c1)
    } catch (_) {}
    try {
      const c2 = app.findCollectionByNameOrId('rh_tipos_documentos')
      app.delete(c2)
    } catch (_) {}
  },
)
