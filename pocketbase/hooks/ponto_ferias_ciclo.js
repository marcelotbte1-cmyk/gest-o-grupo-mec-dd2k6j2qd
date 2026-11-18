// FÉRIAS PROGRAMADAS E O GERADOR DO CICLO DA FOLHA DE PONTO
//
// Papel de cada arquivo no ciclo de férias:
//
// - pocketbase/hooks/ponto_geracao_ciclo.js
//   Ao gerar (ou regenerar via botão/endpoint) as folhas do ciclo 26->25, consulta
//   ferias_periodos com situacao 'Programado' e marca os dias dentro do período
//   (periodo1/2/3 ou ferias_eventos) como tipo_dia 'ferias', eh_folga false,
//   justificativa 'Férias programadas' — sem contar falta nem creditar/debitar
//   saldo de horas.
//
// - pocketbase/hooks/ponto_bloqueio.js (onRecordCreate de ferias_periodos)
//   Quando o RH agenda férias para um ciclo EM ANDAMENTO (folhas já abertas),
//   atualiza os lançamentos das folhas existentes com as mesmas marcações
//   (somente folhas 'Em preenchimento'/'Aberta' — folha fechada/arquivada não muda).
//
// - src/lib/pontoCalculos.ts
//   O dia 'ferias' não entra no cálculo de horas trabalhadas, não conta falta e
//   não credit/debita saldo (bloco B.2, tipo_dia === 'ferias').
//   O D+1 de bloqueio (ponto_bloqueio.js) continua baseado em preenchido_em com
//   batidas; dia 'ferias' nasce sem batidas e sem estampa, logo nunca gera prazo.
//   Aplicar férias é gravação de SISTEMA (sem e.auth) e passa direto pelo hook.
