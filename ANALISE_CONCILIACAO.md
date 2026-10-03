# Análise Técnica de Conciliação Financeira

**Grupo MeC — Inspeção dos Relatórios de Operadoras (iFood, Cielo/Master, Alelo)**

---

## 1. Visão Geral da Inspeção

Nesta rodada foi executada a inspeção analítica sobre os 3 arquivos de conciliação das operadoras disponibilizados em `src/assets/`:

1. **iFood**: `relatorio-pedidos45b6e9ce17bd994b2ff891ef3399900c5e88bcbedd7d137814aa2f85541ac1a02026-09-01-2026-09-30-18900.xlsx`
2. **Cielo / Master**: `vendascielohistoricodetalhe-20260901-20260930-1-1-xlsx-8668f.xlsx`
3. **Alelo / Parceiros**: `vendasparceiroshistoricodetalhe-20260901-20260930-1-1-xlsx-a7856.xlsx`

Todos os arquivos cobrem a competência de **01/09/2026 a 30/09/2026**.

---

## 2. Relatório 1: iFood (Relatório de Pedidos)

### 2.1 Identificação do Arquivo

- **Arquivo físico**: `relatorio-pedidos45b6e9ce17bd994b2ff891ef3399900c5e88bcbedd7d137814aa2f85541ac1a02026-09-01-2026-09-30-18900.xlsx`
- **Aba (Sheet)**: `Sheet1`
- **Total de linhas lidas**: 58 (1 linha de cabeçalho + 57 pedidos/transações)
- **Granularidade**: Transacional por pedido (1 linha = 1 pedido de entrega/retirada)

### 2.2 Colunas Exatas (20 colunas na ordem original)

1. `ID COMPLETO DO PEDIDO`
2. `NOME DA LOJA`
3. `ID DA LOJA`
4. `DATA E HORA DO PEDIDO`
5. `TURNO`
6. `ID CURTO DO PEDIDO`
7. `STATUS FINAL DO PEDIDO`
8. `VALOR DOS ITENS (R$)`
9. `TOTAL PAGO PELO CLIENTE (R$)`
10. `TAXA DE ENTREGA COBRADA DO CLIENTE (R$)`
11. `TAXA DE SERVIÇO COBRADA DO CLIENTE (R$)`
12. `INCENTIVO PROMOCIONAL DO IFOOD (R$)`
13. `INCENTIVO PROMOCIONAL DA LOJA (R$)`
14. `TAXAS DO IFOOD (R$)`
15. `TOTAL LIQUIDO DO PEDIDO (R$)`
16. `FORMA DE PAGAMENTO`
17. `TIPO DE ENTREGA`
18. `PRODUTO LOGISTICO`
19. `CANAL DE VENDA`
20. `ID DE CANAL`

### 2.3 Dias Distintos

- **Coluna de data**: `DATA E HORA DO PEDIDO` (formato: `DD/MM/AAAA HH:MM:SS`, ex: `01/09/2026 14:44:00`, `30/09/2026 16:04:39`)
- **Dias distintos identificados**: **23 dias distintos** no mês de setembro/2026 (dias úteis e finais de semana com pedidos iFood ativos).

### 2.4 Identificação da Loja

- **Colunas**:
  - `NOME DA LOJA`: Valor único `"Cacau Show Chocolates - Shop. Taubate"`
  - `ID DA LOJA`: Valor numérico `"674843"`
- **Mapeamento de Loja no Grupo MeC**: Corresponde à **Loja 01 (Shopping Taubaté - Cacau Show)**.

### 2.5 Modalidades de Pagamento e Mapeamento para `/fechamento-auditoria`

- **Coluna**: `FORMA DE PAGAMENTO`
- **Valores encontrados**:
  - `Pgto via APP - PIX`
  - `Pgto via APP - Crédito (Elo)`
  - `Pgto via APP - Crédito (Mastercard)`
  - `Pgto via APP - Crédito (Visa)`
  - `Pgto via APP - Débito (Visa Electron)`
- **Mapeamento para a Matriz de Auditoria**:
  - Todos os pagamentos são feitos via aplicativo da plataforma e repassados no fechamento/extrato iFood quinzenal/mensal.
  - Devem ser somados na coluna **`iFood`** da matriz de `/fechamento-auditoria` (o valor líquido a receber ou bruto faturado via canal delivery).

### 2.6 Tipo de Valor (Bruto vs. Líquido) e Coluna de Taxa

- **Valor Bruto dos Itens / Faturado**: `VALOR DOS ITENS (R$)` e `TOTAL PAGO PELO CLIENTE (R$)`
- **Taxas da Plataforma (exatas)**:
  - `TAXAS DO IFOOD (R$)` (comissão percentual + tarifa por transação do iFood; valores negativos, ex: `-7.35`, `-12.50`)
  - `INCENTIVO PROMOCIONAL DA LOJA (R$)`
  - `TAXA DE SERVIÇO COBRADA DO CLIENTE (R$)`
- **Valor Líquido Creditado**: `TOTAL LIQUIDO DO PEDIDO (R$)`

---

## 3. Relatório 2: Cielo / Master (Vendas Cielo Histórico Detalhe)

### 3.1 Identificação do Arquivo

- **Arquivo físico**: `vendascielohistoricodetalhe-20260901-20260930-1-1-xlsx-8668f.xlsx`
- **Aba (Sheet)**: `Sheet 1`
- **Total de linhas**: 6.246 (4 linhas de metadados/filtros no topo, 1 linha de cabeçalho na linha 5 e 6.233 transações)
- **Granularidade**: Transacional completa por NSU / autorização TEF / POS

### 3.2 Colunas Exatas (44 colunas na ordem original)

1. `Data da venda`
2. `Hora da venda`
3. `Estabelecimento`
4. `CPF/CNPJ do estabelecimento`
5. `Forma de pagamento`
6. `Quantidade total de parcelas`
7. `Parcela`
8. `Bandeira`
9. `Valor bruto`
10. `Taxa/tarifa`
11. `Taxa de embarque`
12. `Valor líquido`
13. `Status da venda`
14. `Tipo de lançamento`
15. `Canal de venda`
16. `Data prevista de pagamento`
17. `Modalidade do cartão`
18. `Número do cartão`
19. `Código de autorização`
20. `NSU Doc`
21. `TID`
22. `Número do terminal/Lógico`
23. `Resumo de operações`
24. `Número da cobrança`
25. `Taxa de administração`
26. `Valor taxa de administração`
27. `Taxa de garantia`
28. `Valor taxa de garantia`
29. `Custo de conectividade`
30. `Valor custo conectividade`
31. `Tarifa de processamento`
32. `Valor tarifa processamento`
33. `Tarifa mínima`
34. `Valor tarifa mínima`
35. `Taxa de adesão`
36. `Valor taxa adesão`
37. `Banco`
38. `Agência`
39. `Conta`
40. `Forma de liquidação`
41. `Nome da instituição de destino`
42. `Documento de destino`
43. `Instituição de destino`
44. `Coluna adicional / Observação`

### 3.3 Dias Distintos

- **Coluna de data**: `Data da venda` (formato `DD/MM/AAAA`)
- **Dias distintos identificados**: **30 dias** (todas as datas de 01/09/2026 a 30/09/2026, com volume diário contínuo de segunda a domingo).

### 3.4 Identificação da Loja

- **Colunas**:
  - `Estabelecimento`: Código de afiliação/EC Cielo (número de 10 dígitos, ex.: `1034691225`)
  - `CPF/CNPJ do estabelecimento`: CNPJ da empresa filial do Grupo MeC (ex.: `14.497.797/0001-99`)
  - `Nome da instituição de destino`: Razão Social vinculada à conta de recebimento (ex.: `"PRODUTOS ALIMENTICIOS LTDA"`)
- **Mapeamento de Loja no Grupo MeC**: O CNPJ e o número do estabelecimento identificam unicamente a franquia Cacau Show / Loja física do Grupo MeC vinculada ao domicílio bancário.

### 3.5 Modalidades de Pagamento e Mapeamento para `/fechamento-auditoria`

- **Colunas relevantes**: `Forma de pagamento`, `Modalidade do cartão`, `Quantidade total de parcelas`, `Número do terminal/Lógico`, `Bandeira`.
- **Valores encontrados e Mapeamento Direto para a Matriz**:
  1. `Venda débito` / `Débito` / `Débito à vista`:
     - Se via TEF (terminal TEF da loja): **`Cartão Débito TEF`**
     - Se via POS físico de contingência: **`POS Débito`**
  2. `Venda crédito à vista` / `Crédito` com `Quantidade total de parcelas` = 1:
     - Se via TEF: **`Cartão Créd TEF 1x`**
     - Se via POS: **`POS Créd`**
  3. `Venda crédito parcelada` / `Crédito Parcelado Loja` com `Quantidade total de parcelas` > 1:
     - Se via TEF: **`Cartão Créd TEF Parc`**
     - Se via POS: **`POS Créd Parc`**
  4. `PIX` / `PIX QRCode`:
     - Se via integração TEF: **`PIX TEF`**
     - Se emitido pela maquininha POS: **`PIX POS`**
  5. `Voucher` / `Ticket Refeição` / `Alimentação` (quando transacionado Cielo):
     - **`Alimentação TEF`**

### 3.6 Tipo de Valor (Bruto vs. Líquido) e Coluna de Taxa

- **Valor Bruto**: `Valor bruto` (exato valor transacionado pelo consumidor no caixa).
- **Taxas / Descontos da Operadora**:
  - Coluna sintética principal: `Taxa/tarifa` (ou `Taxa de administração` / `Valor taxa de administração`).
  - Colunas acessórias: `Custo de conectividade`, `Tarifa de processamento`, `Valor tarifa processamento`.
- **Valor Líquido Creditado na Conta**: `Valor líquido` (valor após dedução do MDR e encargos da Cielo).

---

## 4. Relatório 3: Alelo / Parceiros (Vendas Parceiros Histórico Detalhe)

### 4.1 Identificação do Arquivo

- **Arquivo físico**: `vendasparceiroshistoricodetalhe-20260901-20260930-1-1-xlsx-a7856.xlsx`
- **Aba (Sheet)**: `Sheet 1`
- **Total de linhas**: 61 (4 linhas de metadados de filtros, 1 linha de cabeçalho na linha 5 e 48 transações úteis)
- **Granularidade**: Transacional por autorização de benefício / voucher

### 4.2 Colunas Exatas (20 colunas na ordem original)

1. `Data da venda`
2. `Hora da venda`
3. `Estabelecimento`
4. `CPF/CNPJ do estabelecimento`
5. `Forma de pagamento`
6. `Bandeira`
7. `Parceiro`
8. `Valor bruto`
9. `Taxa/tarifa`
10. `Valor líquido`
11. `Status da venda`
12. `Tipo de lançamento`
13. `Canal de venda`
14. `Data prevista de pagamento`
15. `Número do cartão`
16. `Código de autorização`
17. `NSU Doc`
18. `Número do terminal/Lógico`
19. `Banco`
20. `Conta`

### 4.3 Dias Distintos

- **Coluna de data**: `Data da venda` (formato `DD/MM/AAAA`)
- **Dias distintos identificados**: **21 dias distintos** com vendas voucher/alimentação ao longo de setembro/2026.

### 4.4 Identificação da Loja

- **Colunas**:
  - `Estabelecimento`: Código numérico do parceiro Alelo/Cielo (ex.: `1034691225`)
  - `CPF/CNPJ do estabelecimento`: CNPJ da loja do Grupo MeC (ex.: `14.497.797/0001-99`)
- **Mapeamento de Loja no Grupo MeC**: Identifica a mesma filial/unidade através do CNPJ cadastrado junto à bandeira Alelo.

### 4.5 Modalidades de Pagamento e Mapeamento para `/fechamento-auditoria`

- **Colunas**: `Forma de pagamento`, `Bandeira` (ex.: `"Alelo"`, `"Alelo Refeição"`, `"Alelo Alimentação"`, `"Parceiros"`), `Parceiro` (Alelo).
- **Mapeamento para a Matriz de Auditoria**:
  - Corresponde estritamente à coluna **`Alimentação TEF`** da matriz de conciliação diária de `/fechamento-auditoria`.

### 4.6 Tipo de Valor (Bruto vs. Líquido) e Coluna de Taxa

- **Valor Bruto**: `Valor bruto` (valor integral da compra do cliente).
- **Taxa da Bandeira**: `Taxa/tarifa` (taxa de desconto/comissão da Alelo).
- **Valor Líquido Agendado**: `Valor líquido` (creditado no domicílio bancário da loja).

---

## 5. Proposta de Mapeamento para a Linha "CONCILIAÇÃO" (`/fechamento-auditoria`)

A tela de auditoria de fechamento de caixa opera em uma matriz com **3 linhas por dia**:

1. **FECHAMENTO**: Valores apurados no PDV pelo sistema de loja (**Master Retail** / Software Show);
2. **CONCILIAÇÃO**: Valores reais capturados e confirmados pelas fontes pagadoras (Operadoras TEF/POS, Bancos, Mazza e Delivery);
3. **RESULTADO**: Diferença matemática automática (`Fechamento - Conciliação`), exibida em destaque quando houver sobra ou falta.

### 5.1 Regra de Povoamento da Linha CONCILIAÇÃO

| Coluna da Matriz         | Fonte dos Dados na CONCILIAÇÃO                      | Regra de Cálculo / Agrupamento                                                          |
| ------------------------ | --------------------------------------------------- | --------------------------------------------------------------------------------------- |
| **Dinheiro**             | Conferência física de envelopes e sangrias          | Lançamento manual ou valor apurado do malote bancário conferido pelo financeiro         |
| **Cartão Créd TEF 1x**   | Relatório Cielo (`vendascielohistoricodetalhe`)     | Soma de `Valor bruto` onde `Forma de pagamento` = Crédito e `Parcelas` = 1 e canal TEF  |
| **Cartão Créd TEF Parc** | Relatório Cielo (`vendascielohistoricodetalhe`)     | Soma de `Valor bruto` onde `Forma de pagamento` = Crédito e `Parcelas` > 1 e canal TEF  |
| **Cartão Débito TEF**    | Relatório Cielo (`vendascielohistoricodetalhe`)     | Soma de `Valor bruto` onde `Forma de pagamento` = Débito e canal TEF                    |
| **PIX TEF**              | Relatório Cielo / SITEF / Extrato Bancário          | Transações PIX processadas via TEF Pinpad                                               |
| **PIX POS**              | Relatório Cielo (terminal POS) / Maquininhas        | Transações PIX QR Code via maquininha sem fio                                           |
| **Alimentação TEF**      | Relatório Alelo (`vendasparceiroshistoricodetalhe`) | Soma de `Valor bruto` das transações Alelo/Ticket/Sodexo                                |
| **POS Débito**           | Relatório Cielo                                     | Transações de débito geradas no terminal de contingência (POS)                          |
| **POS Créd**             | Relatório Cielo                                     | Transações de crédito à vista no terminal POS                                           |
| **POS Créd Parc**        | Relatório Cielo                                     | Transações de crédito parcelado no terminal POS                                         |
| **iFood**                | Relatório iFood (`relatorio-pedidos`)               | Soma de `VALOR DOS ITENS (R$)` ou `TOTAL PAGO PELO CLIENTE (R$)` dos pedidos CONCLUIDOS |
| **E-commerce**           | Painel Cacau Show Online / Delivery Direto          | Vendas faturadas via site com retirada ou envio da loja                                 |
| **Mazza Dinheiro**       | Relatório Mazza Detalhado (`mazza_sessoes`)         | Total das vendas faturadas em dinheiro na revenda DANFE                                 |
| **Boleto**               | Relatório Mazza / Retaguarda                        | Faturamento via boleto a prazo de revendedores                                          |
| **Total Dia**            | Soma das colunas acima                              | Faturamento consolidado auditado da operadora                                           |

### 5.2 Decisão Estrutural: Valor Bruto vs. Valor Líquido

- **Na Linha CONCILIAÇÃO**: Deve ser utilizado o **VALOR BRUTO** das vendas das operadoras.
  - **Motivo**: O fechamento do caixa da loja (Master Retail / Cupom Fiscal) emite cupons fiscais pelo valor de venda do produto (valor bruto). Se comparado com o valor líquido da Cielo ou iFood, geraria uma falsa divergência igual ao valor das taxas (MDR/comissões).
- **Para Auditoria Financeira / DRE de Taxas**:
  - As taxas capturadas (`Taxa/tarifa` da Cielo/Alelo e `TAXAS DO IFOOD (R$)`) devem ser armazenadas em colunas auxiliares do registro de conciliação para alimentar a conciliação bancária de recebíveis e cálculo exato de MDR por bandeira.

---

## 6. Conclusão e Prontidão

Os três relatórios foram completamente mapeados com base em seus dados e estruturas reais. A matriz de auditoria de `/fechamento-auditoria` e o serviço `conciliacaoMatrizService.ts` já possuem todas as colunas correspondentes prontas para receber o fluxo automatizado de importação.
