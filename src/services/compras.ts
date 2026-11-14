export * from './comprasTipos'
export * from './comprasCatalogoService'
export * from './comprasPedidosService'

// Aliases para compatibilidade entre componentes
export { obterSegundaFeiraDaSemana as calcularSegundaFeiraSemana } from './comprasTipos'

export {
  obterOuCriarPedidoSemanal as obterOuCriarPedidoSemana,
  listarItensPedido as listarItensDoPedido,
  listarPedidosDaSemana as listarPedidosPorCompetencia,
  listarHistoricoPedidos as listarTodosPedidosHistorico,
  concluirPedidoSemanal as concluirPedidoSemana,
  salvarLocalCompraItemPedido as salvarLocalCompraPedidoSemana,
} from './comprasPedidosService'
