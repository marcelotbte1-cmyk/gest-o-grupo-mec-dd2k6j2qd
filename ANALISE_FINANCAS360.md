# Análise Finanças 360 (`jjj-e0287.xlsx`)

Relatório técnico de inspeção da aba **"Finanças 360"** do arquivo `src/assets/jjj-e0287.xlsx` (~8.214 linhas na planilha, sendo 8.212 linhas de registros de dados).

---

## 1. Colunas da Aba

A linha de cabeçalho (linha 2 da planilha) contém **10 colunas úteis**:

1. `Cód Loja` (numérico, ex.: `3978`)
2. `Nome Loja` (texto, ex.: `SP TAUBATE SH`)
3. `Cód Venda` (identificador único da venda/cupom, ex.: `736710615`, `736711265`)
4. `PDV` (número do terminal de venda formatado com 2 dígitos, ex.: `01`, `02`, `03`, `05`)
5. `Data Venda` (timestamp completo com data e hora no padrão `DD/MM/AAAA HH:mm:ss`, ex.: `01/09/2026 10:34:00`)
6. `Valor Venda` (valor da parcela/pagamento individual da venda em reais, ex.: `R$ 5.29`, `R$ 28.95`)
7. `Tipo Recebimento` (meio macro de recebimento, ex.: `CARTAO DEBITO`, `CARTAO CREDITO`, `Dinheiro`, `PIX`, etc.)
8. `Subtipo Recebimento` (meio operacional/captura, ex.: `TEF Debito`, `TEF Credito`, `TEF Refeicao`, `Pos Debito`, `Pos Credito`, `Pos Refeic Cielo`, ou vazio para dinheiro/PIX)
9. `Parcelamento Recebimento` (tipo de parcelamento, ex.: `Rotativo`, `À vista`)
10. `NSU` (número sequencial único da autorização da adquirente/TEF ou código da transação PIX, ex.: `000010003`, `771143024`)
    _(A coluna 11 está em branco)._

---

## 2. Granularidade: Dia a dia ou Totais? Quantos dias?

- **Granularidade:** **DIA A DIA, TRANSACIONADA (NÍVEL DE PAGAMENTO/CUPOM FISCAL).**
  - NÃO se trata de totais somados ou fechamento diário consolidado.
  - Cada uma das **8.212 linhas** representa um pagamento individual de cupom/venda, contendo seu respectivo `Cód Venda`, timestamp exato (`Data Venda` com hora:minuto:segundo), identificador do `PDV`, valor de cada pagamento e código `NSU`.
- **Número de dias distintos:** **30 dias** cobertos de forma ininterrupta.
- **Período coberto:** de **01/09/2026** a **30/09/2026** (mês completo de setembro/2026). Todos os 30 dias contêm registros individuais com carimbo de data e hora.

---

## 3. Identificação de Loja / CNPJ / PDV

- **Loja:**
  - `Cód Loja`: `3978`
  - `Nome Loja`: `SP TAUBATE SH` (Shopping Taubaté - Loja 01 do Grupo MeC)
  - Todos os 8.212 registros pertencem a esta única loja.
- **CNPJ:**
  - **NÃO HÁ coluna de CNPJ** no arquivo. A identificação da unidade ocorre estritamente por `Cód Loja` (`3978`) e `Nome Loja` (`SP TAUBATE SH`).
- **PDVs presentes (com contagem de transações):**
  - **PDV 03:** 4.565 registros
  - **PDV 02:** 3.219 registros
  - **PDV 05:** 345 registros
  - **PDV 01:** 83 registros
  - **Total:** 4 PDVs distintos identificados (`01`, `02`, `03`, `05`), compatível com o parque de caixas de uma grande loja de shopping (L01).

---

## 4. Formas de Pagamento Presentes

O arquivo traz a decomposição completa por `Tipo Recebimento` e `Subtipo Recebimento`:

### Por Tipo de Recebimento (`Tipo Recebimento`):

| Tipo Recebimento   | Registros | Observação                                            |
| ------------------ | --------- | ----------------------------------------------------- |
| **CARTAO DEBITO**  | 3.492     | Capturado via TEF                                     |
| **CARTAO CREDITO** | 2.732     | Capturado via TEF (Rotativo / Parcelado)              |
| **Dinheiro**       | 746       | Espécie no caixa                                      |
| **PIX**            | 1.125     | PIX integrado no PDV (com código de transação no NSU) |
| **iFood**          | 49        | Vendas delivery integradas no PDV                     |
| **PIX POS**        | 20        | PIX gerado em maquininha móvel POS                    |
| **POS DEBITO**     | 18        | Débito em máquina POS de contingência                 |
| **POS CREDITO**    | 8         | Crédito em máquina POS de contingência                |
| **CARTAO ALIMENT** | 22        | Voucher alimentação / TEF Refeição                    |
| **Total**          | **8.212** |                                                       |

### Por Subtipo de Captura (`Subtipo Recebimento`):

- `TEF Debito`: 3.492 registros
- `TEF Credito`: 2.732 registros
- `TEF Refeicao`: 22 registros
- `Pos Debito`: 17 registros
- `Pos Credito`: 8 registros
- `Pos Refeic Cielo`: 1 registro
- `(em branco)`: 1.940 registros (Dinheiro, PIX direto do PDV e iFood)

---

## 5. Origem Aparente dos Dados

- **Origem:** **Portal do Franqueador / Sistema de Retaguarda Comercial da Cacau Show (Master Retail / Portal Linx Franquias / Linx Microvix / Software Show retaguarda centralizada).**
- **Evidências:**
  - Código de loja da franqueadora `3978` com o padrão de nomenclatura Cacau Show (`SP TAUBATE SH`).
  - Nomenclatura das colunas e códigos (`Cód Loja`, `Cód Venda`, `PDV`, `Subtipo Recebimento` com diferenciação explícita de `TEF`, `POS`, `iFood`, `Dinheiro`).
  - Presença de NSUs tanto de TEF bancário (`000010003`) quanto identificadores de liquidação de PIX e iFood.
  - Não é o extrato da adquirente (Cielo/Rede/Stone), pois traz dinheiro em espécie, códigos de PDV e números internos de cupom de venda da loja.
  - É um relatório analítico transacional de vendas e meios de pagamento extraído da retaguarda da franquia para o módulo Finanças 360 / conciliação financeira.

---

## Conclusão: Permite alimentar a conciliação DIÁRIA a partir de UM arquivo por período?

### **SIM.**

**Justificativa técnica:**

1. **Período integral em arquivo único:** O arquivo cobre um período contínuo completo (neste exemplo, os 30 dias do mês de setembro/2026 em 8.212 linhas) em vez de exigir a importação manual de 30 arquivos diários individuais.
2. **Data e Hora em cada registro:** Toda linha possui a data exata da venda (`Data Venda`), viabilizando o agrupamento automático dia a dia (`YYYY-MM-DD`).
3. **Abertura por Meio de Pagamento e PDV:** Possui discriminação perfeita de Dinheiro, PIX, Cartão Débito TEF, Cartão Crédito TEF, POS e iFood por PDV, permitindo gerar a matriz de fechamento diário por forma de pagamento e por caixa/terminal.
4. **Vinculação de Loja:** Possui o código unívoco da loja franqueada (`3978`), permitindo o roteamento direto para a unidade correspondente (`L01 - Taubaté Shopping`) sem ambiguidade.
