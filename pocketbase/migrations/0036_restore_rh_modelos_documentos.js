migrate(
  (app) => {
    const colModelos = app.findCollectionByNameOrId('rh_modelos_documentos')
    if (!colModelos) return

    // Buscar tipo_documento_id para Contrato de trabalho e Advertência se existirem
    let tipoContratoId = ''
    let tipoAdvId = ''
    try {
      const t1 = app.findFirstRecordByData('rh_tipos_documentos', 'nome', 'Contrato de trabalho')
      tipoContratoId = t1.id
    } catch (_) {}

    try {
      const t2 = app.findFirstRecordByData('rh_tipos_documentos', 'nome', 'Advertência')
      tipoAdvId = t2.id
    } catch (_) {}

    const seedModelos = [
      {
        id: '56gpxorxjrp3w21',
        nome: 'Contrato Individual de Trabalho por Prazo Determinado (Experiência)',
        categoria: 'Contrato de trabalho',
        tipo_documento_id: tipoContratoId,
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
        id: '642p2u62npiyghq',
        nome: 'Notificação Disciplinar — Advertência por Escrito',
        categoria: 'Advertência',
        tipo_documento_id: tipoAdvId,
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
        id: '56yzbkrpvgipfjo',
        nome: 'Termo de Rescisão / Comunicação de Desligamento',
        categoria: 'Outros Documentos de RH',
        tipo_documento_id: '',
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

    for (const m of seedModelos) {
      try {
        // Verificar se já existe
        app.findRecordById('rh_modelos_documentos', m.id)
      } catch (_) {
        // Não existe: criar com id original
        try {
          const rec = new Record(colModelos)
          rec.set('id', m.id)
          rec.set('nome', m.nome)
          rec.set('categoria', m.categoria)
          if (m.tipo_documento_id) rec.set('tipo_documento_id', m.tipo_documento_id)
          rec.set('versao', m.versao)
          rec.set('descricao', m.descricao)
          rec.set('conteudo_modelo', m.conteudo_modelo)
          rec.set('ativo', true)
          app.save(rec)
        } catch (e) {
          throw new Error('Falha ao restaurar modelo ' + m.id + ': ' + e)
        }
      }
    }
  },
  (app) => {
    // Reversão
  },
)
