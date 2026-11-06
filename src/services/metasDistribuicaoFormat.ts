/** Formata o carimbo ISO de gravação da proposta de pesos em texto legível (pt-BR). */
export function formatarDataHoraGravacao(iso?: string): string {
  if (!iso) return 'data não registrada'
  try {
    const dt = new Date(iso)
    if (isNaN(dt.getTime())) return iso
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(dt)
  } catch {
    return iso
  }
}
