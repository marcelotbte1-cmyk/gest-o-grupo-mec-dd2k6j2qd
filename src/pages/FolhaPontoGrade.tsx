/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {  window.addEventListener('afterprint', restaurar)
  window.print()
  setTimeout(restaurar, 1000)
}
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
=======
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {
  const { id } = useParams<{ id: string }>()
=======
  const restaurar = () => {
    document.title = tituloAnterior
    window.removeEventListener('afterprint', restaurar)
  }
  window.addEventListener('afterprint', restaurar)
  window.print()
  setTimeout(restaurar, 1000)
}

/**
 * Formata data/hora em pt-BR de forma SEGURA: valor vazio, inexistente ou
 * inválido (ex.: new Date('') → Invalid Date) exibe 'Data não registrada'
 * em vez de estourar RangeError 'Invalid time value' e derrubar a tela.
 */
function formatarDataHoraSegura(valor: string | null | undefined): string {
  if (!valor || typeof valor !== 'string' || valor.trim() === '') return 'Data não registrada'
  try {
    const d = new Date(valor.trim())
    if (isNaN(d.getTime())) return 'Data não registrada'
    return d.toLocaleString('pt-BR')
  } catch (_) {
    return 'Data não registrada'
  }
}

/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {
  const { id } = useParams<{ id: string }>()
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
=======
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {  window.addEventListener('afterprint', restaurar)
  window.print()
  setTimeout(restaurar, 1000)
}
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
=======
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {  window.addEventListener('afterprint', restaurar)
  window.print()
  setTimeout(restaurar, 1000)
}

/**
 * Formata data/hora em pt-BR de forma SEGURA: valor vazio, inexistente ou
 * inválido (ex.: new Date('') → Invalid Date) exibe 'Data não registrada'
 * em vez de estourar RangeError 'Invalid time value' e derrubar a tela.
 */
function formatarDataHoraSegura(valor: string | null | undefined): string {
  if (!valor || typeof valor !== 'string' || valor.trim() === '') return 'Data não registrada'
  try {
    const d = new Date(valor.trim().replace(' ', 'T'))
    if (isNaN(d.getTime())) return 'Data não registrada'
    return d.toLocaleString('pt-BR')
  } catch (_) {
    return 'Data não registrada'
  }
}

=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
=======
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {
  const { id } = useParams<{ id: string }>()
=======
=======
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {  window.addEventListener('afterprint', restaurar)
  window.print()
  setTimeout(restaurar, 1000)
}
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
=======
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {  window.addEventListener('afterprint', restaurar)
  window.print()
  setTimeout(restaurar, 1000)
}

/**
 * Formata data/hora em pt-BR de forma SEGURA: valor vazio, inexistente ou
 * inválido (ex.: new Date('') → Invalid Date) exibe 'Data não registrada'
 * em vez de estourar RangeError 'Invalid time value' e derrubar a tela.
 */
function formatarDataHoraSegura(valor: string | null | undefined): string {
  if (!valor || typeof valor !== 'string' || valor.trim() === '') return 'Data não registrada'
  try {
    const d = new Date(valor.trim().replace(' ', 'T'))
    if (isNaN(d.getTime())) return 'Data não registrada'
    return d.toLocaleString('pt-BR')
  } catch (_) {
    return 'Data não registrada'
  }
}

=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
=======
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {
  const { id } = useParams<{ id: string }>()
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
=======
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {  window.addEventListener('afterprint', restaurar)
  window.print()
  setTimeout(restaurar, 1000)
}

/**
 * Formata data/hora em pt-BR de forma SEGURA: valor vazio, inexistente ou
 * inválido (ex.: new Date('') → Invalid Date) exibe 'Data não registrada'
 * em vez de estourar RangeError 'Invalid time value' e derrubar a tela.
 */
function formatarDataHoraSegura(valor: string | null | undefined): string {
  if (!valor || typeof valor !== 'string' || valor.trim() === '') return 'Data não registrada'
  try {
    const d = new Date(valor.trim().replace(' ', 'T'))
    if (isNaN(d.getTime())) return 'Data não registrada'
    return d.toLocaleString('pt-BR')
  } catch (_) {
    return 'Data não registrada'
  }
}

/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
=======
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { user, can, isAdmin, perfil, lojaAtiva, lojasAutorizadas } = useAuth()
  const isFuncionario = perfil === 'Funcionário'
  const isGerente = perfil === 'Gerente de Loja'
  const isLoja = perfil === 'Loja'import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  Clock,
  ArrowLeft,
  Save,
  Undo2,
  CheckCircle,
  AlertTriangle,
  Calendar,
  Building2,
  User,
  Coffee,
  ShieldAlert,
  Info,
  CalendarRange,
  Lock,
  Unlock,
  Printer,
  Sparkles,
  Ban,
  Trash2,
  Edit,
  ShieldCheck,
  Share2,
  Archive,
  Copy,
} from 'lucide-react'

import { Button } from '@/components/ui/button'

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { useAuth } from '@/contexts/AuthContext'
import { toast } from 'sonner'
import type {
  PontoFolha,
  PontoLancamentoDiario,
  PontoLojaHorario,
  PontoCampanha,
  Loja,
  StatusFolhaPonto,
  TipoJornadaPonto,
} from '@/types'
import {
  obterFolhaPonto,
  listarLancamentosFolha,
  salvarGradePonto,
  obterHorarioLoja,
  listarCampanhas,
  reabrirFolhaPonto,
  arquivarFolhaPonto,
  resolverEscala5x2Loja,
  resolverSexoFolhaId,
} from '@/services/ponto'
import { ModalFechamentoMensal } from '@/components/ModalFechamentoMensal'
import { ModalAssinaturaEletronica } from '@/components/ModalAssinaturaEletronica'
import { ModalResetPinColaborador } from '@/components/rh/ModalResetPinColaborador'
import { ModalSolicitarAjusteFolha } from '@/components/rh/ModalSolicitarAjusteFolha'
import { FileCheck2, KeyRound } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import pb from '@/lib/pocketbase/client'
import {
  minutosParaHora,
  horaParaMinutos,
  recalcularEValidarGrade,
  formatarTituloFolha,
  validarRegrasSemanais5x2,
} from '@/lib/pontoCalculos'
import { formatarDataDDMMAA, formatarDataBR } from '@/lib/formatters'
import {
  excluirFolhaPontoComAuditoria,
  editarFolhaPontoAdmin,
  reabrirDiaPontoRHAdmin,
} from '@/services/ponto'
import {
  idsLancamentosAlterados,
  comRetry429,
  ehErro429,
  salvarDiasEmLote,
} from '@/lib/pontoAutosave'
import {
  validarIntervalosCLTGrade,
  montarMensagemBloqueioIntervalos,
  type ResultadoValidacaoIntervaloCLT,
} from '@/lib/pontoIntervaloCLT'
import { calcularSaldosLancamentos } from '@/lib/pontoSaldosLancamentos'
import {
  papelPonto,
  lerColaboradorPinSessao,
  podeEditarFolhaPonto,
  diaEditavelFuncionario,
  diaReabertoPorRHAdmin,
  motivoTrancadoDia,
  fimDoMesCompetencia,
} from '@/services/pontoBloqueio'
import {
  obterJanelaContratoColaborador,
  diaForaDaJanelaContrato,
  rotuloAvisoJanela,
  validarGradeDentroDaJanela,
  type JanelaContrato,
} from '@/lib/pontoJanelaContrato'
import {
  diaFuturo,
  diaEmFerias,
  obterPeriodosFeriasColaborador,
  autoMarcarFeriasNaGrade,
  type PeriodoFerias,
} from '@/lib/pontoDiaFuturoFerias'
import { ResumoContabilidadeFolha } from '@/components/ponto/ResumoContabilidadeFolha'

=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {  window.addEventListener('afterprint', restaurar)
  window.print()
  setTimeout(restaurar, 1000)
}
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
=======
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {
  const { id } = useParams<{ id: string }>()
=======
  const restaurar = () => {
    document.title = tituloAnterior
    window.removeEventListener('afterprint', restaurar)
  }
  window.addEventListener('afterprint', restaurar)
  window.print()
  setTimeout(restaurar, 1000)
}

/**
 * Formata data/hora em pt-BR de forma SEGURA: valor vazio, inexistente ou
 * inválido (ex.: new Date('') → Invalid Date) exibe 'Data não registrada'
 * em vez de estourar RangeError 'Invalid time value' e derrubar a tela.
 */
function formatarDataHoraSegura(valor: string | null | undefined): string {
  if (!valor || typeof valor !== 'string' || valor.trim() === '') return 'Data não registrada'
  try {
    const d = new Date(valor.trim())
    if (isNaN(d.getTime())) return 'Data não registrada'
    return d.toLocaleString('pt-BR')
  } catch (_) {
    return 'Data não registrada'
  }
}

/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {
  const { id } = useParams<{ id: string }>()
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
=======
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {  window.addEventListener('afterprint', restaurar)
  window.print()
  setTimeout(restaurar, 1000)
}
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
=======
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {  window.addEventListener('afterprint', restaurar)
  window.print()
  setTimeout(restaurar, 1000)
}

/**
 * Formata data/hora em pt-BR de forma SEGURA: valor vazio, inexistente ou
 * inválido (ex.: new Date('') → Invalid Date) exibe 'Data não registrada'
 * em vez de estourar RangeError 'Invalid time value' e derrubar a tela.
 */
function formatarDataHoraSegura(valor: string | null | undefined): string {
  if (!valor || typeof valor !== 'string' || valor.trim() === '') return 'Data não registrada'
  try {
    const d = new Date(valor.trim().replace(' ', 'T'))
    if (isNaN(d.getTime())) return 'Data não registrada'
    return d.toLocaleString('pt-BR')
  } catch (_) {
    return 'Data não registrada'
  }
}

=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
=======
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {
  const { id } = useParams<{ id: string }>()
=======
=======
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {  window.addEventListener('afterprint', restaurar)
  window.print()
  setTimeout(restaurar, 1000)
}
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
=======
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {
  const { id } = useParams<{ id: string }>()
=======
  const restaurar = () => {
    document.title = tituloAnterior
    window.removeEventListener('afterprint', restaurar)
  }
  window.addEventListener('afterprint', restaurar)
  window.print()
  setTimeout(restaurar, 1000)
}

/**
 * Formata data/hora em pt-BR de forma SEGURA: valor vazio, inexistente ou
 * inválido (ex.: new Date('') → Invalid Date) exibe 'Data não registrada'
 * em vez de estourar RangeError 'Invalid time value' e derrubar a tela.
 */
function formatarDataHoraSegura(valor: string | null | undefined): string {
  if (!valor || typeof valor !== 'string' || valor.trim() === '') return 'Data não registrada'
  try {
    const d = new Date(valor.trim())
    if (isNaN(d.getTime())) return 'Data não registrada'
    return d.toLocaleString('pt-BR')
  } catch (_) {
    return 'Data não registrada'
  }
}

/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {
  const { id } = useParams<{ id: string }>()
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
=======
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {  window.addEventListener('afterprint', restaurar)
  window.print()
  setTimeout(restaurar, 1000)
}
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
=======
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {  window.addEventListener('afterprint', restaurar)
  window.print()
  setTimeout(restaurar, 1000)
}

/**
 * Formata data/hora em pt-BR de forma SEGURA: valor vazio, inexistente ou
 * inválido (ex.: new Date('') → Invalid Date) exibe 'Data não registrada'
 * em vez de estourar RangeError 'Invalid time value' e derrubar a tela.
 */
function formatarDataHoraSegura(valor: string | null | undefined): string {
  if (!valor || typeof valor !== 'string' || valor.trim() === '') return 'Data não registrada'
  try {
    const d = new Date(valor.trim().replace(' ', 'T'))
    if (isNaN(d.getTime())) return 'Data não registrada'
    return d.toLocaleString('pt-BR')
  } catch (_) {
    return 'Data não registrada'
  }
}

=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
=======
=======
/** Converte '±HH:MM' (sinal opcional) em minutos, aceitando negativo; string vazia = 0; null se inválido. */
function hhmmComSinalParaMinutos(valor: string): number | null {
=======
function hhmmComSinalParaMinutos(valor: string): number | null {
  const txt = (valor || '').trim().replace(/\s+/g, '')
  if (txt === '') return 0
  const m = /^([+-]?)(\d{1,4}):([0-5]\d)$/.exec(txt)
  if (!m) return null
  const minutos = Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10)
  return m[1] === '-' ? -minutos : minutos
}

export function FolhaPontoGrade() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { user, can, isAdmin, perfil, lojaAtiva, lojasAutorizadas } = useAuth()
  const isFuncionario = perfil === 'Funcionário'
  const isGerente = perfil === 'Gerente de Loja'
  const isLoja = perfil === 'Loja'

  const [folha, setFolha] = useState<PontoFolha | null>(null)
  const [lancamentos, setLancamentos] = useState<PontoLancamentoDiario[]>([])
  const [horarioLoja, setHorarioLoja] = useState<PontoLojaHorario | null>(null)
  const [campanhasLoja, setCampanhasLoja] = useState<PontoCampanha[]>([])

  const [carregando, setCarregando] = useState<boolean>(true)
  const [salvando, setSalvando] = useState<boolean>(false)
  const [modalFechamentoAberto, setModalFechamentoAberto] = useState<boolean>(false)
  const [modalAssinaturaAberto, setModalAssinaturaAberto] = useState<boolean>(false)
  const [papelAssinaturaModal, setPapelAssinaturaModal] = useState<'funcionario' | 'gerente'>(
    'funcionario',
  )

  // HORAS ACUMULADAS ANTERIORES (saldo inicial que veio de fora do sistema):
  // inputs editáveis no padrão HH:MM com sinal (negativo permitido), salvos em
  // saldo_inicial_normal_minutos / saldo_inicial_feriado_minutos da própria folha.
  const [saldoInicialNormalInput, setSaldoInicialNormalInput] = useState<string>('')
  const [saldoInicialFeriadoInput, setSaldoInicialFeriadoInput] = useState<string>('')
  const [salvandoSaldoInicial, setSalvandoSaldoInicial] = useState<boolean>(false)

  useEffect(() => {
    if (!folha) return
    const n = folha.saldo_inicial_normal_minutos || 0
    const f = folha.saldo_inicial_feriado_minutos || 0
    setSaldoInicialNormalInput(n === 0 ? '' : minutosParaHora(n))
    setSaldoInicialFeriadoInput(f === 0 ? '' : minutosParaHora(f))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folha?.id])

  // Modal de Exclusão do Administrador
  const [modalExcluirAdminAberto, setModalExcluirAdminAberto] = useState<boolean>(false)
  const [justificativaExclusao, setJustificativaExclusao] = useState<string>('')
  const [excluindoAdmin, setExcluindoAdmin] = useState<boolean>(false)

  // Modal de Edição de Status / Observações do Administrador
  const [modalEditarAdminAberto, setModalEditarAdminAberto] = useState<boolean>(false)
  const [adminNovoStatus, setAdminNovoStatus] = useState<StatusFolhaPonto>('Em preenchimento')
  const [adminNovasObs, setAdminNovasObs] = useState<string>('')
  const [justificativaEdicao, setJustificativaEdicao] = useState<string>('')
  const [salvandoAdmin, setSalvandoAdmin] = useState<boolean>(false)

  // Modal de Reset de PIN (exclusivo para RH/Gerente/Admin com auditoria)
  const [modalResetPinAberto, setModalResetPinAberto] = useState<boolean>(false)
  const [arquivando, setArquivando] = useState<boolean>(false)

  // Modal "Solicitar correção" (gerente pede ajuste ao colaborador na conferência mensal)
  const [modalSolicitarAjusteAberto, setModalSolicitarAjusteAberto] = useState<boolean>(false)

  // Modal "Reabrir dia (RH/Admin)" — reabertura DIRETA de dia trancado (B3),
  // exclusivo RH/Administrador, com justificativa OBRIGATÓRIA (auditada no backend).
  const [modalReabrirDiaAberto, setModalReabrirDiaAberto] = useState<boolean>(false)
  const [indexDiaReabrir, setIndexDiaReabrir] = useState<number | null>(null)
  const [justificativaReaberturaDia, setJustificativaReaberturaDia] = useState<string>('')
  const [reabrindoDia, setReabrindoDia] = useState<boolean>(false)

  // ITEM (1) SALVAMENTO AUTOMÁTICO com debounce de ~1.5s
  const [statusAutosave, setStatusAutosave] = useState<
    'ocioso' | 'salvando' | 'salvo' | 'erro' | 'tentando_novamente'
  >('ocioso')
  const [idsPendentesAutosave, setIdsPendentesAutosave] = useState<Set<string>>(new Set())
  const [idsSalvandoAgora, setIdsSalvandoAgora] = useState<Set<string>>(new Set())
  const [idRetryManual, setIdRetryManual] = useState<string | null>(null)
  // Snapshot do conteúdo confirmado no servidor (última gravação bem-sucedida
  // ou carga inicial) — base do coalescing por registro do autosave.
  const ultimaGravacaoConfirmadaRef = useRef<PontoLancamentoDiario[]>([])
  const [ultimoAutosaveEm, setUltimoAutosaveEm] = useState<string | null>(null)
  const lancamentosIniciaisCarregadosRef = useRef<boolean>(false)
  // BLOQUEIO 7 DIAS: snapshot dos dias carregados do banco (referência p/ detectar
  // quais dias o usuário realmente alterou antes de salvar)
  const lancamentosCarregadosRef = useRef<PontoLancamentoDiario[]>([])
  const debounceAutosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Carrega os dados da folha e lançamentos
  const carregarDados = useCallback(async () => {
    if (!id) return
    setCarregando(true)
    try {
      // Regra de Acesso:
      // - Funcionário acessa SOMENTE a própria folha
      // - Gerente acessa apenas folhas da SUA loja
      // - Perfil 'Loja' acessa apenas folhas da SUA loja vinculada (usuarios_lojas ou lojaAtiva)
      // - RH / Administrador: acesso total
      let colabId: string | null = null
      if (isFuncionario && user) {
        try {
          const colab = await pb
            .collection('colaboradores')
            .getFirstListItem<any>(`email = '${user.email?.toLowerCase().trim()}'`)
            .catch(async () => {
              if (user.name) {
                return await pb
                  .collection('colaboradores')
                  .getFirstListItem<any>(`nome_completo ~ '${user.name.trim()}'`)
                  .catch(() => null)
              }
              return null
            })
          if (colab) {
            colabId = colab.id
          }
        } catch (e) {
          console.warn('Não foi possível identificar colaborador logado:', e)
        }
      }

      const f = await obterFolhaPonto(id)

      if (isFuncionario && colabId && f.colaborador_id !== colabId) {
        toast.error('Acesso não autorizado: você pode acessar apenas a sua própria folha de ponto.')
        navigate('/rh/folhas-ponto')
        return
      }

      if (isGerente && lojaAtiva && f.loja_atuante_id !== lojaAtiva.id) {
        toast.error('Acesso restrito: você só pode acessar folhas da sua loja atuante.')
        navigate('/rh/folhas-ponto')
        return
      }

      if (isLoja) {
        const idsLojasVinculadas = new Set<string>()
        if (lojaAtiva?.id) idsLojasVinculadas.add(lojaAtiva.id)
        if (lojasAutorizadas && Array.isArray(lojasAutorizadas)) {
          for (const l of lojasAutorizadas) {
            if (l.id) idsLojasVinculadas.add(l.id)
          }
        }
        if (
          f.loja_atuante_id &&
          idsLojasVinculadas.size > 0 &&
          !idsLojasVinculadas.has(f.loja_atuante_id)
        ) {
          toast.error(
            'Acesso restrito: o perfil Loja só pode abrir folhas de sua própria loja vinculada.',
          )
          navigate('/rh/folhas-ponto')
          return
        }
      }

      setFolha(f)

      const l = await listarLancamentosFolha(id)
      // ITEM 3 (0.0.768): dias dentro de período de férias (ferias_periodos sem
      // evento — caso Leonardo/L07) nascem tipo 'ferias' já na CARGA da folha.
      // periodosFerias é estado assíncrono (obterPeriodosFeriasColaborador); aqui
      // busca direta para aplicar no primeiro render da grade.
      let gradeFerias = l
      try {
        const periodos = await obterPeriodosFeriasColaborador(f.colaborador_id)
        if (periodos.length > 0) {
          gradeFerias = autoMarcarFeriasNaGrade(l, periodos).lancamentos
          setPeriodosFerias(periodos)
        }
      } catch {
        /* fail-open: carga segue sem férias marcadas */
      }
      setLancamentos(gradeFerias)
      lancamentosCarregadosRef.current = gradeFerias
      ultimaGravacaoConfirmadaRef.current = gradeFerias
      setIdsPendentesAutosave(new Set())
      setIdsSalvandoAgora(new Set())
      lancamentosIniciaisCarregadosRef.current = false

      if (f.loja_atuante_id) {
        const [horario, camp] = await Promise.all([
          obterHorarioLoja(f.loja_atuante_id),
          listarCampanhas(f.loja_atuante_id, f.competencia_ano),
        ])
        setHorarioLoja(horario)
        setCampanhasLoja(camp)
      }
    } catch (err) {
      console.error('Erro ao carregar folha:', err)
      toast.error('Erro ao carregar detalhes da folha de ponto.')
    } finally {
      setCarregando(false)
    }
  }, [id, isFuncionario, isGerente, user, lojaAtiva, navigate])

  useEffect(() => {
    carregarDados()
  }, [carregarDados])

  // Modal de Confirmação de Troca de Carga Horária (Exclusivo L01)
  const [modalTrocaCargaAberto, setModalTrocaCargaAberto] = useState<boolean>(false)
  const [novaCargaSelecionada, setNovaCargaSelecionada] = useState<'6h' | '8h'>('8h')
  const [alterandoCargaHoraria, setAlterandoCargaHoraria] = useState<boolean>(false)

  // Estado para o modal de Atestado da Falta Justificada
  const [modalAtestadoAberto, setModalAtestadoAberto] = useState<boolean>(false)
  const [indexDiaAtestado, setIndexDiaAtestado] = useState<number | null>(null)
  const [formAtestado, setFormAtestado] = useState<{
    tipo_atestado: string
    horas_justificadas: number
    atestado_referencia: string
  }>({
    tipo_atestado: 'Médico',
    horas_justificadas: 8,
    atestado_referencia: '',
  })

  // Regras de Edição:
  // ITEM (4) GERENTE NÃO EDITA FOLHA DO FUNCIONÁRIO:
  // - Bloquear inputs para gerente em folha aberta por funcionário (só visualizar/conferir).
  // - Permitir edição só em folhas que o próprio gerente abriu/preencheu.
  // ITEM (10) ADMIN AUTONOMIA TOTAL:
  // - Administrador pode editar e tem autonomia total em todas as fases.
  const ehArquivada = folha?.status === 'Fechada/Arquivada' || folha?.status === 'Arquivada'

  // Papel único na folha de ponto (bypass de permissões genéricas do menu):
  // gerente NUNCA edita folha de funcionário; só Funcionário (própria folha,
  // com tranca de 3 dias corridos por dia) e RH/Admin editam.
  // Terminal 'Loja' com sessão de CPF+PIN ativa: papel de FUNCIONÁRIO somente
  // quando a folha aberta é a própria folha do colaborador autenticado.
  const sessaoPin = lerColaboradorPinSessao()
  const papelFolha = papelPonto(
    perfil,
    isAdmin,
    Boolean(sessaoPin && (!folha || folha.colaborador_id === sessaoPin.id)),
  )
  const podeEditarFolha = podeEditarFolhaPonto(papelFolha, folha?.status || '')
  // Terminal de CPF+PIN: folha antiga (fora de 'Em preenchimento') abre somente em LEITURA
  // no histórico do funcionário. Dias de correção solicitada só existem em 'Em preenchimento'.
  const leituraColabPin =
    Boolean(sessaoPin) && papelFolha === 'funcionario' && folha?.status !== 'Em preenchimento'

  const podeEditar = isAdmin
    ? true
    : !podeEditarFolha || leituraColabPin
      ? false
      : ehArquivada
        ? false
        : isGerente
          ? false
          : (can('ponto', 'editar') ||
              (can('colaboradores', 'editar') && folha?.status !== 'Conferida')) &&
            folha?.status !== 'Fechada' &&
            folha?.status !== 'Aguardando assinaturas'

  // BLOQUEIO POR 3 DIAS CORRIDOS PELO PREENCHIMENTO — por dia, na tela do FUNCIONÁRIO comum
  // (a autoridade é o backend: pocketbase/hooks/ponto_bloqueio.js). RH e
  // Administrador continuam editando dias trancados.
  const agoraRef = useRef<Date>(new Date())
  const [tickTranque, setTickTranque] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setTickTranque((x) => x + 1), 60_000)
    return () => clearInterval(t)
  }, [])
  // CICLO DE CORREÇÃO DO GERENTE (B2): folha com motivo_solicitacao_ajuste
  // preenchido reabre os dias solicitados para o FUNCIONÁRIO (CPF+PIN) até o
  // FIM DO MÊS em conferência ou até salvar a correção — o que vier primeiro.
  const janelaCorrecaoAtiva = useMemo(() => {
    void tickTranque
    if (!folha || papelFolha !== 'funcionario') return false
    if (folha.status !== 'Em preenchimento') return false
    const motivo = String((folha as any).motivo_solicitacao_ajuste || '').trim()
    if (!motivo) return false
    const textoFim = fimDoMesCompetencia(
      `${folha.competencia_ano}-${String(folha.competencia_mes).padStart(2, '0')}`,
    )
    if (!textoFim) return true
    const fim = new Date(textoFim)
    if (isNaN(fim.getTime())) return true
    return agoraRef.current.getTime() <= fim.getTime()
  }, [folha, papelFolha, tickTranque])

  // Dias solicitados: os marcados individualmente pelo gerente ou, sem marcação
  // por dia, TODOS os dias com batidas da folha solicitada.
  const indicesDiasSolicitados = useMemo(() => {
    const set = new Set<number>()
    if (!janelaCorrecaoAtiva) return set
    lancamentos.forEach((lanc, idx) => {
      if (lanc.correcao_solicitada) set.add(idx)
    })
    if (set.size === 0) {
      lancamentos.forEach((lanc, idx) => {
        if (
          (lanc.entrada && lanc.entrada.trim() !== '') ||
          (lanc.saida && lanc.saida.trim() !== '')
        ) {
          set.add(idx)
        }
      })
    }
    return set
  }, [janelaCorrecaoAtiva, lancamentos])

  const diaSolicitado = (index: number) => indicesDiasSolicitados.has(index)

  // JANELA DE CONTRATO: dias ANTES da admissão ou APÓS a rescisão não podem ser
  // preenchidos (a fonte de verdade é data_admissao/data_rescisao do colaborador,
  // com fallback para contratos_trabalho). Reabertura por RH NÃO autoriza — a
  // janela não tem prazo. O servidor (ponto_bloqueio.js) devolve 400 e o front
  // mostra o toast; aqui a grade também destaca e bloqueia os campos do dia.
  const [janelaContrato, setJanelaContrato] = useState<JanelaContrato | null>(null)
  useEffect(() => {
    let vivo = true
    if (!folha?.colaborador_id) {
      setJanelaContrato(null)
      return
    }
    obterJanelaContratoColaborador(folha.colaborador_id, folha.expand?.colaborador_id ?? null)
      .then((j) => {
        if (vivo) setJanelaContrato(j)
      })
      .catch(() => {
        if (vivo) setJanelaContrato(null)
      })
    return () => {
      vivo = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folha?.colaborador_id])

  // ESCALA DA FOLHA (Fase 2): deriva de lojas.escala_5x2 da loja ATUANTE
  // (true = 5x2; false/vazio = 12/36, padrão). O sexo do colaborador alimenta a
  // regra 5x2 'domingo sim, domingo não' — mesmo padrão da janela de contrato.
  const escalaFolha = useMemo<'5x2' | '12x36'>(
    () => (resolverEscala5x2Loja(folha?.expand?.loja_atuante_id as any) ? '5x2' : '12x36'),
    [folha?.expand?.loja_atuante_id],
  )
  const [sexoColaborador, setSexoColaborador] = useState<string | null>(null)
  useEffect(() => {
    let vivo = true
    if (!folha?.colaborador_id) {
      setSexoColaborador(null)
      return
    }
    resolverSexoFolhaId(folha.colaborador_id)
      .then((s) => {
        if (vivo) setSexoColaborador(s)
      })
      .catch(() => {
        if (vivo) setSexoColaborador(null)
      })
    return () => {
      vivo = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folha?.colaborador_id])

  const indicesForaJanela = useMemo(() => {
    const set = new Set<number>()
    if (!janelaContrato) return set
    lancamentos.forEach((lanc, idx) => {
      if (diaForaDaJanelaContrato(lanc.data || '', janelaContrato)) set.add(idx)
    })
    return set
  }, [lancamentos, janelaContrato])

  // DIA FUTURO + FÉRIAS: espelha o padrão da janela de contrato. Dias com data
  // > hoje e dias dentro de período de férias do colaborador não podem ser
  // preenchidos — o servidor (ponto_bloqueio.js) recusa com 400 e o front
  // destaca a linha, trava o campo e mostra o aviso na coluna de Alertas.
  const [periodosFerias, setPeriodosFerias] = useState<PeriodoFerias[]>([])
  useEffect(() => {
    let vivo = true
    if (!folha?.colaborador_id) {
      setPeriodosFerias([])
      return
    }
    obterPeriodosFeriasColaborador(folha.colaborador_id)
      .then((p) => {
        if (vivo) setPeriodosFerias(p)
      })
      .catch(() => {
        if (vivo) setPeriodosFerias([])
      })
    return () => {
      vivo = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folha?.colaborador_id])

  // EXCEÇÃO 6h: o tipo de jornada para a validação CLT de intervalo vem do
  // cadastro do colaborador (expandido na folha); fallback: o da folha.
  const tipoJornadaColaborador: TipoJornadaPonto = useMemo(() => {
    const tj = String(
      (folha?.expand?.colaborador_id as any)?.tipo_jornada || folha?.tipo_jornada || '8h',
    ).trim()
    return (tj === '6h' || tj === '4h' ? tj : '8h') as TipoJornadaPonto
  }, [folha?.expand?.colaborador_id, folha?.tipo_jornada])

  const avisoDiaFuturoFerias = useMemo(() => {
    const mapa: Record<number, string> = {}
    lancamentos.forEach((lanc, idx) => {
      const avisoFerias = diaEmFerias(lanc.data || '', periodosFerias)
      if (avisoFerias) {
        mapa[idx] = avisoFerias
      } else if (diaFuturo(lanc.data || '')) {
        mapa[idx] = 'Dia futuro: só é possível preencher hoje ou dias passados'
      }
    })
    return mapa
  }, [lancamentos, periodosFerias])

  const diaFuturoOuFerias = (index: number) => Boolean(avisoDiaFuturoFerias[index])
  const motivoDiaFuturoFerias = (index: number) => avisoDiaFuturoFerias[index] || ''

  // FIM DO SILÊNCIO (AUTOSAVE): quando o autosave PULA a gravação por validação
  // (intervalo CLT, tranca de 3 dias, bloqueio de 7 dias), a linha afetada mostra
  // o motivo visível (status 'pulou_validacao' + texto) e sobe um toast — nunca
  // volta a 'ocioso' sem aviso.
  const [avisosAutosavePulado, setAvisosAutosavePulado] = useState<Record<number, string>>({})
  const [avisoAutosaveAtivo, setAvisoAutosaveAtivo] = useState(false)

  /** Detecta se o usuário alterou algum campo da grade em relação ao carregamento/última gravação. */
  const houveAlteracaoNaoSalva = useCallback((atual: PontoLancamentoDiario[]) => {
    if (!lancamentosIniciaisCarregadosRef.current) return false
    const base = ultimaGravacaoConfirmadaRef.current
    if (base.length === 0) return false
    return idsLancamentosAlterados(atual, base).length > 0
  }, [])

  /** Registra o motivo do pulo (linha + toast + indicador no topo). */
  const sinalizarAutosavePulado = useCallback(
    (motivo: string) => {
      setAvisoAutosaveAtivo(true)
      setAvisosAutosavePulado((prev) => {
        let mudou = false
        const novo = { ...prev }
        lancamentos.forEach((lanc, idx) => {
          if (!novo[idx]) {
            novo[idx] = motivo
            mudou = true
          }
        })
        return mudou ? novo : prev
      })
      toast.warning(
        `Alterações não salvas automaticamente: ${motivo} — salve manualmente para gravar.`,
        {
          duration: 8000,
        },
      )
    },
    [lancamentos],
  )

  /** Limpa os avisos quando a gravação volta a fluir (sem toast — apenas encerra o estado de alerta). */
  const limparAvisosAutosavePulado = useCallback(() => {
    setAvisoAutosaveAtivo(false)
    setAvisosAutosavePulado({})
  }, [])

  // Reset ao trocar de folha
  useEffect(() => {
    limparAvisosAutosavePulado()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folha?.id])

  const diaForaJanela = (index: number) => indicesForaJanela.has(index)
  const motivoForaJanela = (index: number) => {
    const l = lancamentos[index]
    if (!l || !janelaContrato) return ''
    return rotuloAvisoJanela(l.data || '', janelaContrato)
  }
  // Mensagem de bloqueio exibida ao tentar editar dia indisponível:
  // fora do contrato tem texto próprio (não é 'dia trancado' de prazo).
  const mensagemBloqueioDia = (index: number) =>
    diaForaJanela(index)
      ? `${motivoForaJanela(index)} — dia fora do contrato não pode ser preenchido.`
      : `Dia trancado: o prazo de ajuste (até 23:59 do 3º dia corrido após o preenchimento) já passou. ${motivoDiaTrancado(index)}`

  const mapaDiaTrancado = useMemo(() => {
    void tickTranque
    agoraRef.current = new Date()
    const mapa: Record<number, string> = {}
    if (papelFolha === 'funcionario' && folha) {
      lancamentos.forEach((lanc, idx) => {
        if (indicesDiasSolicitados.has(idx)) {
          return // reaberto pelo ciclo de correção: editável dentro da janela
        }
        if (!diaEditavelFuncionario(lanc, folha.status, agoraRef.current)) {
          mapa[idx] = motivoTrancadoDia(lanc, folha.status)
        }
      })
    }
    return mapa
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lancamentos, folha, tickTranque, indicesDiasSolicitados])

  // Status de salvamento POR REGISTRO (exibido na linha da grade):
  // 'salvando' → PATCH em voo; 'pendentes' → 429 esgotou tentativas, dados
  // preservados no estado até o retry (automático ou manual). A edição NUNCA
  // fica bloqueada enquanto o retry acontece.
  const statusPorId = useMemo(() => {
    const mapa = new Map<string, 'salvando' | 'pendentes' | 'pulou_validacao'>()
    for (const idr of idsSalvandoAgora) mapa.set(idr, 'salvando')
    for (const idr of idsPendentesAutosave) mapa.set(idr, 'pendentes')
    if (avisoAutosaveAtivo) {
      for (const idx of Object.keys(avisosAutosavePulado)) {
        const lanc = lancamentos[Number(idx)]
        if (lanc?.id && !mapa.has(lanc.id)) mapa.set(lanc.id, 'pulou_validacao')
      }
    }
    return mapa
  }, [
    idsSalvandoAgora,
    idsPendentesAutosave,
    avisoAutosaveAtivo,
    avisosAutosavePulado,
    lancamentos,
  ])
  const statusLancamento = (
    id: string | undefined,
  ): 'salvando' | 'pendentes' | 'pulou_validacao' | undefined =>
    id ? statusPorId.get(id) : undefined

  const diaTrancado = (index: number) => Boolean(mapaDiaTrancado[index])
  const motivoDiaTrancado = (index: number) =>
    mapaDiaTrancado[index] || motivoForaJanela(index) || motivoDiaFuturoFerias(index) || ''
  const desabilitarCampoDia = (index: number) =>
    diaTrancado(index) ||
    indicesBloqueados7Dias.includes(index) ||
    diaForaJanela(index) ||
    diaFuturoOuFerias(index)
  const motivoBloqueio7Dias = (index: number) =>
    indicesBloqueados7Dias.includes(index)
      ? 'BLOQUEIO ABSOLUTO: 7º dia consecutivo sem folga — este dia não pode ser salvo até que seja inserida a folga devida.'
      : ''

  // Dia trancado na visão do RH/Admin (para o botão de reabertura direta): usa a
  // MESMA regra do funcionário, que já respeita reaberto_ate (ciclo de correção
  // e reabertura direta) — o front NÃO recalcula prazos.
  const diaTrancadoParaRH = useCallback(
    (index: number) => {
      if (!folha) return false
      const lanc = lancamentos[index]
      if (!lanc) return false
      void tickTranque
      return !diaEditavelFuncionario(lanc, folha.status, agoraRef.current)
    },
    [folha, lancamentos, tickTranque],
  )

  // Perfil RH dedicado ou Admin com poderes de gestão de ponto
  const isRH =
    isAdmin ||
    perfil === 'RH' ||
    (!isFuncionario &&
      !isGerente &&
      !isLoja &&
      (can('ponto', 'editar') || can('colaboradores', 'editar')))

  // RH dedicado (perfil === 'RH'), sem incluir o Admin — usado nas ações que o
  // usuário igualou entre RH e Administrador na folha de ponto.
  const isRHDedicado = perfil === 'RH'

  // Permissão estrita para fechar a folha: RH / Admin (Gerente, Funcionário e Loja NÃO fecham)
  // Folha arquivada NÃO pode ser fechada novamente sem desarquivar
  const podeFechar = isRH && !ehArquivada

  // Horas acumuladas anteriores: MESMA regra de permissão da edição da folha
  // (folhas fechadas/assinadas/arquivadas ficam imutáveis, exceto pela autonomia do Admin já existente)
  const podeEditarSaldoInicial = podeEditar

  // Salva o saldo inicial (normal e/ou feriado) na folha e já recomputa o saldo do ciclo,
  // que é (soma dos lançamentos) + saldo inicial — mesmo critério de salvarGradePonto.
  const salvarSaldoInicial = useCallback(
    async (campo: 'normal' | 'feriado') => {
      if (!folha || !podeEditarSaldoInicial || salvandoSaldoInicial) return
      const novoNormal =
        campo === 'normal'
          ? hhmmComSinalParaMinutos(saldoInicialNormalInput)
          : folha.saldo_inicial_normal_minutos || 0
      const novoFeriado =
        campo === 'feriado'
          ? hhmmComSinalParaMinutos(saldoInicialFeriadoInput)
          : folha.saldo_inicial_feriado_minutos || 0
      if (novoNormal === null || novoFeriado === null) {
        toast.error(
          'Horas acumuladas anteriores inválidas: use o formato HH:MM, com sinal para negativo (ex.: 10:00 ou -05:30).',
        )
        return
      }
      if (
        novoNormal === (folha.saldo_inicial_normal_minutos || 0) &&
        novoFeriado === (folha.saldo_inicial_feriado_minutos || 0)
      ) {
        return
      }
      setSalvandoSaldoInicial(true)
      try {
        const atualizada = await pb.collection('ponto_folhas').update<PontoFolha>(
          folha.id,
          {
            saldo_inicial_normal_minutos: novoNormal,
            saldo_inicial_feriado_minutos: novoFeriado,
            // saldo do ciclo = soma dos lançamentos do mês + saldo inicial
            // (recalculado aqui porque o memo do ciclo é declarado depois desta função)
            ...(() => {
              const isShopping = folha.expand?.loja_atuante_id?.local_tipo === 'Loja de Shopping'
              const jornada440Loja = Boolean(folha.expand?.loja_atuante_id?.ponto_jornada_440)
              const saldos = calcularSaldosLancamentos(
                lancamentos,
                folha.tipo_jornada,
                isShopping,
                horarioLoja,
                campanhasLoja,
                Boolean(folha.expand?.loja_atuante_id?.ponto_sabado_sem_limite),
                jornada440Loja,
                // ESCALA + SEXO (Fase 2): motor 5x2/12x36 correto também no
                // recálculo do saldo inicial manual.
                escalaFolha,
                sexoColaborador,
              )
              return {
                saldo_normal_minutos: saldos.saldoNormal + novoNormal,
                saldo_feriado_minutos: saldos.saldoFeriado + novoFeriado,
              }
            })(),
          },
          {
            expand:
              'colaborador_id,colaborador_id.cargo_id,loja_atuante_id,conferido_por_id,fechado_por_id',
          },
        )
        setFolha(atualizada)
        toast.success('Horas acumuladas anteriores salvas e somadas ao saldo do ciclo.')
        try {
          if (user?.id) {
            await pb.collection('auditoria').create({
              usuario_id: user.id,
              entidade: 'ponto_folhas',
              registro_id: folha.id,
              campo: 'SALDO_INICIAL_MANUAL (horas acumuladas anteriores)',
              valor_anterior: JSON.stringify({
                normal: folha.saldo_inicial_normal_minutos || 0,
                feriado: folha.saldo_inicial_feriado_minutos || 0,
              }),
              valor_novo: JSON.stringify({ normal: novoNormal, feriado: novoFeriado }),
              justificativa: `Horas acumuladas anteriores ajustadas manualmente por ${
                user.name || user.email
              } na grade da folha.`,
            })
          }
        } catch (errAud) {
          console.warn('Falha ao registrar auditoria do saldo inicial:', errAud)
        }
      } catch (e: any) {
        console.error('Erro ao salvar horas acumuladas anteriores:', e)
        toast.error(e?.message || 'Erro ao salvar horas acumuladas anteriores.')
      } finally {
        setSalvandoSaldoInicial(false)
      }
    },
    [
      folha,
      podeEditarSaldoInicial,
      salvandoSaldoInicial,
      saldoInicialNormalInput,
      saldoInicialFeriadoInput,
      lancamentos,
      horarioLoja,
      campanhasLoja,
      user,
      escalaFolha,
      sexoColaborador,
    ],
  )
  // As 2 assinaturas concluídas (Funcionário e Gerente)
  const funcionarioAssinou = Boolean(folha?.assinatura_funcionario_cpf)
  const gerenteAssinou = Boolean(folha?.assinatura_gerente_cpf)
  const duasAssinaturasConcluidas = funcionarioAssinou && gerenteAssinou

  // ITEM (3) RESETAR PIN:
  // "Gerente não pode ter o campo resetar pin na tela de folha de ponto, somente o RH e o administrador podem ter esta condição."
  const podeResetarPin =
    !isLoja && !isFuncionario && !isGerente && (isAdmin || isRH || can('colaboradores', 'editar'))

  // Ref para ter sempre os dados mais recentes no autosave sem disparar loops
  const dadosAutosaveRef = useRef({
    folha,
    lancamentosAtualizados: [] as PontoLancamentoDiario[],
    podeEditar,
    salvando: false,
    userId: user?.id,
  })

  // Recálculo dinâmico na memória a cada digitação de batida ou folga
  const {
    lancamentosAtualizados,
    saldoNormalMinutos,
    saldoFeriadoMinutos,
    saldoHorasCompensarMinutos,
    totalTrabalhadoMinutos,
    totalJustificadoMinutos,
    temBloqueio7Dias,
    errosBloqueio,
    totalAlertasVermelhos,
    indicesBloqueados7Dias,
    alertaFolgas5x2,
    alertasEscala,
    alertasEscalaPorDia,
    diasTrabalhadosFerias,
  } = useMemo(() => {
    if (!folha) {
      return {
        lancamentosAtualizados: lancamentos,
        saldoNormalMinutos: 0,
        saldoFeriadoMinutos: 0,
        saldoHorasCompensarMinutos: 0,
        totalTrabalhadoMinutos: 0,
        totalJustificadoMinutos: 0,
        temBloqueio7Dias: false,
        errosBloqueio: [],
        totalAlertasVermelhos: 0,
        indicesBloqueados7Dias: [] as number[],
        alertaFolgas5x2: [] as string[],
        alertasEscala: [] as string[],
        alertasEscalaPorDia: {} as Record<string, string[]>,
        diasTrabalhadosFerias: [] as string[],
      }
    }

    const isShopping = folha.expand?.loja_atuante_id?.local_tipo === 'Loja de Shopping'
    const jornada440Loja = Boolean(folha.expand?.loja_atuante_id?.ponto_jornada_440)

    // ITEM 3 (0.0.768): aplica a marcação automática de férias ANTES do motor de
    // recálculo — todo dia dentro de um período (início/fim inclusivos) entra no
    // fluxo como tipo 'ferias' (dia em branco, sem débito), garantindo que o
    // autosave/salvarGradePonto grave tipo_dia 'ferias'. O helper preserva as
    // batidas do dia que JÁ tem entrada E saída (trabalhou nas férias) e devolve
    // esses dias para o alerta de revisão.
    const { lancamentos: lancamentosComFerias, diasTrabalhadosFerias } = autoMarcarFeriasNaGrade(
      lancamentos,
      periodosFerias,
    )

    const resultado = recalcularEValidarGrade(
      lancamentosComFerias,
      // Exceção 6h: usa o tipo de jornada do COLABORADOR (fonte de verdade do
      // cadastro); fallback: o da folha.
      tipoJornadaColaborador,
      isShopping,
      horarioLoja,
      campanhasLoja,
      Boolean(folha.expand?.loja_atuante_id?.ponto_sabado_sem_limite),
      jornada440Loja,
      // JANELA DE CONTRATO: dia anterior à admissão / posterior à rescisão vira
      // 'afastado' com jornada 0 e débito 0 — mesmo que um caminho antigo
      // (reabertura/ajuste RH) tenha aplicado o aviso sem converter o tipo
      // (caso Diana Aline 11/2026, dia 26/10).
      janelaContrato,
      // ESCALA + SEXO (Fase 2): o motor 5x2 (42h/sem, 8h24/dia, 2 folgas seg–dom)
      // ou 12/36 (janelas de 2 semanas, 84h) é escolhido por lojas.escala_5x2;
      // o sexo alimenta a regra 'domingo sim, domingo não'.
      escalaFolha,
      sexoColaborador,
    )

    // Os cartões de saldo devem exibir o mesmo critério do fechamento:
    // lançamentos do mês + horas acumuladas anteriores (saldo inicial),
    // que já soma em saldo_normal_minutos / saldo_feriado_minutos no banco.
    return {
      ...resultado,
      lancamentosAtualizados: resultado.lancamentosAtualizados,
      saldoNormalMinutos: resultado.saldoNormalMinutos + (folha.saldo_inicial_normal_minutos || 0),
      saldoFeriadoMinutos:
        resultado.saldoFeriadoMinutos + (folha.saldo_inicial_feriado_minutos || 0),
      diasTrabalhadosFerias,
    }
  }, [
    lancamentos,
    folha,
    horarioLoja,
    campanhasLoja,
    periodosFerias,
    janelaContrato,
    escalaFolha,
    sexoColaborador,
  ])

  // TOTAL do Banco de Horas com o MESMO critério do card do cabeçalho: soma dos
  // saldo_dia dos lançamentos por banco_tipo + acumulado anterior (saldo_inicial).
  // Usado no bloco Destinação dos Saldos e ao regravar os saldos no ciclo de
  // correção — folha.saldo_normal_minutos já inclui o saldo inicial (convenção
  // da 0255/hook ponto_batch), somá-lo de novo duplicaria o acumulado.
  const saldosBancoTotal = useMemo(() => {
    let normalMes = 0
    let feriadoMes = 0
    for (const item of lancamentosAtualizados) {
      const saldoDia = item.saldo_dia_minutos || 0
      if (saldoDia === 0) continue
      if (item.banco_tipo === 'feriado') {
        feriadoMes += saldoDia
      } else {
        normalMes += saldoDia
      }
    }
    return {
      normalMes,
      feriadoMes,
      normalTotal: normalMes + (folha?.saldo_inicial_normal_minutos || 0),
      feriadoTotal: feriadoMes + (folha?.saldo_inicial_feriado_minutos || 0),
    }
  }, [
    lancamentosAtualizados,
    folha?.saldo_inicial_normal_minutos,
    folha?.saldo_inicial_feriado_minutos,
  ])

  // BLOQUEIO 7 DIAS: dias alterados pelo usuário que caem A PARTIR do 7º
  // consecutivo — só estes impedem o salvamento; os demais dias salvam normal.
  const indicesBloqueadosAlterados = useMemo(() => {
    if (indicesBloqueados7Dias.length === 0) return []
    return indicesBloqueados7Dias.filter(
      (idx) => lancamentos[idx] !== lancamentosCarregadosRef.current[idx],
    )
  }, [indicesBloqueados7Dias, lancamentos])

  // CICLO DE CORREÇÃO: salva diretamente os dias solicitados pelo gerente.
  // Necessário porque o serviço salvarGradePonto pula dias trancados (3 dias corridos
  // vencido) — estes estão reabertos pela solicitação e o hook do servidor
  // (ponto_bloqueio.js) aceita o update enquanto o motivo estiver preenchido.
  const salvarDiasSolicitadosCorrecao = async (): Promise<PontoLancamentoDiario[] | null> => {
    if (!folha || papelFolha !== 'funcionario' || !janelaCorrecaoAtiva) return null
    const atualizados: PontoLancamentoDiario[] = []
    for (let idx = 0; idx < lancamentosAtualizados.length; idx++) {
      if (!indicesDiasSolicitados.has(idx)) continue
      const item = lancamentosAtualizados[idx]
      if (!item?.id) continue
      const tipoDiaNormalizado = item.tipo_dia || (item.eh_folga ? 'folga' : 'trabalho')
      const atualizado = await pb
        .collection('ponto_lancamentos_diarios')
        .update<PontoLancamentoDiario>(item.id, {
          tipo_dia: tipoDiaNormalizado,
          tipo_atestado: item.tipo_atestado || '',
          atestado_dias: item.atestado_dias || 0,
          atestado_referencia: item.atestado_referencia || '',
          horas_justificadas_minutos: item.horas_justificadas_minutos || 0,
          horas_compensar_minutos: item.horas_compensar_minutos || 0,
          eh_feriado: Boolean(item.eh_feriado),
          nome_feriado: item.nome_feriado || '',
          eh_folga: tipoDiaNormalizado === 'folga',
          entrada: item.entrada || '',
          intervalo1_saida: item.intervalo1_saida || '',
          intervalo1_retorno: item.intervalo1_retorno || '',
          intervalo2_saida: item.intervalo2_saida || '',
          intervalo2_retorno: item.intervalo2_retorno || '',
          saida: item.saida || '',
          horas_trabalhadas_minutos: item.horas_trabalhadas_minutos || 0,
          jornada_prevista_minutos: item.jornada_prevista_minutos || 0,
          credito_minutos: item.credito_minutos || 0,
          debito_minutos: item.debito_minutos || 0,
          saldo_dia_minutos: item.saldo_dia_minutos || 0,
          banco_tipo: item.banco_tipo || 'normal',
          inconsistencias: item.inconsistencias || [],
          justificativa: item.justificativa || '',
        })
      atualizados.push(atualizado)
    }

    // REGRA DA 0.0.751: o ciclo de correção grava lançamentos sem passar pelo
    // caminho de salvamento completo — regrava os saldos da folha (mesmo critério
    // do card Banco de Horas: soma saldo_dia por banco_tipo + saldo inicial).
    try {
      await regravarSaldosFolhaCorrecao()
    } catch (eSaldos) {
      console.warn('Falha ao regravar saldos da folha após correção de dias:', eSaldos)
    }

    return atualizados
  }

  // REGRA DA 0.0.751: o ciclo de correção grava lançamentos sem passar pelo
  // caminho de salvamento completo — regravar os saldos da folha com o mesmo
  // critério do card Banco de Horas (soma saldo_dia por banco_tipo + saldo
  // inicial), campo a campo no payload.
  const regravarSaldosFolhaCorrecao = useCallback(async () => {
    if (!folha) return
    try {
      await pb.collection('ponto_folhas').update(folha.id, {
        saldo_normal_minutos: saldosBancoTotal.normalTotal,
        saldo_feriado_minutos: saldosBancoTotal.feriadoTotal,
      })
    } catch (eSaldos) {
      console.warn('Falha ao regravar saldos da folha após correção de dias:', eSaldos)
    }
  }, [folha, saldosBancoTotal])

  // Mantém refs atualizadas para o timer do debounce de autosave
  useEffect(() => {
    dadosAutosaveRef.current = {
      folha,
      lancamentosAtualizados,
      podeEditar,
      salvando,
      userId: user?.id,
    }
  }, [folha, lancamentosAtualizados, podeEditar, salvando, user?.id])

  // ITEM (1) DEBOUNCE AUTOSAVE (~1.5s):
  // Sempre que houver alteração nos lançamentos na fase 'Em preenchimento', salva automaticamente.
  useEffect(() => {
    // Não executa no primeiro render antes do carregamento
    if (!lancamentosIniciaisCarregadosRef.current) {
      if (lancamentos.length > 0) {
        lancamentosIniciaisCarregadosRef.current = true
      }
      return
    }

    if (!folha || folha.status !== 'Em preenchimento' || !podeEditar) {
      return
    }

    // Autosave NÃO deve tentar gravar dias com intervalo CLT insuficiente (evita loop de erro):
    // a validação definitiva roda no handleSalvar e em salvarGradePonto.
    // Exceção 6h: passa o tipo de jornada do colaborador (dia até 7h aceita 15–30 min).
    // FIM DO SILÊNCIO: ao pular a gravação por validação, o motivo fica visível
    // na linha (status 'pulou_validacao') e sobe toast — nunca volta a 'ocioso' calado.
    const bloqueiosIntervaloAutosave = validarIntervalosCLTGrade(
      lancamentos,
      tipoJornadaColaborador,
    )
    if (bloqueiosIntervaloAutosave.length > 0) {
      setStatusAutosave('ocioso')
      sinalizarAutosavePulado(
        `Intervalo intrajornada insuficiente em ${montarMensagemBloqueioIntervalos(bloqueiosIntervaloAutosave)}`,
      )
      return
    }

    // BLOQUEIO 7 DIAS (PARCIAL): se o usuário alterou dia a partir do 7º consecutivo,
    // o autosave NÃO grava (esses dias ficam trancados); o handleSalvar é quem mostra
    // o toast e salva o restante da folha normalmente.
    if (indicesBloqueadosAlterados.length > 0) {
      setStatusAutosave('ocioso')
      sinalizarAutosavePulado(
        `7º dia consecutivo sem folga (${indicesBloqueadosAlterados
          .map((idx) =>
            lancamentos[idx]?.data ? formatarDataDDMMAA(lancamentos[idx].data) : 'dia',
          )
          .join(', ')})`,
      )
      return
    }

    if (debounceAutosaveTimerRef.current) {
      clearTimeout(debounceAutosaveTimerRef.current)
    }

    // COALESCING POR REGISTRO: o autosave só grava os lançamentos cujo conteúdo
    // difere da última gravação confirmada. Digitação rápida em vários campos da
    // mesma linha vira UM único PATCH por registro, ~2,5s após a última tecla —
    // antes, TODO o conteúdo da folha era regravado a cada disparo (429s).
    setStatusAutosave('salvando')

    debounceAutosaveTimerRef.current = setTimeout(async () => {
      const atual = dadosAutosaveRef.current
      if (
        !atual.folha ||
        atual.folha.status !== 'Em preenchimento' ||
        !atual.podeEditar ||
        atual.salvando
      ) {
        setStatusAutosave('ocioso')
        return
      }

      const idsAlterados = idsLancamentosAlterados(
        atual.lancamentosAtualizados,
        ultimaGravacaoConfirmadaRef.current,
      )
      if (idsAlterados.length === 0) {
        setStatusAutosave('ocioso')
        return
      }

      const idsNoLote = new Set(idsAlterados)
      setIdsSalvandoAgora(idsNoLote)
      setIdsPendentesAutosave((prev) => {
        const novo = new Set(prev)
        for (const idr of idsNoLote) novo.delete(idr)
        return novo
      })

      try {
        // SALVAR EM LOTE: envia TODOS os dias alterados numa ÚNICA requisição
        // (POST /backend/v1/ponto/batch) — antes eram ~30 PATCHs por folha, que
        // estouravam o rate limit (429). Cada dia é validado no servidor pelos
        // hooks ponto_bloqueio.js; recusa em um dia aborta o lote com 400.
        // Retry automático (1s, 3s, 8s) quando o servidor recusar com 429.
        const destino = new Map<string, PontoLancamentoDiario>()
        for (const item of atual.lancamentosAtualizados) {
          if (item.id && idsNoLote.has(item.id)) destino.set(item.id, item)
        }
        const itensLote = Array.from(destino.values())
        let persistidos: PontoLancamentoDiario[] = []
        try {
          const resultado = await comRetry429(
            () => salvarDiasEmLote(atual.folha.id, itensLote),
            (tentativa) => {
              // Ainda em retry — linhas mostram 'Não salvou — tentando de novo'
              setStatusAutosave('tentando_novamente')
              console.warn(
                `Autosave do ponto: 429 no lote (folha ${atual.folha.id}), tentativa ${tentativa} após backoff`,
              )
            },
          )
          // Dias gravados: só os confirmados pelo servidor; os recusados pelo
          // bloqueio (Dia trancado, janela de contrato, dia futuro, férias)
          // ficam na linha vermelha/pendente — SEM abortar o restante do lote.
          const idsFalhados = new Set((resultado.falhados || []).map((f) => f.id))
          persistidos = itensLote.filter((item) => !idsFalhados.has(item.id as string))
          setIdsSalvandoAgora(new Set())
          setIdsPendentesAutosave((prev) => {
            const novo = new Set(prev)
            for (const idr of idsNoLote) novo.delete(idr)
            for (const idf of idsFalhados) novo.add(idf)
            return novo
          })
          if (idsFalhados.size > 0) {
            // Motivos devolvidos pelo ponto_bloqueio.js, um toast por dia.
            for (const f of resultado.falhados || []) {
              toast.error(`Preenchimento não salvo (dia ${f.id}): ${f.mensagem}`, {
                duration: 8000,
              })
            }
          }
        } catch (erroLote: any) {
          const statusLote = Number(erroLote?.status || 0)
          if (ehErro429(erroLote) || statusLote >= 500 || statusLote === 0) {
            // 429 esgotado (ou erro transitório): dado fica pendente no estado e
            // as linhas sinalizam — o usuário pode tentar de novo manualmente.
            setIdsSalvandoAgora((prev) => {
              const novo = new Set(prev)
              for (const idr of idsNoLote) novo.delete(idr)
              return novo
            })
            setIdsPendentesAutosave((prev) => {
              const novo = new Set(prev)
              for (const idr of idsNoLote) novo.add(idr)
              return novo
            })
            setStatusAutosave('erro')
            toast.error(
              'Não foi possível salvar agora (servidor ocupado ou conexão instável). O conteúdo digitado está preservado — clique em "Tentar de novo" ou continue editando.',
              { duration: 8000 },
            )
            return
          }
          throw erroLote
        }

        // Atualiza o estado local com o que o servidor confirmou (sem sobrescrever
        // edições feitas enquanto a gravação estava em voo).
        if (persistidos.length > 0) {
          setLancamentos((prev) =>
            prev.map((l) => {
              if (!idsNoLote.has(l.id as string)) return l
              const gravado = persistidos.find((p) => p.id === l.id)
              return gravado ? { ...l, ...gravado, preenchido_em: l.preenchido_em } : l
            }),
          )
          const mapaPersistidos = new Map(persistidos.map((p) => [p.id, p]))
          ultimaGravacaoConfirmadaRef.current = ultimaGravacaoConfirmadaRef.current.map(
            (l) => mapaPersistidos.get(l.id) || l,
          )
        }
        try {
          await salvarDiasSolicitadosCorrecao()
        } catch (eDias) {
          console.warn('Falha ao salvar dias da correção solicitada no autosave:', eDias)
        }

        // CICLO DE CORREÇÃO: o autosave também conclui o ciclo — limpa o motivo
        // na folha para os dias trancarem de novo (a janela encerra ao salvar).
        if (janelaCorrecaoAtiva) {
          try {
            await pb.collection('ponto_folhas').update(atual.folha.id, {
              motivo_solicitacao_ajuste: '',
            })
            setFolha((f) => (f ? ({ ...f, motivo_solicitacao_ajuste: '' } as PontoFolha) : f))
          } catch (eCiclo) {
            console.warn('Falha ao concluir o ciclo de correção no autosave:', eCiclo)
          }
        }

        setStatusAutosave(idsPendentesAutosave.size > 0 ? 'erro' : 'salvo')
        const agora = new Date()
        const hh = String(agora.getHours()).padStart(2, '0')
        const mm = String(agora.getMinutes()).padStart(2, '0')
        const ss = String(agora.getSeconds()).padStart(2, '0')
        setUltimoAutosaveEm(`${hh}:${mm}:${ss}`)
      } catch (e: any) {
        // O servidor (ponto_bloqueio.js) devolve 400 'Dia trancado...' quando o
        // prazo de 3 dias corridos de algum dia alterado já venceu — mostrar o motivo na tela
        // em vez de falhar em silêncio.
        const msg = String(e?.message || e?.response?.message || '')
        // 400 do servidor por dia fora da janela de contrato, dia futuro ou férias
        // (ponto_bloqueio.js) — todos herdam o prefixo 'Preenchimento não salvo:'.
        const foraJanela = /fora da janela|fora do contrato|dia futuro|período de férias/i.test(msg)
        const travado =
          /Dia trancado/i.test(msg) ||
          foraJanela ||
          e?.status === 400 ||
          e?.response?.status === 400
        if (msg) {
          toast.error(
            foraJanela ? `Preenchimento não salvo: ${msg}` : `Autosave não concluído: ${msg}`,
            { duration: travado ? 8000 : 5000 },
          )
        } else {
          console.warn('Erro silencioso no autosave:', e)
        }
        setIdsPendentesAutosave((prev) => {
          const novo = new Set(prev)
          for (const idr of idsNoLote) novo.add(idr)
          return novo
        })
        setStatusAutosave('erro')
      }
    }, 2500)

    return () => {
      if (debounceAutosaveTimerRef.current) {
        clearTimeout(debounceAutosaveTimerRef.current)
      }
    }
  }, [lancamentos, folha?.status, podeEditar, janelaCorrecaoAtiva])

  // RETRY MANUAL: regrava agora os registros que continuam pendentes (429 esgotado
  // ou erro transitório), com o mesmo backoff do autosave. A edição segue livre —
  // o usuário pode continuar digitando enquanto o retry roda.
  const handleRetryAutosavePendentes = async () => {
    const pendentes = Array.from(idsPendentesAutosave)
    if (pendentes.length === 0) return
    setIdRetryManual('lote')
    setIdsSalvandoAgora((prev) => {
      const novo = new Set(prev)
      for (const idr of pendentes) novo.add(idr)
      return novo
    })
    try {
      const destino = new Map<string, PontoLancamentoDiario>()
      for (const item of lancamentos) {
        if (item.id && pendentes.includes(item.id)) destino.set(item.id, item)
      }
      // RETRY EM LOTE: mesmas regras do autosave — uma única requisição com os
      // dias pendentes, em vez de um PATCH por dia (que estourava o rate limit).
      // Dias recusados pelo bloqueio ficam pendentes (linha vermelha) com o
      // motivo no toast; os demais saem da pendência e são gravados.
      let persistidos: PontoLancamentoDiario[] = []
      try {
        const resultado = await salvarDiasEmLote(folha!.id, Array.from(destino.values()), () =>
          setStatusAutosave('tentando_novamente'),
        )
        const idsFalhados = new Set((resultado.falhados || []).map((f) => f.id))
        persistidos = Array.from(destino.values()).filter((i) => !idsFalhados.has(i.id as string))
        setIdsPendentesAutosave((prevSet) => {
          const novo = new Set(prevSet)
          for (const idr of persistidos) novo.delete(idr.id as string)
          return novo
        })
        setIdsSalvandoAgora(new Set())
        for (const f of resultado.falhados || []) {
          toast.error(`Preenchimento não salvo (dia ${f.id}): ${f.mensagem}`, { duration: 8000 })
        }
      } catch (erroLote: any) {
        const statusLote = Number(erroLote?.status || 0)
        if (!(ehErro429(erroLote) || statusLote >= 500 || statusLote === 0)) throw erroLote
        // 429 esgotado / erro transitório: mantém pendentes; toast abaixo.
      }
      if (persistidos.length > 0) {
        const mapaPersistidos = new Map(persistidos.map((p) => [p.id, p]))
        ultimaGravacaoConfirmadaRef.current = ultimaGravacaoConfirmadaRef.current.map(
          (l) => mapaPersistidos.get(l.id) || l,
        )
        setLancamentos((prev) =>
          prev.map((l) => (mapaPersistidos.has(l.id) ? { ...l, ...mapaPersistidos.get(l.id) } : l)),
        )
      }
      setStatusAutosave(idsPendentesAutosave.size === 0 ? 'salvo' : 'erro')
      if (persistidos.length > 0) toast.success('Salvamento concluído após nova tentativa.')
    } catch (e: any) {
      console.error('Erro no retry manual do autosave:', e)
      toast.error(e?.message || 'Não foi possível salvar agora. Tente novamente.')
      setStatusAutosave('erro')
    } finally {
      setIdRetryManual(null)
    }
  }

  // Alternar se o dia é feriado (ex.: Feriado Municipal ou Estadual)
  const handleToggleFeriado = (index: number) => {
    if (!podeEditar) return
    // JANELA DE CONTRATO: dia anterior à admissão / posterior à rescisão não
    // muda de tipo NEM volta a 'trabalho' — um dia fora do contrato nunca gera
    // falta injustificada em nenhum caminho (alteração de tipo inclusive).
    if (indicesForaJanela.has(index)) {
      toast.error(
        `${motivoForaJanela(index)} — dia fora do contrato não pode ter o tipo alterado.`,
        { duration: 6000 },
      )
      return
    }
    if (desabilitarCampoDia(index)) {
      toast.error(mensagemBloqueioDia(index), { duration: 6000 })
      return
    }
    const atual = lancamentos[index]
    const novoEhFeriado = !atual.eh_feriado
    setLancamentos((prev) => {
      const clone = [...prev]
      clone[index] = {
        ...clone[index],
        eh_feriado: novoEhFeriado,
        nome_feriado: novoEhFeriado ? clone[index].nome_feriado || 'Feriado Municipal' : '',
        banco_tipo: novoEhFeriado ? 'feriado' : 'normal',
      }
      return clone
    })
    toast.success(
      novoEhFeriado
        ? 'Dia marcado como FERIADO (horas contam para saldo Feriado/Domingo separado).'
        : 'Dia desmarcado como feriado (horas voltam ao saldo normal).',
    )
  }

  // Manipulador de alteração de campo em um dia da grade
  // (recusa alteração em dia trancado — 3 dias corridos do preenchimento — no perfil funcionário)
  const handleAlterarCampo = (index: number, campo: keyof PontoLancamentoDiario, valor: any) => {
    if (desabilitarCampoDia(index)) {
      toast.error(mensagemBloqueioDia(index), { duration: 6000 })
      return
    }
    setLancamentos((prev) => {
      const novos = [...prev]
      novos[index] = {
        ...novos[index],
        [campo]: valor,
      }
      return novos
    })
  }

  // Alteração de Tipo de Dia (Trabalho, Folga semanal, Folga banco horas, Compensação de Feriado, Falta Injustificada, Falta Justificada, Afastado, Férias)
  const handleAlterarTipoDia = (
    index: number,
    novoTipo:
      | 'trabalho'
      | 'folga'
      | 'folga_semanal'
      | 'folga_banco_horas'
      | 'folga_feriado'
      | 'folga_compensatoria'
      | 'falta_injustificada'
      | 'falta_justificada'
      | 'afastado'
      | 'ferias',
  ) => {
    if (!podeEditar) return
    // JANELA DE CONTRATO: dia anterior à admissão / posterior à rescisão não
    // muda de tipo NEM volta a 'trabalho' — um dia fora do contrato nunca vira
    // falta injustificada nem gera débito em nenhum caminho do motor.
    if (indicesForaJanela.has(index)) {
      toast.error(
        `${motivoForaJanela(index)} — dia fora do contrato não pode ter o tipo alterado.`,
        { duration: 6000 },
      )
      return
    }
    if (desabilitarCampoDia(index)) {
      toast.error(mensagemBloqueioDia(index), { duration: 6000 })
      return
    }

    if (novoTipo === 'falta_justificada') {
      const item = lancamentos[index]
      setIndexDiaAtestado(index)
      const prevMinutos =
        item?.horas_justificadas_minutos !== undefined
          ? item.horas_justificadas_minutos
          : folha?.tipo_jornada === '6h'
            ? 360
            : 480
      setFormAtestado({
        tipo_atestado: item?.tipo_atestado || 'Médico',
        horas_justificadas: Number((prevMinutos / 60).toFixed(2)),
        atestado_referencia: item?.atestado_referencia || '',
      })
      setModalAtestadoAberto(true)
      return
    }

    setLancamentos((prev) => {
      const clone = [...prev]
      const item = clone[index]
      if (!item) return prev

      const atualizado = { ...item, tipo_dia: novoTipo }

      if (
        novoTipo === 'folga' ||
        novoTipo === 'folga_semanal' ||
        novoTipo === 'folga_banco_horas' ||
        novoTipo === 'folga_feriado' ||
        novoTipo === 'folga_compensatoria' ||
        novoTipo === 'ferias'
      ) {
        atualizado.eh_folga = true
        atualizado.entrada = ''
        atualizado.intervalo1_saida = ''
        atualizado.intervalo1_retorno = ''
        atualizado.intervalo2_saida = ''
        atualizado.intervalo2_retorno = ''
        atualizado.saida = ''
      } else if (novoTipo === 'falta_injustificada') {
        atualizado.eh_folga = false
        atualizado.entrada = ''
        atualizado.intervalo1_saida = ''
        atualizado.intervalo1_retorno = ''
        atualizado.intervalo2_saida = ''
        atualizado.intervalo2_retorno = ''
        atualizado.saida = ''
      } else if (novoTipo === 'afastado') {
        atualizado.eh_folga = false
        atualizado.entrada = ''
        atualizado.intervalo1_saida = ''
        atualizado.intervalo1_retorno = ''
        atualizado.intervalo2_saida = ''
        atualizado.intervalo2_retorno = ''
        atualizado.saida = ''
        atualizado.horas_trabalhadas_minutos = 0
        atualizado.jornada_prevista_minutos = 0
        atualizado.credito_minutos = 0
        atualizado.debito_minutos = 0
        atualizado.saldo_dia_minutos = 0
        atualizado.horas_compensar_minutos = 0
        if (!atualizado.justificativa) {
          atualizado.justificativa = 'Afastamento'
        }
      } else {
        // trabalho
        atualizado.eh_folga = false
      }

      clone[index] = atualizado
      return clone
    })
  }

  // Ação de Arquivar Folha (Passo Final do RH)
  const handleArquivarFolha = async () => {
    if (!folha) return
    if (
      !window.confirm(
        'Confirma o arquivamento desta folha de ponto? Ela será movida para "Fechada/Arquivada".',
      )
    ) {
      return
    }
    setArquivando(true)
    try {
      const atualizada = await arquivarFolhaPonto({
        folhaId: folha.id,
        usuarioId: user?.id || '',
        usuarioNome: user?.name || user?.email || 'RH',
      })
      setFolha(atualizada)
      toast.success('Folha de ponto assinada e arquivada com sucesso!')
    } catch (err: any) {
      console.error('Erro ao arquivar folha:', err)
      toast.error(err.message || 'Erro ao arquivar folha de ponto.')
    } finally {
      setArquivando(false)
    }
  }

  // EXCLUSIVO L01: Identifica se a folha pertence à Loja 01
  const ehFolhaL01 = useMemo(() => {
    const cod = (folha?.expand?.loja_atuante_id?.codigo || '').trim().toUpperCase()
    return cod === 'L01' || cod === 'L1' || cod === 'LOJA 01' || cod === 'LOJA 1'
  }, [folha?.expand?.loja_atuante_id?.codigo])

  // Bloqueio de troca de carga horária: folha com assinaturas ou status Fechada / Arquivada
  const bloqueiaTrocaCarga = useMemo(() => {
    if (!folha) return true
    if (
      folha.status === 'Fechada' ||
      folha.status === 'Fechada/Arquivada' ||
      folha.status === 'Arquivada'
    ) {
      return true
    }
    if (Boolean(folha.assinatura_funcionario_cpf) || Boolean(folha.assinatura_gerente_cpf)) {
      return true
    }
    return false
  }, [folha])

  // Solicita confirmação para alterar carga horária (Exclusivo L01)
  const handleSolicitarTrocaCarga = (novaCarga: '6h' | '8h') => {
    if (!folha || folha.tipo_jornada === novaCarga) return
    if (bloqueiaTrocaCarga) {
      toast.error(
        'Não é permitido alterar a carga horária de uma folha já assinada ou fechada/arquivada.',
      )
      return
    }
    setNovaCargaSelecionada(novaCarga)
    setModalTrocaCargaAberto(true)
  }

  // Executa a troca de carga horária, regera as jornadas previstas/intervalos preservando marcações reais e recalcula saldos
  const handleConfirmarTrocaCarga = async () => {
    if (!folha) return
    const novaCarga = novaCargaSelecionada
    const eh6h = novaCarga === '6h'
    const isShopping = folha.expand?.loja_atuante_id?.local_tipo === 'Loja de Shopping'

    setAlterandoCargaHoraria(true)
    try {
      // Regerar jornada_prevista e intervalos dos dias conforme padrão existente preservando batidas reais
      const novosLancamentos: PontoLancamentoDiario[] = lancamentos.map((item) => {
        const clone = { ...item }

        // Preserva marcações reais preenchidas:
        // Se o dia estiver em branco e for dia de trabalho, aplica o novo horário padrão
        // Se já tiver horários preenchidos, preserva as batidas reais de entrada e saída
        const temEntrada = Boolean(clone.entrada && clone.entrada.trim() !== '')
        const temSaida = Boolean(clone.saida && clone.saida.trim() !== '')
        const temBatidaReal = temEntrada || temSaida

        if (!temBatidaReal && !clone.eh_folga && clone.tipo_dia === 'trabalho') {
          if (eh6h) {
            clone.entrada = '10:00'
            clone.intervalo1_saida = '13:00'
            clone.intervalo1_retorno = '13:30'
            clone.intervalo2_saida = ''
            clone.intervalo2_retorno = ''
            clone.saida = '16:30'
          } else {
            if (isShopping) {
              clone.entrada = '10:00'
              clone.intervalo1_saida = '14:00'
              clone.intervalo1_retorno = '15:00'
              clone.intervalo2_saida = ''
              clone.intervalo2_retorno = ''
              clone.saida = '18:20'
            } else {
              if (clone.dia_semana === 'SAB') {
                clone.entrada = '09:00'
                clone.intervalo1_saida = ''
                clone.intervalo1_retorno = ''
                clone.intervalo2_saida = ''
                clone.intervalo2_retorno = ''
                clone.saida = '13:00'
              } else {
                clone.entrada = '09:00'
                clone.intervalo1_saida = '13:00'
                clone.intervalo1_retorno = '14:00'
                clone.intervalo2_saida = ''
                clone.intervalo2_retorno = ''
                clone.saida = '18:00'
              }
            }
          }
        } else if (eh6h) {
          // Em jornada 6h, limpa o 2º intervalo (exclusivo de 8h)
          clone.intervalo2_saida = ''
          clone.intervalo2_retorno = ''
        }

        return clone
      })

      // Atualiza primeiro a folha mestre com o novo tipo_jornada
      await pb.collection('ponto_folhas').update(folha.id, {
        tipo_jornada: novaCarga,
      })

      // Salva a grade com recálculo das jornadas previstas e saldos
      const resp = await salvarGradePonto(
        folha.id,
        novosLancamentos,
        // Troca de carga: usa a carga NOVA (é ela que passa a valer para a folha).
        novaCarga,
        folha.expand?.loja_atuante_id || null,
        folha.status,
        user?.id,
        papelFolha,
      )
      if (resp.falhados && resp.falhados.length > 0) {
        const listaFalhados = resp.falhados
          .map((f) => {
            const dia = novosLancamentos.find((l) => l.id === f.id)
            const rotulo = dia ? formatarDataDDMMAA(dia.data) : 'Dia'
            return `${rotulo}: ${f.mensagem}`
          })
          .join(' | ')
        toast.error(`DIA NÃO SALVO: ${listaFalhados}`, { duration: 10000 })
      }

      setFolha(resp.folha)
      setLancamentos(resp.lancamentos)
      ultimaGravacaoConfirmadaRef.current = resp.lancamentos
      setIdsPendentesAutosave(new Set())
      setIdsSalvandoAgora(new Set())
      setModalTrocaCargaAberto(false)
      toast.success(
        `Carga horária alterada para ${novaCarga === '6h' ? '6h (36h sem, 30min lanche)' : '8h (44h sem, 1h almoço)'} com jornadas previstas e saldos recalculados!`,
      )
    } catch (err: any) {
      console.error('Erro ao alterar carga horária:', err)
      toast.error(err.message || 'Erro ao alterar carga horária.')
    } finally {
      setAlterandoCargaHoraria(false)
    }
  }

  // Confirmação do diálogo de Falta Justificada por Horas (Item 2)
  const handleConfirmarAtestado = () => {
    if (indexDiaAtestado === null) return
    if (desabilitarCampoDia(indexDiaAtestado)) {
      toast.error(mensagemBloqueioDia(indexDiaAtestado), { duration: 6000 })
      setModalAtestadoAberto(false)
      setIndexDiaAtestado(null)
      return
    }
    const minutosJustificados = Math.round(Math.max(0, formAtestado.horas_justificadas) * 60)

    setLancamentos((prev) => {
      const clone = [...prev]
      const item = clone[indexDiaAtestado]
      if (!item) return prev

      clone[indexDiaAtestado] = {
        ...item,
        tipo_dia: 'falta_justificada',
        eh_folga: false,
        tipo_atestado: formAtestado.tipo_atestado || 'Médico',
        horas_justificadas_minutos: minutosJustificados,
        atestado_dias: 1,
        atestado_referencia: formAtestado.atestado_referencia || '',
      }
      return clone
    })

    setModalAtestadoAberto(false)
    setIndexDiaAtestado(null)
    toast.success(`Falta justificada registrada com ${formAtestado.horas_justificadas}h abonadas!`)
  }

  // Preencher horário padrão de acordo com a loja e escala
  const handlePreencherPadrao = (index: number) => {
    const item = lancamentos[index]
    if (!item || !folha) return
    if (desabilitarCampoDia(index)) {
      toast.error(mensagemBloqueioDia(index), { duration: 6000 })
      return
    }

    // Padrão do turno: 15min antes da abertura da loja e 15min após o fechamento, ou jornada prevista
    const eh6h = folha.tipo_jornada === '6h'

    setLancamentos((prev) => {
      const clone = [...prev]
      const alvo = clone[index]
      if (!alvo) return prev

      const atualizado = {
        ...alvo,
        tipo_dia: 'trabalho' as const,
        eh_folga: false,
      }

      if (eh6h) {
        atualizado.entrada = '10:00'
        atualizado.intervalo1_saida = '13:00'
        atualizado.intervalo1_retorno = '13:30'
        atualizado.intervalo2_saida = ''
        atualizado.intervalo2_retorno = ''
        atualizado.saida = '16:30'
      } else {
        const isShopping = folha.expand?.loja_atuante_id?.local_tipo === 'Loja de Shopping'
        if (isShopping) {
          atualizado.entrada = '10:00'
          atualizado.intervalo1_saida = '14:00'
          atualizado.intervalo1_retorno = '15:00'
          atualizado.intervalo2_saida = ''
          atualizado.intervalo2_retorno = ''
          atualizado.saida = '18:20'
        } else {
          if (item.dia_semana === 'SAB') {
            atualizado.entrada = '09:00'
            atualizado.intervalo1_saida = ''
            atualizado.intervalo1_retorno = ''
            atualizado.intervalo2_saida = ''
            atualizado.intervalo2_retorno = ''
            atualizado.saida = '13:00'
          } else {
            atualizado.entrada = '09:00'
            atualizado.intervalo1_saida = '13:00'
            atualizado.intervalo1_retorno = '14:00'
            atualizado.intervalo2_saida = ''
            atualizado.intervalo2_retorno = ''
            atualizado.saida = '18:00'
          }
        }
      }

      clone[index] = atualizado
      return clone
    })
  }

  // Ação de Salvar
  const handleSalvar = async (statusFinal?: StatusFolhaPonto) => {
    if (!folha) return

    // BLOQUEIO 7 DIAS (PARCIAL): só impede salvar se o usuário alterou algum dia
    // A PARTIR do 7º consecutivo — dias anteriores ao 7º seguem salvando normalmente.
    if (temBloqueio7Dias && indicesBloqueadosAlterados.length > 0) {
      const listaBloqueio = indicesBloqueadosAlterados
        .map((idx) =>
          lancamentosAtualizados[idx]?.data
            ? formatarDataDDMMAA(lancamentosAtualizados[idx].data)
            : '',
        )
        .filter(Boolean)
        .join(', ')
      toast.error(
        `BLOQUEIO ABSOLUTO: 7º dia consecutivo sem folga (${listaBloqueio}). A CLT proíbe 7 dias seguidos de trabalho — estes dias não podem ser salvos até a folga devida. Os demais dias da folha foram salvos normalmente.`,
        { duration: 10000 },
      )
    }

    // VALIDAÇÃO CLT DE INTERVALO INTRAJORNADA (compartilhada; mensagem exata por dia)
    // Exceção 6h: passa o tipo de jornada do colaborador (dia até 7h aceita 15–30 min).
    const bloqueiosIntervalo = validarIntervalosCLTGrade(
      lancamentosAtualizados,
      tipoJornadaColaborador,
    )
    if (bloqueiosIntervalo.length > 0) {
      toast.error(
        `BLOQUEIO CLT — INTERVALO INTRAJORNADA INSUFICIENTE: ${montarMensagemBloqueioIntervalos(bloqueiosIntervalo)}`,
        { duration: 10000 },
      )
      return
    }

    // BLOQUEIO POR 3 DIAS CORRIDOS PELO PREENCHIMENTO (front, espelhado no backend):
    // funcionário não salva alterações em dia cujo prazo já passou. Para o
    // salvamento passar, todo dia alterado precisa estar dentro do prazo —
    // dias trancados ficam fora do payload no serviço salvarGradePonto.
    if (papelFolha === 'funcionario') {
      const diasTrancadosAlterados = lancamentosAtualizados.filter(
        (l, idx) => diaTrancado(idx) && l.preenchido_em && (l.entrada || l.saida),
      )
      if (diasTrancadosAlterados.length > 0) {
        const lista = diasTrancadosAlterados.map((l) => formatarDataDDMMAA(l.data)).join(', ')
        toast.error(
          `DIA TRANCADO: ${lista} — o prazo de ajuste (até 23:59 do 3º dia corrido após o preenchimento) já passou. Solicite correção ao gerente ou reabertura por RH/Administrador.`,
          { duration: 10000 },
        )
        return
      }
    }

    // BLOQUEIO 7 DIAS (PARCIAL): dias do 7º consecutivo em diante NÃO vão no
    // payload — o restante da folha salva normalmente (regra parcial).
    const lancamentosParaSalvar = indicesBloqueadosAlterados.length
      ? lancamentosAtualizados.filter((_, idx) => !indicesBloqueados7Dias.includes(idx))
      : lancamentosAtualizados

    // JANELA DE CONTRATO: recusa batida em dia fora do contrato ANTES de chamar
    // o servidor (mesma validação do backend / ponto_bloqueio.js).
    if (janelaContrato) {
      try {
        validarGradeDentroDaJanela(lancamentosParaSalvar, janelaContrato)
      } catch (eJanela) {
        toast.error((eJanela as Error).message, { duration: 10000 })
        return
      }
    }

    setSalvando(true)
    try {
      const resp = await salvarGradePonto(
        folha.id,
        lancamentosParaSalvar,
        // Exceção 6h: tipo de jornada do COLABORADOR (fonte de verdade).
        tipoJornadaColaborador,
        folha.expand?.loja_atuante_id || null,
        statusFinal || folha.status,
        user?.id,
        papelFolha,
      )

      // DIAS RECUSADOS PELO SERVIDOR (400 do ponto_bloqueio.js): mostra o motivo
      // de cada dia — nunca falha em silêncio. Os demais dias foram gravados e os
      // saldos da folha já foram regravados pelo serviço.
      if (resp.falhados && resp.falhados.length > 0) {
        const listaFalhados = resp.falhados
          .map((f) => {
            const dia = lancamentosParaSalvar.find((l) => l.id === f.id)
            const rotulo = dia ? formatarDataDDMMAA(dia.data) : 'Dia'
            return `${rotulo}: ${f.mensagem}`
          })
          .join(' | ')
        toast.error(`DIA NÃO SALVO: ${listaFalhados}`, { duration: 10000 })
      }

      // CICLO DE CORREÇÃO: persiste também os dias solicitados (o serviço de
      // salvamento pula dias trancados — estes estão reabertos pela solicitação).
      let lancamentosMesclados = resp.lancamentos
      const extras = await salvarDiasSolicitadosCorrecao()
      if (extras && extras.length > 0) {
        const mapaExtras = new Map(extras.map((e) => [e.id, e]))
        lancamentosMesclados = resp.lancamentos.map((l) => mapaExtras.get(l.id) || l)
      }

      setFolha(resp.folha)
      setLancamentos(lancamentosMesclados)
      ultimaGravacaoConfirmadaRef.current = lancamentosMesclados
      setIdsPendentesAutosave(new Set())
      setIdsSalvandoAgora(new Set())

      // CICLO DE CORREÇÃO: ao salvar a correção solicitada, limpa o motivo na
      // folha — os dias trancam de novo automaticamente (destaque some).
      if (papelFolha === 'funcionario' && janelaCorrecaoAtiva) {
        try {
          await pb.collection('ponto_folhas').update(folha.id, {
            motivo_solicitacao_ajuste: '',
          })
          setFolha((f) => (f ? ({ ...f, motivo_solicitacao_ajuste: '' } as PontoFolha) : f))
        } catch (eCiclo) {
          console.warn('Falha ao concluir o ciclo de correção da folha:', eCiclo)
        }
      }

      const ultimoLanc = resp.lancamentos[resp.lancamentos.length - 1]
      const teveSaidaUltimoDia = Boolean(ultimoLanc?.saida && ultimoLanc.saida.trim() !== '')

      toast.success(
        statusFinal === 'Concluída pelo gerente' || statusFinal === 'Conferida'
          ? 'Folha conferida e marcada como Concluída pelo gerente!'
          : teveSaidaUltimoDia
            ? 'Grade salva! Saída do dia 25 preenchida: a folha do próximo ciclo já está disponível para preenchimento.'
            : 'Grade de ponto salva com sucesso!',
      )
    } catch (err: any) {
      console.error('Erro ao salvar grade:', err)
      toast.error(err.message || 'Falha ao salvar grade de ponto.')
    } finally {
      setSalvando(false)
    }
  }

  if (carregando) {
    return (
      <div className="p-12 text-center text-xs text-slate-500">
        <Clock className="w-6 h-6 text-amber-500 animate-spin mx-auto mb-2" />
        Carregando grade diária da folha de ponto...
      </div>
    )
  }

  if (!folha) {
    return (
      <div className="p-8 text-center">
        <p className="text-sm font-semibold text-slate-800">Folha de ponto não encontrada</p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => navigate('/rh/folhas-ponto')}
          className="mt-4 text-xs"
        >
          <ArrowLeft className="w-3.5 h-3.5 mr-1" />
          Voltar para listagem
        </Button>
      </div>
    )
  }

  const colab = folha.expand?.colaborador_id
  const loja = folha.expand?.loja_atuante_id
  const isLojaShopping = loja?.local_tipo === 'Loja de Shopping'

  const tituloPeriodo = formatarTituloFolha(folha.competencia_ano, folha.competencia_mes)

  return (
    <div className="space-y-3 max-w-[1400px] mx-auto p-2 md:p-4 print:p-0 print:space-y-2 folha-ponto-container">
      {/* Título Principal CENTRALIZADO no TOPO da Folha (Item 3) */}
      <div className="text-center border-b border-slate-200 pb-1.5 pt-0.5 print:pb-1">
        <h1 className="text-xl md:text-2xl print:text-lg font-black text-slate-900 tracking-tight">
          {tituloPeriodo}
        </h1>
        <p className="text-xs print:text-[10px] text-slate-500 mt-0.5">
          Controle Individual de Ponto e Banco de Horas
        </p>
      </div>

      {/* Cabeçalho de Ações em DUAS LINHAS (Exigência C e 0.0.312) */}
      <div className="space-y-2 border-b border-slate-200 pb-3 print:hidden">
        {/* LINHA 1: Ícones com cor na ordem: Verde (Salvar folha) → Azul (Conferir e Concluir) → Amarelo (Fechamento mensal) */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/rh/folhas-ponto')}
            className="h-8 text-xs text-slate-700 hover:bg-slate-100 flex items-center gap-1.5"
            title="Voltar para a listagem geral de folhas de ponto"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Voltar</span>
          </Button>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Indicador textual linear discreto de salvamento automático */}
            {folha.status === 'Em preenchimento' && (
              <span className="text-[11px] text-slate-500 font-normal mr-1 flex items-center gap-2">
                {statusAutosave === 'salvando'
                  ? 'Salvando alterações...'
                  : statusAutosave === 'tentando_novamente'
                    ? 'Não salvou — tentando de novo…'
                    : statusAutosave === 'erro'
                      ? 'Não salvou — verifique sua conexão'
                      : ultimoAutosaveEm
                        ? `Salvo automaticamente às ${ultimoAutosaveEm}`
                        : 'Alterações salvas automaticamente'}
                {idsPendentesAutosave.size > 0 && (
                  <button
                    type="button"
                    onClick={handleRetryAutosavePendentes}
                    disabled={idRetryManual !== null}
                    className="underline hover:text-slate-800 disabled:opacity-50"
                    title="Tentar salvar novamente os registros que não foram gravados"
                  >
                    {idRetryManual !== null
                      ? 'Tentando de novo…'
                      : `Tentar de novo (${idsPendentesAutosave.size})`}
                  </button>
                )}
                {avisoAutosaveAtivo && (
                  <span className="text-[11px] text-amber-800 font-medium">
                    Alterações não salvas automaticamente — salve manualmente
                  </span>
                )}
              </span>
            )}

            {/* 1. Ícone VERDE "Salvar folha" (Item 10: Admin vê e pode em qualquer fase; outros: podeEditar e Em preenchimento) */}
            {(isAdmin || (podeEditar && folha.status === 'Em preenchimento')) && (
              <Button
                variant="outline"
                size="sm"
                disabled={salvando}
                onClick={() => handleSalvar()}
                className="h-8 text-xs border-emerald-500 text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800 flex items-center gap-1.5 shadow-sm font-medium"
                title="Salvar alterações preenchidas na grade de ponto"
              >
                <Save className="w-4 h-4 text-emerald-600" />
                <span>Salvar folha</span>
              </Button>
            )}

            {/* 2. Ícone AZUL "Conferir e Concluir" (Item 10: Admin vê em qualquer fase; RH tem igual ao Admin; gerente NÃO edita folha de funcionário) */}
            {(isAdmin || isRHDedicado) && (
              <Button
                size="sm"
                disabled={salvando}
                onClick={() => handleSalvar('Concluída pelo gerente')}
                className="h-8 text-xs bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1.5 shadow-sm font-medium"
                title="Conferir as batidas e marcar a folha como concluída para o RH"
              >
                <CheckCircle className="w-4 h-4 text-white" />
                <span>Conferir e Concluir</span>
              </Button>
            )}

            {/* ITEM (5) REABRIR PARA CONFERÊNCIA:
                "após conferido gerente não pode ter na sua tela reabrir para conferência, após conferida e concluída somente o RH e o admin têm esta competência." */}
            {(isAdmin || isRH) &&
              (folha.status === 'Concluída pelo gerente' || folha.status === 'Conferida') && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={salvando}
                  onClick={() => handleSalvar('Em preenchimento')}
                  className="h-8 text-xs text-slate-600 hover:text-slate-900 flex items-center gap-1"
                  title="Reabrir a folha para ajustes no preenchimento (exclusivo RH e Admin)"
                >
                  <Unlock className="w-3.5 h-3.5 mr-0.5 text-slate-500" />
                  <span>Reabrir Conferência</span>
                </Button>
              )}

            {/* 3. Botão "Solicitar correção" — gerente pede ajuste na folha do colaborador (modal de observação obrigatória).
                RH também tem, igual ao Administrador (decisão do usuário). */}
            {(isGerente || isAdmin || isRHDedicado) && !isFuncionario && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setModalSolicitarAjusteAberto(true)}
                className="h-8 text-xs border-amber-500 text-amber-700 hover:bg-amber-50 hover:text-amber-800 flex items-center gap-1.5 shadow-sm font-medium"
                title="Solicitar que o colaborador corrija a folha de ponto (observação obrigatória)"
              >
                <Undo2 className="w-3.5 h-3.5 text-amber-600" />
                <span>Solicitar correção</span>
              </Button>
            )}

            {/* 4. Ícone AMARELO "Fechamento mensal" (Item 10: Admin tem em qualquer fase; RH vê após conferência do gerente) */}
            {(isAdmin ||
              (podeFechar &&
                (folha.status === 'Concluída pelo gerente' || folha.status === 'Conferida'))) && (
              <Button
                size="sm"
                onClick={() => setModalFechamentoAberto(true)}
                className="h-8 text-xs bg-amber-500 hover:bg-amber-600 text-white flex items-center gap-1.5 shadow-sm font-medium"
                title="Fechamento mensal e distribuição de horas no banco/pagamento"
              >
                <FileCheck2 className="w-4 h-4 text-white" />
                <span>Fechamento mensal</span>
              </Button>
            )}

            {/* Revisar Fechamento (quando já foi fechado pelo RH ou em fases posteriores) */}
            {(isAdmin || podeFechar) &&
              (folha.status === 'Aguardando assinaturas' ||
                folha.status === 'Fechada' ||
                folha.status === 'Fechada/Arquivada') && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setModalFechamentoAberto(true)}
                  className="h-8 text-xs border-slate-300 text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
                  title="Consultar resumo e distribuição do fechamento do RH"
                >
                  <FileCheck2 className="w-3.5 h-3.5 text-slate-600" />
                  <span>Revisar Fechamento</span>
                </Button>
              )}

            {/* 4. BOTÃO "Arquivar folha" (Item 7: RH e Admin conferem com as 2 assinaturas concluídas ou fechada) */}
            {folha.status !== 'Fechada/Arquivada' &&
              folha.status !== 'Arquivada' &&
              (isAdmin || (isRH && (duasAssinaturasConcluidas || folha.status === 'Fechada'))) && (
                <Button
                  size="sm"
                  disabled={arquivando}
                  onClick={handleArquivarFolha}
                  className="h-8 text-xs bg-emerald-700 hover:bg-emerald-800 text-white flex items-center gap-1.5 shadow-sm font-medium"
                  title="Arquivar folha de ponto com assinaturas concluídas"
                >
                  <Archive className="w-4 h-4 text-white" />
                  <span>{arquivando ? 'Arquivando...' : 'Arquivar folha'}</span>
                </Button>
              )}

            {/* Ícone de Imprimir Folha em destaque no cabeçalho quando assinaturas concluídas (Item 7) */}
            {duasAssinaturasConcluidas && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => imprimirSemTituloArquivo()}
                className="h-8 text-xs border-indigo-400 text-indigo-700 hover:bg-indigo-50 flex items-center gap-1.5 shadow-sm font-medium"
                title="Imprimir folha assinada"
              >
                <Printer className="w-4 h-4 text-indigo-600" />
                <span>Imprimir</span>
              </Button>
            )}
          </div>
        </div>

        {/* LINHA 2 (abaixo): Imprimir folha, Resetar PIN, Admin editar, Admin excluir, Reabrir folha */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-1 border-t border-slate-100">
          <Button
            variant="outline"
            size="sm"
            onClick={() => imprimirSemTituloArquivo()}
            className="h-7 text-xs text-slate-700 hover:bg-slate-100 border-slate-300 flex items-center gap-1"
            title="Imprimir espelho de ponto em formato A4"
          >
            <Printer className="w-3.5 h-3.5 text-slate-600" />
            <span>Imprimir folha</span>
          </Button>

          {/* Botão de Reset de PIN: Exclusivo RH / Gerente / Admin (com auditoria) */}
          {podeResetarPin && colab && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalResetPinAberto(true)}
              className="h-7 text-xs border-slate-300 text-slate-700 hover:bg-slate-100 flex items-center gap-1"
              title="Redefinir PIN de acesso do colaborador no ponto da Loja (requer justificativa de auditoria)"
            >
              <KeyRound className="w-3.5 h-3.5 text-amber-600" />
              <span>Resetar PIN</span>
            </Button>
          )}

          {/* ITEM 2: PODERES DO ADMINISTRADOR (Editar ou Excluir mesmo fechada/assinada) — também RH dedicado */}
          {(isAdmin || isRHDedicado) && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setAdminNovoStatus(folha.status)
                  setAdminNovasObs(folha.observacoes || '')
                  setJustificativaEdicao('')
                  setModalEditarAdminAberto(true)
                }}
                className="h-7 text-xs border-purple-300 text-purple-800 hover:bg-purple-50 flex items-center gap-1"
                title="Administrador: Editar status ou parâmetros da folha mesmo fechada/assinada"
              >
                <Edit className="w-3.5 h-3.5 text-purple-600" />
                <span>Admin editar</span>
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setJustificativaExclusao('')
                  setModalExcluirAdminAberto(true)
                }}
                className="h-7 text-xs border-red-300 text-red-700 hover:bg-red-50 flex items-center gap-1"
                title="Administrador: Excluir folha de ponto com registro de auditoria"
              >
                <Trash2 className="w-3.5 h-3.5 text-red-600" />
                <span>Admin excluir</span>
              </Button>
            </>
          )}

          {/* Se a folha estiver Arquivada: SOMENTE Administrador pode desarquivar/reabrir (RH NÃO pode desarquivar) */}
          {(folha.status === 'Fechada/Arquivada' || folha.status === 'Arquivada') && isAdmin && (
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                if (
                  !window.confirm(
                    'Deseja desarquivar esta folha de ponto? Ela voltará para Fechada/Assinada para correções.',
                  )
                )
                  return
                try {
                  const reaberta = await reabrirFolhaPonto(
                    folha.id,
                    user?.id || '',
                    user?.name || 'Administrador',
                    'Desarquivamento manual efetuado pelo Administrador',
                  )
                  setFolha(reaberta)
                  toast.success('Folha desarquivada com sucesso pelo Administrador!')
                } catch (e: any) {
                  toast.error(e.message || 'Erro ao desarquivar folha.')
                }
              }}
              className="h-7 text-xs border-purple-300 text-purple-700 hover:bg-purple-50 flex items-center gap-1"
              title="Desarquivar folha (Exclusivo Administrador)"
            >
              <Unlock className="w-3 h-3 mr-0.5 text-purple-600" />
              <span>Desarquivar folha</span>
            </Button>
          )}

          {/* Se a folha estiver Fechada (mas NÃO arquivada), RH e Admin podem reabrir */}
          {folha.status === 'Fechada' && podeFechar && (
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                if (!window.confirm('Deseja reabrir esta folha fechada para correções?')) return
                try {
                  const reaberta = await reabrirFolhaPonto(
                    folha.id,
                    user?.id || '',
                    user?.name || 'RH',
                    'Reabertura manual solicitada na grade',
                  )
                  setFolha(reaberta)
                  toast.success('Folha reaberta para edições.')
                } catch (e: any) {
                  toast.error(e.message || 'Erro ao reabrir folha.')
                }
              }}
              className="h-7 text-xs text-slate-600 hover:text-slate-900 flex items-center gap-1"
              title="Reabrir a folha para edições"
            >
              <Unlock className="w-3 h-3 mr-0.5" />
              <span>Reabrir folha</span>
            </Button>
          )}
        </div>
      </div>

      {/* Cabeçalho do Funcionário: TEXTO LINEAR, SEM BALÕES/BADGES COLORIDOS (Exigência C) */}
      <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-0.5 folha-ponto-cabecalho">
        <div className="text-xs md:text-sm print:text-xs font-bold text-slate-900 flex items-center gap-2 flex-wrap">
          <span>{colab?.nome_completo || 'Colaborador não identificado'}</span>
          <span className="text-xs text-slate-400 font-normal">|</span>
          {ehFolhaL01 ? (
            <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5 print:hidden">
              <span className="text-slate-600 font-medium">Carga Horária:</span>
              <select
                value={folha.tipo_jornada}
                disabled={bloqueiaTrocaCarga || !podeEditar || alterandoCargaHoraria}
                onChange={(e) => handleSolicitarTrocaCarga(e.target.value as '6h' | '8h')}
                className="h-6 text-xs font-semibold bg-white border border-slate-300 rounded px-1.5 text-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-400 cursor-pointer disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
                title={
                  bloqueiaTrocaCarga
                    ? 'Bloqueado: folha já possui assinaturas ou status Fechada/Arquivada'
                    : 'Alterar carga horária da folha (Exclusivo L01)'
                }
              >
                <option value="6h">6h / 36h sem (30min lanche)</option>
                <option value="8h">8h / 44h sem (1h almoço)</option>
              </select>
            </span>
          ) : (
            <span className="text-xs font-semibold text-slate-700">
              {folha.tipo_jornada === '8h' ? '8h / 44h semanais' : '6h / 36h semanais'}
            </span>
          )}
          {ehFolhaL01 && (
            <span className="text-xs font-semibold text-slate-700 hidden print:inline">
              {folha.tipo_jornada === '8h' ? '8h / 44h semanais' : '6h / 36h semanais'}
            </span>
          )}
          <span className="text-xs text-slate-400 font-normal">|</span>
          <span className="text-xs font-medium text-slate-600">
            Status:{' '}
            {folha.status === 'Fechada/Arquivada' || folha.status === 'Arquivada'
              ? 'Fechada/Arquivada'
              : folha.status === 'Fechada'
                ? 'Encerrada (Assinada)'
                : folha.status === 'Aguardando assinaturas'
                  ? 'Aguardando assinaturas (Funcionário e Gerente)'
                  : folha.status === 'Concluída pelo gerente'
                    ? 'Concluída pelo gerente'
                    : folha.status === 'Conferida'
                      ? 'Conferida'
                      : folha.status === 'Em fechamento RH'
                        ? 'Em fechamento RH'
                        : 'Em preenchimento'}
          </span>
          {folha.saldo_inicial_normal_minutos !== undefined &&
            folha.saldo_inicial_normal_minutos !== 0 && (
              <>
                <span className="text-xs text-slate-400 font-normal">|</span>
                <span className="text-xs font-medium text-slate-600">
                  Saldo Inicial Normal:{' '}
                  <strong className="font-mono">
                    {minutosParaHora(folha.saldo_inicial_normal_minutos, true)}
                  </strong>
                </span>
              </>
            )}
          {folha.saldo_inicial_feriado_minutos !== undefined &&
            folha.saldo_inicial_feriado_minutos !== 0 && (
              <>
                <span className="text-xs text-slate-400 font-normal">|</span>
                <span className="text-xs font-medium text-indigo-700">
                  {isLojaShopping ? 'Saldo Inicial Feriado: ' : 'Saldo Inicial Dom/Fer: '}
                  <strong className="font-mono">
                    {minutosParaHora(folha.saldo_inicial_feriado_minutos, true)}
                  </strong>
                </span>
              </>
            )}
          {/* HORAS ACUMULADAS ANTERIORES — campo editável (aparece mesmo com saldo zero/ausente) */}
          {podeEditarSaldoInicial && (
            <>
              <span className="text-xs text-slate-400 font-normal print:hidden">|</span>
              <span className="text-xs font-medium text-slate-600 flex items-center gap-1.5 print:hidden">
                Horas acumuladas anteriores (normal):
                <Input
                  value={saldoInicialNormalInput}
                  onChange={(e) => setSaldoInicialNormalInput(e.target.value)}
                  onBlur={() => salvarSaldoInicial('normal')}
                  disabled={salvandoSaldoInicial}
                  placeholder="HH:MM"
                  className="h-6 w-20 text-xs font-mono px-1.5 text-center"
                  title="Saldo acumulado antes do sistema (soma no saldo do ciclo). Formato HH:MM, com - para negativo. Ex.: 10:00 ou -05:30"
                />
              </span>
              <span className="text-xs font-medium text-indigo-700 flex items-center gap-1.5 print:hidden">
                {isLojaShopping ? 'Acum. feriado (100%):' : 'Acum. dom/feriado:'}
                <Input
                  value={saldoInicialFeriadoInput}
                  onChange={(e) => setSaldoInicialFeriadoInput(e.target.value)}
                  onBlur={() => salvarSaldoInicial('feriado')}
                  disabled={salvandoSaldoInicial}
                  placeholder="HH:MM"
                  className="h-6 w-20 text-xs font-mono px-1.5 text-center"
                  title="Saldo acumulado de domingos/feriados antes do sistema. Formato HH:MM, com - para negativo"
                />
              </span>
            </>
          )}
        </div>

        <div className="text-xs text-slate-600 flex items-center gap-2 flex-wrap">
          <span>
            Cargo:{' '}
            <strong className="text-slate-700">
              {colab?.expand?.cargo_id?.nome || 'Não informado'}
            </strong>
          </span>
          <span>•</span>
          <span>
            CPF: <strong className="text-slate-700">{colab?.cpf || 'Não informado'}</strong>
          </span>
          <span>•</span>
          <span className="break-words">
            Loja Atuante:{' '}
            <strong className="text-slate-700">
              {loja?.codigo} - {loja?.nome}
            </strong>{' '}
            ({loja?.local_tipo || 'Loja de Rua'})
          </span>
          {horarioLoja && (
            <>
              <span>•</span>
              <span className="break-words">
                Escala Loja:{' '}
                <strong className="text-slate-700">{horarioLoja.escala_tipo || 'Padrão'}</strong>
                {horarioLoja.descricao_jornada && (
                  <span className="text-slate-500 ml-1">({horarioLoja.descricao_jornada})</span>
                )}
              </span>
            </>
          )}
        </div>
      </div>

      {/* ALERTAS DE ESCALA (Fase 2): regras semanais da 5x2 (2 folgas seg–dom,
          'domingo sim, domingo não' para mulheres) e janelas de 14 dias da 12/36 —
          AVISOS amarelos, sem bloquear o salvamento. */}
      {(alertaFolgas5x2.length > 0 || alertasEscala.length > 0) && (
        <div className="bg-amber-50 border border-amber-300 rounded-lg p-3 text-amber-900 flex items-start gap-3 text-xs">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <ul className="list-disc list-inside space-y-1 font-semibold text-amber-800">
            {alertaFolgas5x2.map((msg, i) => (
              <li key={`fx2-${i}`}>{msg}</li>
            ))}
            {alertasEscala.map((msg, i) => (
              <li key={`esc-${i}`}>{msg}</li>
            ))}
          </ul>
        </div>
      )}

      {/* BLOQUEIO 7 DIAS (PARCIAL): dias do 7º consecutivo em diante ficam trancados,
          mas a folha continua salvando os dias anteriores normalmente */}
      <div className="folha-ponto-alertas-topo">
        {temBloqueio7Dias && (
          <div className="bg-red-50 border-2 border-red-500 rounded-lg p-3 text-red-900 flex items-start gap-3 shadow-md">
            <Ban className="w-6 h-6 text-red-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h4 className="font-bold text-sm text-red-800 uppercase tracking-wide">
                Bloqueio Absoluto: 7º Dia Consecutivo Sem Folga Detectado
              </h4>
              <p className="text-xs text-red-700">
                A Consolidação das Leis do Trabalho (CLT) proíbe o trabalho por 7 dias seguidos sem
                descanso semanal remunerado (DSR). Os dias a partir do 7º consecutivo estão
                TRANCADOS (não salvam — ao tentar salvar, o sistema avisa) até que seja inserida a
                folga devida; os dias anteriores seguem salvando normalmente.
              </p>
              <ul className="list-disc list-inside text-[11px] font-semibold text-red-800 pt-1">
                {errosBloqueio.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {/* Alerta de Advertências em Vermelho (permitindo salvar) */}
        {totalAlertasVermelhos > 0 && !temBloqueio7Dias && (
          <div className="bg-rose-50 border border-rose-200 rounded-lg p-3 text-rose-900 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>
                Existem <strong>{totalAlertasVermelhos} inconsistência(s)</strong> em vermelho na
                grade (extras excessivas, intervalos reduzidos ou descanso &lt;11h). O salvamento é
                permitido para justificativa, mas confira as anotações.
              </span>
            </div>
          </div>
        )}

        {/* SALDO DE FERIADOS NEGATIVO: compensações de feriado (folga_feriado) debitaram
            mais do que o gerado/acumulado — alerta visual, sem bloquear o salvamento. */}
        {(() => {
          let feriadoMesAviso = 0
          for (const itemAv of lancamentosAtualizados) {
            if ((itemAv.banco_tipo || 'normal') === 'feriado') {
              feriadoMesAviso += itemAv.saldo_dia_minutos || 0
            }
          }
          const feriadoTotalAviso = feriadoMesAviso + (folha.saldo_inicial_feriado_minutos || 0)
          if (feriadoTotalAviso >= 0) return null
          return (
            <div className="bg-amber-50 border border-amber-300 rounded-lg p-3 text-amber-900 flex items-start gap-3 text-xs">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                O saldo de Domingo/Feriado ficou{' '}
                <strong className="font-mono">{minutosParaHora(feriadoTotalAviso, true)}</strong>{' '}
                (negativo): as folgas de Compensação de Feriado debitaram mais do que as horas de
                dom/feriado geradas e acumuladas. O salvamento continua permitido — confira antes de
                fechar a folha.
              </span>
            </div>
          )
        })()}
      </div>

      {/* Cards de Resumo — Banco de Horas (assinado) e Horas a Descontar */}
      {(() => {
        // BANCO DE HORAS ASSINADO (regra definitiva do usuário): soma POSITIVOS e
        // NEGATIVOS de saldo_dia dos dias TRABALHADOS E PREENCHidos (inclui faltas
        // JUSTIFICADAS e saídas antecipadas) + acumulado anterior (saldo_inicial).
        // FALTA INJUSTIFICADA NUNCA entra (saldo_dia = 0 para ela — ver pontoCalculos).
        let bancoNormalMinutos = 0
        let bancoFeriadoMinutos = 0
        const acumNormalMinutos = folha.saldo_inicial_normal_minutos || 0
        const acumFeriadoMinutos = folha.saldo_inicial_feriado_minutos || 0
        const temAcumNormal = acumNormalMinutos !== 0
        const temAcumFeriado = acumFeriadoMinutos !== 0
        for (const item of lancamentosAtualizados) {
          const saldoDia = item.saldo_dia_minutos || 0
          if (saldoDia === 0) continue
          if (item.banco_tipo === 'feriado') {
            bancoFeriadoMinutos += saldoDia
          } else {
            bancoNormalMinutos += saldoDia
          }
        }
        // REGRA DEFINITIVA DO USUÁRIO: o card Banco de Horas do cabeçalho mostra
        // SOMENTE o saldo de dias normais (normal do mês + acumulado normal
        // repassado). As horas de dom/feriado NUNCA entram nessa soma — aparecem
        // em card separado "Horas Dom/Feriado (a compensar com folga)".
        const bancoTotalMinutos = bancoNormalMinutos + acumNormalMinutos
        const feriadoTotalMinutos = bancoFeriadoMinutos + acumFeriadoMinutos

        return (
          <div className="grid grid-cols-2 md:grid-cols-8 gap-3 folha-ponto-cards-resumo print:hidden">
            <Card className="border-slate-200 bg-white">
              <CardContent className="p-3">
                <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wider">
                  Total Trabalhado
                </div>
                <div className="text-lg font-bold text-slate-900 font-mono mt-0.5">
                  {minutosParaHora(totalTrabalhadoMinutos)}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">Soma de todas as batidas</div>
              </CardContent>
            </Card>

            <Card className="border-slate-200 bg-white">
              <CardContent className="p-3">
                <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wider">
                  Saldo Normal (Créd/Déb)
                </div>
                <div
                  className={`text-lg font-bold font-mono mt-0.5 ${
                    saldoNormalMinutos > 0
                      ? 'text-emerald-600'
                      : saldoNormalMinutos < 0
                        ? 'text-red-600'
                        : 'text-slate-700'
                  }`}
                >
                  {minutosParaHora(saldoNormalMinutos, true)}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">Banco de horas regular</div>
              </CardContent>
            </Card>

            <Card className="border-slate-200 bg-white">
              <CardContent className="p-3">
                <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wider">
                  {isLojaShopping ? 'Saldo Feriados (100%)' : 'Saldo Domingo / Feriado'}
                </div>
                <div
                  className={`text-lg font-bold font-mono mt-0.5 ${
                    saldoFeriadoMinutos > 0
                      ? 'text-indigo-600'
                      : saldoFeriadoMinutos < 0
                        ? 'text-red-600'
                        : 'text-slate-700'
                  }`}
                >
                  {minutosParaHora(saldoFeriadoMinutos, true)}
                </div>
                <div className="text-[10px] text-indigo-500 font-medium mt-0.5">
                  {isLojaShopping ? 'Feriados (100%)' : 'Banco diferenciado 100%'}
                </div>
              </CardContent>
            </Card>

            {/* Card: BANCO DE HORAS (saldo assinado — positivos e negativos dos dias
                preenchidos + acumulado anterior; falta injustificada NUNCA entra) */}
            <Card className="border-slate-200 bg-white">
              <CardContent className="p-3">
                <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wider">
                  Banco de Horas
                </div>
                <div
                  className={`text-lg font-bold font-mono mt-0.5 ${
                    bancoTotalMinutos > 0
                      ? 'text-emerald-600'
                      : bancoTotalMinutos < 0
                        ? 'text-red-600'
                        : 'text-slate-700'
                  }`}
                >
                  {minutosParaHora(bancoTotalMinutos, true)}
                </div>
                <div className="mt-1 space-y-0.5 text-xs font-mono text-slate-800">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-normal text-slate-600">Dias normais:</span>
                    <span className="font-bold text-slate-800">
                      {minutosParaHora(bancoNormalMinutos, true)}
                    </span>
                  </div>
                  {temAcumNormal && (
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-normal text-slate-600">
                        Acum. anterior (normal):
                      </span>
                      <span className="font-bold text-slate-700">
                        {minutosParaHora(acumNormalMinutos, true)}
                      </span>
                    </div>
                  )}
                </div>
                <div className="text-[10px] text-slate-400 mt-1">
                  Saldo assinado — carrega p/ próxima folha
                </div>
              </CardContent>
            </Card>

            {/* Card: HORAS DOM/FERIADO (a compensar com folga) — NUNCA entra na
                soma do Banco de Horas do cabeçalho (regra definitiva do usuário) */}
            <Card className="border-slate-200 bg-white">
              <CardContent className="p-3">
                <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wider">
                  Horas Dom/Feriado (a compensar com folga)
                </div>
                <div
                  className={`text-lg font-bold font-mono mt-0.5 ${
                    feriadoTotalMinutos > 0
                      ? 'text-indigo-600'
                      : feriadoTotalMinutos < 0
                        ? 'text-red-600'
                        : 'text-slate-700'
                  }`}
                >
                  {minutosParaHora(feriadoTotalMinutos, true)}
                </div>
                <div className="mt-1 space-y-0.5 text-xs font-mono text-slate-800">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-normal text-slate-600">Gerado no mês:</span>
                    <span className="font-bold text-indigo-700">
                      {minutosParaHora(bancoFeriadoMinutos, true)}
                    </span>
                  </div>
                  {temAcumFeriado && (
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-normal text-slate-600">
                        Acum. anterior (dom/fer.):
                      </span>
                      <span className="font-bold text-slate-700">
                        {minutosParaHora(acumFeriadoMinutos, true)}
                      </span>
                    </div>
                  )}
                </div>
                <div className="text-[10px] text-indigo-500 font-medium mt-1">
                  Aguardando folga — nunca soma no Banco de Horas
                </div>
              </CardContent>
            </Card>

            {/* Card: HORAS A DESCONTAR (faltas injustificadas e dias vencidos sem
                preenchimento — repassadas à contabilidade p/ desconto em salário) */}
            <Card className="border-slate-200 bg-white">
              <CardContent className="p-3">
                <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wider">
                  Horas a Descontar
                </div>
                <div className="text-lg font-bold font-mono mt-0.5 text-amber-700">
                  {minutosParaHora(saldoHorasCompensarMinutos)}
                </div>
                <div className="text-[10px] text-amber-600 mt-0.5">
                  Faltas injustificadas — desconto em salário
                </div>
              </CardContent>
            </Card>

            <Card className="border-slate-200 bg-white">
              <CardContent className="p-3">
                <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wider">
                  Regime & Intervalo
                </div>
                <div className="text-xs font-semibold text-slate-800 mt-1">
                  {folha.tipo_jornada === '8h' ? '1h almoço (até 2x30m)' : '30min lanche'}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  {loja?.local_tipo === 'Loja de Shopping'
                    ? 'Shopping (7h20/dia na prática)'
                    : 'Rua (sábado reduzido)'}
                </div>
              </CardContent>
            </Card>

            <Card className="border-slate-200 bg-white col-span-2 md:col-span-1">
              <CardContent className="p-3">
                <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wider">
                  Escala da Loja
                </div>
                <div className="text-xs font-semibold text-slate-800 mt-1 break-words">
                  {horarioLoja?.escala_tipo || 'Padrão'} ({loja?.codigo})
                </div>
                <div
                  className="text-[10px] text-slate-500 mt-0.5 break-words whitespace-normal leading-normal"
                  title={horarioLoja?.descricao_jornada}
                >
                  {horarioLoja?.descricao_jornada || 'Horário padrão'}
                </div>
              </CardContent>
            </Card>
          </div>
        )
      })()}

      {/* Grade Diária de Lançamentos */}
      <Card className="border-slate-200 bg-white shadow-sm overflow-hidden">
        <CardHeader className="p-3 md:p-4 border-b border-slate-100 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <span>Grade Mensal de Lançamentos (26 a 25)</span>
              <span className="text-xs font-normal text-slate-400">
                • {lancamentosAtualizados.length} dias
              </span>
            </CardTitle>
            <CardDescription className="text-xs text-slate-500 mt-0.5">
              Lançamento de horários (HH:mm), saídas/retornos de intervalo e justificativas
            </CardDescription>
          </div>
          <div className="text-xs text-slate-400 hidden sm:block">
            Validações em tempo real conforme CLT
          </div>
        </CardHeader>

        {/* Legenda simples da grade em texto linear, sem badges */}
        <div className="px-3 md:px-4 py-2 bg-slate-50/70 border-b border-slate-200 text-[11px] text-slate-600 flex flex-wrap items-center gap-x-4 gap-y-1 folha-ponto-legendas print:hidden">
          <span className="font-semibold text-slate-800">Legenda dos Tipos de Dia:</span>
          <span>
            <strong>Trabalho:</strong> expediente comum conforme turno
          </span>
          <span>
            <strong>Folga semanal:</strong> descanso previsto, não abate nada
          </span>
          <span>
            <strong>Folga banco horas:</strong> folga concedida que abate do saldo normal
          </span>
          <span>
            <strong>Compensação de Feriado:</strong> folga que abate do saldo de feriados
          </span>
          <span>
            <strong>Férias:</strong> dia de férias (saldo zero, sem débito)
          </span>
          <span>
            <strong>Falta Injust.:</strong> desconto do dia e saldo negativo
          </span>
          <span>
            <strong>Falta Just.:</strong> atestado médico (dia abonado)
          </span>
          <span>
            <strong>Afastado:</strong> licença / afastamento INSS (saldo zero)
          </span>
          <span className="text-orange-800">
            <strong>Fora do contrato:</strong> dias antes da admissão ou após a rescisão ficam
            zerados e bloqueados para preenchimento
          </span>
          {janelaCorrecaoAtiva && (
            <span className="text-amber-800">
              <strong>Correção solicitada pelo gerente:</strong> os dias destacados estão editáveis
              pelo colaborador até o fim do mês em conferência ou até salvar a correção — depois
              trancam de novo automaticamente.
            </span>
          )}
        </div>

        <CardContent className="p-0">
          <div className="w-full overflow-x-auto">
            <table className="w-full table-fixed text-[11px] print:text-[9px] text-left border-collapse folha-ponto-table">
              <thead>
                <tr className="bg-slate-100/90 text-slate-700 border-b border-slate-200 font-semibold text-[11px] print:text-[8.5px]">
                  <th className="py-1 px-1 w-[80px] print:w-[65px]">Data/Sem</th>
                  <th className="py-1 px-0.5 text-center w-[105px] print:w-[85px]">Tipo do Dia</th>
                  <th className="py-1 px-0.5 text-center w-[64px] print:w-[50px]">Entrada</th>
                  <th className="py-1 px-0.5 text-center w-[64px] print:w-[50px]">1º Int. S</th>
                  <th className="py-1 px-0.5 text-center w-[64px] print:w-[50px]">1º Int. R</th>
                  {folha.tipo_jornada === '8h' && (
                    <>
                      <th className="py-1 px-0.5 text-center w-[64px] print:w-[50px]">2º Int. S</th>
                      <th className="py-1 px-0.5 text-center w-[64px] print:w-[50px]">2º Int. R</th>
                    </>
                  )}
                  <th className="py-1 px-0.5 text-center w-[64px] print:w-[50px]">Saída</th>
                  <th className="py-1 px-0.5 text-right w-[50px] print:w-[40px] text-[11px] print:text-[8.5px]">
                    Trab.
                  </th>
                  <th className="py-1 px-0.5 text-right w-[48px] print:w-[38px] text-[11px] print:text-[8.5px]">
                    Prev.
                  </th>
                  <th className="py-1 px-0.5 text-right w-[54px] print:w-[44px] text-[11px] print:text-[8.5px]">
                    Saldo
                  </th>
                  <th className="py-1 px-0.5 text-center w-[52px] print:w-[42px] text-[11px] print:text-[8.5px]">
                    Banco
                  </th>
                  <th className="py-1 px-0 w-[40px] print:w-[30px] text-center text-[11px] print:text-[8.5px]">
                    <span className="sr-only">Alertas e Ocorrências</span>
                    <AlertTriangle
                      className="w-3.5 h-3.5 mx-auto text-slate-500"
                      aria-hidden="true"
                    />
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {lancamentosAtualizados.map((item, index) => {
                  const dataFormatadaDDMMAA = formatarDataDDMMAA(item.data)
                  const ehDomingoOuFeriado = item.dia_semana === 'DOM' || item.eh_feriado

                  // Alertas
                  const alertas = item.inconsistencias || []
                  const temBloqueio = alertas.some((a) => a.severidade === 'bloqueio')
                  const temVermelho = alertas.some((a) => a.severidade === 'vermelho')

                  const saldoDia = item.saldo_dia_minutos || 0

                  // Há alguma ocorrência neste dia? (define a cor do ícone da coluna compacta)
                  const temOcorrencia =
                    alertas.length > 0 ||
                    diaSolicitado(index) ||
                    diaForaJanela(index) ||
                    diaFuturoOuFerias(index) ||
                    diaReabertoPorRHAdmin(item, agoraRef.current) ||
                    (desabilitarCampoDia(index) && item.tipo_dia !== 'ferias') ||
                    diasTrabalhadosFerias.includes(String(item.data || '').split(/[T\s]/)[0]) ||
                    [
                      'folga_banco_horas',
                      'folga_compensatoria',
                      'folga_feriado',
                      'falta_injustificada',
                      'falta_justificada',
                      'afastado',
                    ].includes(String(item.tipo_dia || ''))

                  return (
                    <tr
                      key={item.id || index}
                      className={`transition-colors ${
                        statusLancamento(item.id) === 'pendentes'
                          ? 'bg-red-100 hover:bg-red-200/70 border-l-4 border-l-red-600 ring-1 ring-red-400'
                          : statusLancamento(item.id) === 'pulou_validacao'
                            ? 'bg-amber-50 hover:bg-amber-100/60 border-l-4 border-l-amber-500'
                            : temBloqueio
                              ? 'bg-red-100/80 hover:bg-red-200/70 border-l-4 border-l-red-600'
                              : temVermelho
                                ? 'bg-rose-50/70 hover:bg-rose-100/60 border-l-4 border-l-rose-500'
                                : diaFuturoOuFerias(index) || diaForaJanela(index)
                                  ? 'bg-orange-50 text-slate-400 hover:bg-orange-100/60 border-l-4 border-l-orange-400'
                                  : diaSolicitado(index)
                                    ? 'bg-amber-50 hover:bg-amber-100/70 border-l-4 border-l-amber-500'
                                    : item.eh_folga
                                      ? 'bg-slate-50/90 text-slate-400'
                                      : ehDomingoOuFeriado
                                        ? 'bg-indigo-50/30'
                                        : index % 2 === 0
                                          ? 'bg-white'
                                          : 'bg-slate-50/30'
                      }`}
                    >
                      {/* Data DD/MM/AA / Dia da Semana correto (Coluna Dia removida) */}
                      <td className="py-0.5 px-1 print:py-0">
                        <div className="flex items-center gap-1 font-semibold text-slate-800 text-[11px]">
                          <span className="font-mono tracking-tight">{dataFormatadaDDMMAA}</span>
                          <span
                            className={`text-[11px] font-bold ${
                              item.dia_semana === 'DOM'
                                ? 'text-red-600'
                                : item.dia_semana === 'SAB'
                                  ? 'text-blue-700'
                                  : 'text-slate-600'
                            }`}
                          >
                            {item.dia_semana}
                          </span>
                        </div>

                        {/* Status de salvamento do registro (autosave com retry 429) */}
                        {statusLancamento(item.id) === 'salvando' && (
                          <span className="text-[10px] text-blue-600 font-medium print:hidden">
                            Salvando…
                          </span>
                        )}
                        {statusLancamento(item.id) === 'pulou_validacao' && (
                          <span
                            className="text-[10px] text-amber-800 font-semibold print:hidden"
                            title={avisosAutosavePulado[index]}
                          >
                            Não salvou automaticamente — salve manualmente
                          </span>
                        )}
                        {statusLancamento(item.id) === 'pendentes' && (
                          <button
                            type="button"
                            onClick={handleRetryAutosavePendentes}
                            disabled={idRetryManual !== null}
                            title="Não salvou no servidor — clique para tentar salvar de novo"
                            className="text-[10px] text-red-600 font-semibold underline print:hidden disabled:opacity-60"
                          >
                            {idRetryManual !== null
                              ? 'Tentando de novo…'
                              : 'Não salvou — tentar de novo'}
                          </button>
                        )}

                        {/* Feriados Automáticos ou Manuais */}
                        <div className="truncate">
                          {item.eh_feriado ? (
                            <button
                              type="button"
                              onClick={() => handleToggleFeriado(index)}
                              title="Feriado ativo. Clique para desmarcar se for dia normal."
                              className="text-[10px] text-indigo-700 font-semibold hover:underline truncate block"
                            >
                              ★ {item.nome_feriado || 'Feriado'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleToggleFeriado(index)}
                              title="Marcar feriado"
                              className="text-[10px] text-slate-400 hover:text-indigo-600 hover:underline print:hidden"
                            >
                              + feriado
                            </button>
                          )}
                        </div>
                      </td>
                      {/* Seletor do Tipo do Dia */}
                      <td className="py-0.5 px-0.5 text-center print:py-0">
                        <select
                          value={
                            item.eh_folga && (!item.tipo_dia || item.tipo_dia === 'trabalho')
                              ? 'folga_semanal'
                              : item.tipo_dia || (item.eh_folga ? 'folga_semanal' : 'trabalho')
                          }
                          disabled={!podeEditar || desabilitarCampoDia(index)}
                          title={desabilitarCampoDia(index) ? motivoDiaTrancado(index) : undefined}
                          onChange={(e) => handleAlterarTipoDia(index, e.target.value as any)}
                          className="h-6 print:h-4 w-full max-w-[108px] print:max-w-[80px] text-[10.5px] print:text-[8.5px] font-medium bg-white border border-slate-300 rounded px-0.5 text-slate-800 focus:outline-none focus:ring-1 focus:ring-slate-400"
                        >
                          <option value="trabalho">Trabalho</option>
                          <option value="folga_semanal">Folga semanal</option>
                          <option value="folga_banco_horas">Folga banco horas</option>
                          <option value="folga_feriado">Compensação de Feriado</option>
                          <option value="ferias">Férias</option>
                          <option value="falta_injustificada">Falta Injust.</option>
                          <option value="falta_justificada">Falta Just.</option>
                          <option value="afastado">Afastado</option>
                        </select>
                        {item.tipo_dia === 'falta_justificada' && (
                          <button
                            type="button"
                            onClick={() => {
                              setIndexDiaAtestado(index)
                              const mins =
                                item.horas_justificadas_minutos !== undefined
                                  ? item.horas_justificadas_minutos
                                  : folha.tipo_jornada === '6h'
                                    ? 360
                                    : 480
                              setFormAtestado({
                                tipo_atestado: item.tipo_atestado || 'Médico',
                                horas_justificadas: Number((mins / 60).toFixed(2)),
                                atestado_referencia: item.atestado_referencia || '',
                              })
                              setModalAtestadoAberto(true)
                            }}
                            className="block text-[10px] text-indigo-700 hover:underline mt-0.5 truncate max-w-[114px] mx-auto text-left font-medium"
                            title={`${item.tipo_atestado || 'Atestado'} (${minutosParaHora(item.horas_justificadas_minutos || 0)} just.) ${item.atestado_referencia || ''}`}
                          >
                            ✎ {item.tipo_atestado || 'Atestado'} (
                            {minutosParaHora(item.horas_justificadas_minutos || 0)})
                          </button>
                        )}
                      </td>
                      {/* Entrada */}
                      <td className="py-0.5 px-0.5 text-center print:py-0">
                        <Input
                          type="time"
                          value={item.entrada || ''}
                          disabled={
                            item.tipo_dia === 'folga' ||
                            item.tipo_dia === 'folga_compensatoria' ||
                            item.tipo_dia === 'falta_injustificada' ||
                            item.tipo_dia === 'afastado' ||
                            Boolean(item.eh_folga) ||
                            !podeEditar ||
                            desabilitarCampoDia(index)
                          }
                          title={desabilitarCampoDia(index) ? motivoDiaTrancado(index) : undefined}
                          onChange={(e) => handleAlterarCampo(index, 'entrada', e.target.value)}
                          className={`h-6 print:h-4 w-full max-w-[72px] print:max-w-[48px] mx-auto text-[10.5px] print:text-[8.5px] font-mono px-0.5 py-0 text-center ${
                            temVermelho ? 'border-rose-300 bg-rose-50/50' : ''
                          }`}
                        />
                      </td>
                      {/* Intervalo 1 Saída */}
                      <td className="py-0.5 px-0.5 text-center print:py-0">
                        <Input
                          type="time"
                          value={item.intervalo1_saida || ''}
                          disabled={
                            item.tipo_dia === 'folga' ||
                            item.tipo_dia === 'folga_compensatoria' ||
                            item.tipo_dia === 'falta_injustificada' ||
                            item.tipo_dia === 'afastado' ||
                            Boolean(item.eh_folga) ||
                            !podeEditar ||
                            desabilitarCampoDia(index)
                          }
                          title={desabilitarCampoDia(index) ? motivoDiaTrancado(index) : undefined}
                          onChange={(e) =>
                            handleAlterarCampo(index, 'intervalo1_saida', e.target.value)
                          }
                          className="h-6 print:h-4 w-full max-w-[72px] print:max-w-[48px] mx-auto text-[10.5px] print:text-[8.5px] font-mono px-0.5 py-0 text-center"
                        />
                      </td>
                      {/* Intervalo 1 Retorno */}
                      <td className="py-0.5 px-0.5 text-center print:py-0">
                        <Input
                          type="time"
                          value={item.intervalo1_retorno || ''}
                          disabled={
                            item.tipo_dia === 'folga' ||
                            item.tipo_dia === 'folga_compensatoria' ||
                            item.tipo_dia === 'falta_injustificada' ||
                            item.tipo_dia === 'afastado' ||
                            Boolean(item.eh_folga) ||
                            !podeEditar ||
                            desabilitarCampoDia(index)
                          }
                          title={desabilitarCampoDia(index) ? motivoDiaTrancado(index) : undefined}
                          onChange={(e) =>
                            handleAlterarCampo(index, 'intervalo1_retorno', e.target.value)
                          }
                          className="h-6 print:h-4 w-full max-w-[72px] print:max-w-[48px] mx-auto text-[10.5px] print:text-[8.5px] font-mono px-0.5 py-0 text-center"
                        />
                      </td>
                      {/* Intervalo 2 (opcional para 8h dividido) */}
                      {folha.tipo_jornada === '8h' && (
                        <>
                          <td className="py-0.5 px-0.5 text-center print:py-0">
                            <Input
                              type="time"
                              value={item.intervalo2_saida || ''}
                              disabled={
                                item.tipo_dia === 'folga' ||
                                item.tipo_dia === 'folga_compensatoria' ||
                                item.tipo_dia === 'falta_injustificada' ||
                                item.tipo_dia === 'afastado' ||
                                Boolean(item.eh_folga) ||
                                !podeEditar ||
                                desabilitarCampoDia(index)
                              }
                              title={
                                desabilitarCampoDia(index) ? motivoDiaTrancado(index) : undefined
                              }
                              placeholder="--:--"
                              onChange={(e) =>
                                handleAlterarCampo(index, 'intervalo2_saida', e.target.value)
                              }
                              className="h-6 print:h-4 w-full max-w-[72px] print:max-w-[48px] mx-auto text-[10.5px] print:text-[8.5px] font-mono px-0.5 py-0 text-center text-slate-600 placeholder:text-slate-300"
                            />
                          </td>
                          <td className="py-0.5 px-0.5 text-center print:py-0">
                            <Input
                              type="time"
                              value={item.intervalo2_retorno || ''}
                              disabled={
                                item.tipo_dia === 'folga' ||
                                item.tipo_dia === 'folga_compensatoria' ||
                                item.tipo_dia === 'falta_injustificada' ||
                                item.tipo_dia === 'afastado' ||
                                Boolean(item.eh_folga) ||
                                !podeEditar ||
                                desabilitarCampoDia(index)
                              }
                              title={
                                desabilitarCampoDia(index) ? motivoDiaTrancado(index) : undefined
                              }
                              placeholder="--:--"
                              onChange={(e) =>
                                handleAlterarCampo(index, 'intervalo2_retorno', e.target.value)
                              }
                              className="h-6 print:h-4 w-full max-w-[72px] print:max-w-[48px] mx-auto text-[10.5px] print:text-[8.5px] font-mono px-0.5 py-0 text-center text-slate-600 placeholder:text-slate-300"
                            />
                          </td>
                        </>
                      )}
                      {/* Saída */}
                      <td className="py-0.5 px-0.5 text-center print:py-0">
                        <Input
                          type="time"
                          value={item.saida || ''}
                          disabled={
                            item.tipo_dia === 'folga' ||
                            item.tipo_dia === 'folga_compensatoria' ||
                            item.tipo_dia === 'falta_injustificada' ||
                            item.tipo_dia === 'afastado' ||
                            item.tipo_dia === 'ferias' ||
                            Boolean(item.eh_folga) ||
                            !podeEditar ||
                            desabilitarCampoDia(index)
                          }
                          title={desabilitarCampoDia(index) ? motivoDiaTrancado(index) : undefined}
                          onChange={(e) => handleAlterarCampo(index, 'saida', e.target.value)}
                          className={`h-6 print:h-4 w-full max-w-[72px] print:max-w-[48px] mx-auto text-[10.5px] print:text-[8.5px] font-mono px-0.5 py-0 text-center ${
                            temVermelho ? 'border-rose-300 bg-rose-50/50' : ''
                          }`}
                        />
                      </td>
                      {/* Horas Trabalhadas */}
                      <td className="py-0.5 px-0.5 text-right font-mono font-medium text-slate-800 text-[11px] print:text-[8.5px]">
                        {item.tipo_dia === 'folga' ||
                        item.tipo_dia === 'folga_compensatoria' ||
                        item.tipo_dia === 'falta_injustificada' ||
                        item.tipo_dia === 'afastado' ||
                        item.tipo_dia === 'ferias' ||
                        item.eh_folga
                          ? '-'
                          : item.tipo_dia === 'falta_justificada'
                            ? item.horas_trabalhadas_minutos
                              ? minutosParaHora(item.horas_trabalhadas_minutos)
                              : '00:00'
                            : minutosParaHora(item.horas_trabalhadas_minutos)}
                      </td>
                      {/* Previsto */}
                      <td className="py-0.5 px-0.5 text-right font-mono text-slate-500 text-[11px] print:text-[8.5px]">
                        {item.tipo_dia === 'afastado' ||
                        (!item.jornada_prevista_minutos &&
                          (item.tipo_dia === 'folga' || item.eh_folga))
                          ? '-'
                          : minutosParaHora(item.jornada_prevista_minutos)}
                      </td>
                      {/* Saldo Dia */}
                      <td
                        className={`py-0.5 px-0.5 text-right font-mono font-bold text-[11px] print:text-[8.5px] ${
                          item.tipo_dia === 'afastado' ||
                          item.tipo_dia === 'ferias' ||
                          (saldoDia === 0 && (item.tipo_dia === 'folga' || item.eh_folga))
                            ? 'text-slate-400'
                            : saldoDia > 0
                              ? 'text-emerald-600'
                              : saldoDia < 0
                                ? 'text-red-600'
                                : 'text-slate-600'
                        }`}
                      >
                        {item.tipo_dia === 'afastado' ||
                        item.tipo_dia === 'ferias' ||
                        (saldoDia === 0 && (item.tipo_dia === 'folga' || item.eh_folga))
                          ? '-'
                          : minutosParaHora(saldoDia, true)}
                      </td>
                      {/* Banco Tipo - Texto Linear Simples */}
                      <td className="py-0.5 px-0.5 text-center text-[10.5px] print:text-[8.5px]">
                        <span
                          className={
                            item.banco_tipo === 'feriado'
                              ? 'font-semibold text-indigo-700'
                              : 'text-slate-600'
                          }
                        >
                          {item.banco_tipo === 'feriado'
                            ? isLojaShopping
                              ? 'Feriado'
                              : 'Dom/Fer'
                            : 'Normal'}
                        </span>
                      </td>
                      {/* Coluna compacta de ocorrências: ícone com tooltip que mostra o texto completo (indicador de dia trancado, validações e alertas) */}
                      <td className="py-0.5 px-0 text-center align-middle print:hidden">
                        <TooltipProvider delayDuration={150}>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <button
                                type="button"
                                aria-label={
                                  temOcorrencia
                                    ? 'Ver alertas e ocorrências deste dia'
                                    : 'Sem alertas neste dia'
                                }
                                className="inline-flex items-center justify-center w-6 h-6 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                              >
                                {temOcorrencia ? (
                                  <AlertTriangle
                                    className={`w-3.5 h-3.5 ${temBloqueio ? 'text-red-600' : 'text-amber-600'}`}
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <span
                                    className="block w-1.5 h-1.5 rounded-full bg-slate-300"
                                    aria-hidden="true"
                                  />
                                )}
                              </button>
                            </TooltipTrigger>
                            <TooltipContent side="left" className="max-w-md text-xs">
                              <div className="space-y-0.5 text-xs">
                                {diaSolicitado(index) && (
                                  <div className="flex items-start gap-1 leading-tight text-[11px] font-medium text-amber-800 bg-amber-50 px-1 py-0.5 rounded">
                                    <Unlock className="w-3 h-3 shrink-0 mt-0.5 text-amber-700" />
                                    <span>Correção solicitada pelo gerente</span>
                                  </div>
                                )}
                                {diaForaJanela(index) &&
                                  !(
                                    item.tipo_dia === 'afastado' &&
                                    (item.justificativa || '').startsWith('Fora do contrato')
                                  ) && (
                                    <div
                                      className="flex items-start gap-1 leading-tight text-[11px] font-medium text-orange-800 bg-orange-50 px-1 py-0.5 rounded"
                                      title={motivoForaJanela(index)}
                                    >
                                      <Ban className="w-3 h-3 shrink-0 mt-0.5 text-orange-600" />
                                      <span>{motivoForaJanela(index)}</span>
                                    </div>
                                  )}
                                {diaFuturoOuFerias(index) && (
                                  <div
                                    className="flex items-start gap-1 leading-tight text-[11px] font-medium text-orange-800 bg-orange-50 px-1 py-0.5 rounded"
                                    title={motivoDiaFuturoFerias(index)}
                                  >
                                    <Ban className="w-3 h-3 shrink-0 mt-0.5 text-orange-600" />
                                    <span>{motivoDiaFuturoFerias(index)}</span>
                                  </div>
                                )}
                                {diaReabertoPorRHAdmin(item, agoraRef.current) && (
                                  <div className="flex items-start gap-1 leading-tight text-[11px] font-medium text-purple-800 bg-purple-50 px-1 py-0.5 rounded">
                                    <Unlock className="w-3 h-3 shrink-0 mt-0.5 text-purple-700" />
                                    <span>
                                      Dia reaberto pelo RH/Admin — editável pelo colaborador até{' '}
                                      {formatarDataDDMMAA(item.reaberto_ate)}
                                    </span>
                                  </div>
                                )}
                                {/* Férias (período em ferias_periodos): campos ficam
                              desabilitados, mas sem badge 'Dia trancado' — o
                              rótulo discreto 'Férias' já explica o dia. */}
                                {desabilitarCampoDia(index) && item.tipo_dia !== 'ferias' && (
                                  <div
                                    className="flex items-start gap-1 leading-tight text-[11px] font-medium text-slate-500 bg-slate-100 px-1 py-0.5 rounded"
                                    title={motivoDiaTrancado(index)}
                                  >
                                    <Lock className="w-3 h-3 shrink-0 mt-0.5 text-slate-500" />
                                    <span>Dia trancado</span>
                                  </div>
                                )}

                                {/* Reabertura DIRETA do dia (B3): SOMENTE RH/Administrador vê o botão — gerente e funcionário NUNCA */}
                                {isRH &&
                                  !ehArquivada &&
                                  folha?.status !== 'Fechada' &&
                                  item.tipo_dia !== 'ferias' &&
                                  !diaSolicitado(index) &&
                                  diaTrancadoParaRH(index) && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setIndexDiaReabrir(index)
                                        setJustificativaReaberturaDia('')
                                        setModalReabrirDiaAberto(true)
                                      }}
                                      className="text-[11px] font-medium text-purple-700 hover:underline flex items-center gap-1 print:hidden"
                                      title="Reabrir este dia para o colaborador (exclusivo RH/Admin, justificativa obrigatória)"
                                    >
                                      <Unlock className="w-3 h-3 shrink-0 text-purple-700" />
                                      <span>Reabrir dia (RH/Admin)</span>
                                    </button>
                                  )}

                                {alertas.length === 0 &&
                                  item.tipo_dia === 'trabalho' &&
                                  !item.eh_folga && (
                                    <div className="flex items-center gap-1.5 text-xs text-slate-400">
                                      <span>OK</span>
                                      {podeEditar && (
                                        <button
                                          type="button"
                                          onClick={() => handlePreencherPadrao(index)}
                                          className="text-xs text-amber-700 hover:underline font-mono"
                                          title="Preencher horário padrão do turno"
                                        >
                                          [Padrão]
                                        </button>
                                      )}
                                    </div>
                                  )}

                                {(item.tipo_dia === 'folga_semanal' ||
                                  (item.tipo_dia === 'folga' && saldoDia === 0)) && (
                                  <span className="text-xs italic text-slate-400">
                                    Folga semanal
                                  </span>
                                )}

                                {item.tipo_dia === 'ferias' && (
                                  <span className="text-xs italic text-slate-400">Férias</span>
                                )}

                                {/* ITEM 3 (0.0.768): dia de férias em que o colaborador
                              TRABALHOU (entrada E saída gravadas) — batidas
                              preservadas, alerta discreto para revisão. */}
                                {diasTrabalhadosFerias.includes(
                                  String(item.data || '').split(/[T\s]/)[0],
                                ) && (
                                  <div
                                    className="flex items-start gap-1 leading-tight text-[11px] font-medium text-amber-800 bg-amber-50 px-1 py-0.5 rounded print:hidden"
                                    title="Dia dentro do período de férias com batidas de entrada e saída — revisar."
                                  >
                                    <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5 text-amber-700" />
                                    <span>Trabalhou durante férias — revisar</span>
                                  </div>
                                )}

                                {(item.tipo_dia === 'folga_banco_horas' ||
                                  item.tipo_dia === 'folga_compensatoria' ||
                                  (item.tipo_dia === 'folga' && saldoDia < 0)) && (
                                  <span className="text-xs text-rose-700 font-medium">
                                    Folga banco horas (-
                                    {minutosParaHora(item.jornada_prevista_minutos)} débito banco
                                    normal)
                                  </span>
                                )}

                                {item.tipo_dia === 'folga_feriado' && (
                                  <span className="text-xs text-indigo-700 font-medium">
                                    Compensação de Feriado (-
                                    {minutosParaHora(item.jornada_prevista_minutos)} débito saldo
                                    feriados)
                                  </span>
                                )}

                                {item.tipo_dia === 'falta_injustificada' && (
                                  <span className="text-xs text-red-700 font-medium">
                                    Falta injustificada (-
                                    {minutosParaHora(item.jornada_prevista_minutos)} desc. /
                                    compensar)
                                  </span>
                                )}

                                {item.tipo_dia === 'falta_justificada' && (
                                  <span className="text-xs text-indigo-700 font-medium">
                                    Falta justificada: {item.tipo_atestado || 'Atestado'} (
                                    {minutosParaHora(item.horas_justificadas_minutos || 0)}{' '}
                                    abonadas)
                                  </span>
                                )}

                                {item.tipo_dia === 'afastado' && (
                                  <span className="text-xs text-amber-800 font-medium">
                                    Afastado
                                    {item.justificativa
                                      ? `: ${item.justificativa.replace(/^Afastamento:\s*/i, '')}`
                                      : ''}
                                  </span>
                                )}

                                {/* ESCALA 5x2 (Fase 2): avisos da semana seg–dom
                                    ancorados neste dia (2 folgas, máx. 5 dias
                                    diretos, 'domingo sim, domingo não'). */}
                                {(
                                  alertasEscalaPorDia[String(item.data || '').split(/[T\s]/)[0]] ||
                                  []
                                ).map((msgEsc, eIdx) => (
                                  <div
                                    key={`escala-${eIdx}`}
                                    className="text-xs flex items-start gap-1 leading-tight text-amber-800 font-medium bg-amber-50 px-1 py-0.5 rounded"
                                  >
                                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                                    <span className="break-words" title={msgEsc}>
                                      {msgEsc}
                                    </span>
                                  </div>
                                ))}

                                {alertas.map((a, aIdx) => (
                                  <div
                                    key={aIdx}
                                    className={`text-xs flex items-start gap-1 leading-tight ${
                                      a.severidade === 'bloqueio'
                                        ? 'text-red-800 font-bold bg-red-100 px-1 py-0.5 rounded'
                                        : a.severidade === 'aviso'
                                          ? 'text-amber-800 font-medium bg-amber-50 px-1 py-0.5 rounded'
                                          : a.severidade === 'info'
                                            ? 'text-blue-700 font-medium'
                                            : 'text-rose-700 font-medium'
                                    }`}
                                  >
                                    {a.severidade === 'bloqueio' ? (
                                      <Ban className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
                                    ) : a.severidade === 'aviso' ? (
                                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                                    ) : a.severidade === 'info' ? (
                                      <Clock className="w-3.5 h-3.5 text-blue-500 shrink-0 mt-0.5" />
                                    ) : (
                                      <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                                    )}
                                    <span className="break-words" title={a.mensagem}>
                                      {a.mensagem}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      </td>{' '}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Bloco de Destinação dos Saldos — Fechamento (Item 1): visível somente
          quando a folha está EFETIVAMENTE fechada (status fechado ou fechado_em
          gravado). Folha 'Em preenchimento'/'Conferência' nunca mostra decisão
          congelada de um fechamento anterior — mesmo que dados_fechamento tenha
          sobrado no banco (resquício), o bloco não renderiza. */}
      {(() => {
        const statusFolha = String(folha.status || '')
        const statusFechado =
          statusFolha === 'Fechada' ||
          statusFolha === 'Aguardando assinaturas' ||
          statusFolha === 'Fechada/Arquivada' ||
          statusFolha === 'Arquivada'
        if (statusFolha === 'Em preenchimento' || statusFolha === 'Conferência') return false
        return statusFechado || Boolean(folha.dados_fechamento) || Boolean(folha.fechado_em)
      })() && (
        <div className="bg-slate-50 border border-slate-300 rounded-lg p-2.5 space-y-1 text-xs text-slate-800 folha-ponto-fechamento-bloco">
          <div className="font-bold uppercase tracking-wide text-slate-900 border-b border-slate-200 pb-1.5 flex items-center justify-between flex-wrap gap-2">
            <span>Destinação dos Saldos — Fechamento</span>
            <span className="text-[11px] font-normal text-slate-600">
              Fechado em:{' '}
              <strong>
                {folha.dados_fechamento?.fechado_em || folha.fechado_em
                  ? formatarDataHoraSegura(
                    folha.dados_fechamento?.fechado_em || folha.fechado_em,
                  )
                : 'Data não registrada'}
              </strong>{' '}
              • Decisão registrada por:{' '}
              <strong>
                {folha.dados_fechamento?.fechado_por_nome ||
                  folha.expand?.fechado_por_id?.name ||
                  folha.expand?.conferido_por_id?.name ||
                  'RH / Administrador'}
              </strong>
            </span>
          </div>

          <div className="space-y-1.5 pt-0.5">
            {/* Linha do Saldo Normal — o mesmo TOTAL do card Banco de Horas do
                cabeçalho: dias do mês + acumulado anterior (saldo_inicial). */}
            <div className="leading-relaxed">
              <span className="font-bold text-slate-900">Saldo Normal: </span>
              <span>
                Final de{' '}
                <strong className="font-mono">
                  {minutosParaHora(
                    folha.dados_fechamento?.saldo_final_normal_minutos !== undefined
                      ? folha.dados_fechamento.saldo_final_normal_minutos
                      : saldosBancoTotal.normalTotal,
                    true,
                  )}
                </strong>{' '}
                — Destino:{' '}
                {(() => {
                  const rep =
                    folha.saldo_repassado_normal_minutos ??
                    folha.dados_fechamento?.repassado_normal_minutos ??
                    0
                  const pag =
                    folha.saldo_pago_normal_minutos ??
                    folha.dados_fechamento?.pago_normal_minutos ??
                    0
                  const dec = folha.dados_fechamento?.decisao_normal

                  const partes: string[] = []
                  if (rep > 0) partes.push(`repassado ${minutosParaHora(rep)}`)
                  if (pag > 0) partes.push(`pago ${minutosParaHora(pag)}`)
                  // Saldo negativo pago = DESCONTADO do salário pela
                  // contabilidade (não carrega para a folha seguinte).
                  if (pag < 0) partes.push(`descontado ${minutosParaHora(-pag)}`)
                  if (dec === 'zerar' || (rep === 0 && pag === 0)) {
                    partes.push('descartado (saldo zerado)')
                  }
                  return partes.join(' / ') || 'sem destinação registrada'
                })()}
              </span>
            </div>

            {/* Linha do Saldo Feriado / Domingo — mesmo TOTAL do card Horas
                Dom/Feriado: dias do mês + acumulado anterior (saldo_inicial). */}
            <div className="leading-relaxed">
              <span className="font-bold text-indigo-950">
                {isLojaShopping ? 'Saldo Feriados (100%): ' : 'Saldo Domingos e Feriados: '}
              </span>
              <span>
                Final de{' '}
                <strong className="font-mono">
                  {minutosParaHora(
                    folha.dados_fechamento?.saldo_final_feriado_minutos !== undefined
                      ? folha.dados_fechamento.saldo_final_feriado_minutos
                      : saldosBancoTotal.feriadoTotal,
                    true,
                  )}
                </strong>{' '}
                — Destino:{' '}
                {(() => {
                  const rep =
                    folha.saldo_repassado_feriado_minutos ??
                    folha.dados_fechamento?.repassado_feriado_minutos ??
                    0
                  const pag =
                    folha.saldo_pago_feriado_minutos ??
                    folha.dados_fechamento?.pago_feriado_minutos ??
                    0
                  const dec = folha.dados_fechamento?.decisao_feriado

                  const partes: string[] = []
                  if (rep > 0) partes.push(`repassado ${minutosParaHora(rep)}`)
                  if (pag > 0) partes.push(`pago ${minutosParaHora(pag)}`)
                  if (pag < 0) partes.push(`descontado ${minutosParaHora(-pag)}`)
                  if (dec === 'zerar' || (rep === 0 && pag === 0)) {
                    partes.push('descartado (saldo zerado)')
                  }
                  return partes.join(' / ') || 'sem destinação registrada'
                })()}
              </span>
            </div>

            {/* Justificativa / Observações se houver descarte ou observações registradas */}
            {(folha.dados_fechamento?.observacoes || folha.observacoes) && (
              <div className="pt-1 text-[11px] text-slate-700 leading-normal border-t border-slate-200">
                <span className="font-semibold text-slate-900">Justificativa / Observações: </span>
                <span>{folha.dados_fechamento?.observacoes || folha.observacoes}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bloco de Assinaturas e Atestados Legais (Só a partir de 'Aguardando assinaturas' / Fechada / Arquivada) */}
      {(folha.status === 'Aguardando assinaturas' ||
        folha.status === 'Fechada' ||
        folha.status === 'Fechada/Arquivada' ||
        folha.status === 'Arquivada') && (
        <div className="bg-white border border-slate-200 rounded-lg p-3 print:p-2 shadow-sm space-y-3 print:space-y-1.5 print:border-slate-800 print:shadow-none print:break-inside-avoid folha-ponto-assinaturas-bloco">
          <div className="border-b border-slate-200 pb-1">
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
              Termos de Declaração, Atestado e Assinaturas
            </h3>
            <p className="text-[11px] print:text-[9px] text-slate-500">
              Assinaturas formais de conformidade para a validade do espelho de ponto.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 print:gap-3 pt-1">
            {/* Campo de Assinatura do Funcionário */}
            <div className="flex flex-col justify-between border border-slate-200 rounded p-2.5 print:p-2 bg-slate-50/50 print:bg-white print:border-slate-400 min-h-[60px] folha-ponto-assinatura-box">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] print:text-[9px] font-bold text-slate-800 uppercase tracking-wider block">
                    Atestado do Funcionário
                  </span>
                  {folha.assinatura_funcionario_cpf ? (
                    <span className="text-[10px] print:text-[8.5px] font-semibold text-emerald-700">
                      Assinado Eletronicamente
                    </span>
                  ) : (
                    <span className="text-[10px] print:text-[8.5px] text-amber-700 font-medium">
                      Aguardando Assinatura
                    </span>
                  )}
                </div>
                <p className="text-[10.5px] print:text-[8px] text-slate-700 leading-tight italic bg-white p-1.5 rounded border border-slate-200">
                  "Atesto que as informações registradas nesta folha de ponto, foram preenchidas por
                  mim, sendo de minha inteira responsabilidade. Declaro estar ciente da destinação
                  dos saldos descrita acima."
                </p>
              </div>

              <div className="mt-3 print:mt-1 pt-1.5 border-t border-slate-400 space-y-1">
                {folha.assinatura_funcionario_cpf ? (
                  <div className="text-center text-[10.5px] print:text-[8px] space-y-0.5">
                    <div className="font-bold text-slate-900">
                      {folha.assinatura_funcionario_nome || colab?.nome_completo}
                    </div>
                    <div className="text-[10px] print:text-[8px] text-slate-600">
                      CPF: {folha.assinatura_funcionario_cpf}
                    </div>
                    <div className="text-[9px] print:text-[7.5px] text-slate-500">
                      Assinado em:{' '}
                      {formatarDataHoraSegura(folha.assinatura_funcionario_em)} •
                      IP: {folha.assinatura_funcionario_ip || 'Auditado'}
                    </div>
                    <div className="text-[8.5px] text-emerald-800 font-semibold pt-0.5">
                      Portaria MTP nº 671/2021
                    </div>
                    {(folha.assinatura_funcionario_imagem_url ||
                      (folha.assinatura_funcionario_imagem && folha.id)) && (
                      <div className="pt-1.5 flex flex-col items-center">
                        <span className="text-[8.5px] text-slate-500 uppercase font-semibold">
                          Rubrica
                        </span>
                        <img
                          src={
                            folha.assinatura_funcionario_imagem_url ||
                            pb.files.getUrl(folha, folha.assinatura_funcionario_imagem)
                          }
                          alt="Rubrica do Funcionário"
                          className="max-h-12 max-w-[140px] object-contain my-0.5"
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="text-center">
                      <div className="text-[11px] print:text-[8.5px] font-bold text-slate-900">
                        {colab?.nome_completo || 'Assinatura do Funcionário'}
                      </div>
                      <div className="text-[10px] print:text-[8px] text-slate-500">
                        CPF: {colab?.cpf || '---'}
                      </div>
                    </div>

                    {/* Botão de assinar na própria tela para o funcionário ou RH/Admin */}
                    <div className="text-center print:hidden">
                      <Button
                        size="sm"
                        onClick={() => {
                          setPapelAssinaturaModal('funcionario')
                          setModalAssinaturaAberto(true)
                        }}
                        className="h-7 text-xs bg-indigo-700 hover:bg-indigo-800 text-white w-full sm:w-auto"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 mr-1" />
                        Assinar como Funcionário (Portaria 671)
                      </Button>
                    </div>

                    {/* Exibição do Link Seguro para WhatsApp / Despacho Manual com botão Copiar Link (RH / Admin) */}
                    {folha.assinatura_funcionario_token && (
                      <div className="p-2 bg-slate-100 rounded text-[11px] text-slate-700 space-y-1 print:hidden border border-slate-200">
                        <div className="font-semibold text-slate-800 flex items-center justify-between">
                          <span>Link de assinatura do funcionário:</span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              const url = `${window.location.origin}/assinar/${folha.assinatura_funcionario_token}`
                              navigator.clipboard.writeText(url)
                              toast.success(
                                'Link do funcionário copiado para a área de transferência! Envie pelo WhatsApp.',
                              )
                            }}
                            className="h-6 text-[11px] border-indigo-300 text-indigo-700 hover:bg-indigo-50 flex items-center gap-1 font-medium px-2"
                          >
                            <Copy className="w-3 h-3 text-indigo-600" />
                            <span>Copiar link</span>
                          </Button>
                        </div>
                        <div className="truncate font-mono text-[9.5px] text-slate-500 bg-white p-1 rounded border border-slate-200 select-all">
                          {`${window.location.origin}/assinar/${folha.assinatura_funcionario_token}`}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Campo de Assinatura do Gerente */}
            <div className="flex flex-col justify-between border border-slate-200 rounded p-2.5 print:p-2 bg-slate-50/50 print:bg-white print:border-slate-400 min-h-[60px] folha-ponto-assinatura-box">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] print:text-[9px] font-bold text-slate-800 uppercase tracking-wider block">
                    Atestado do Gerente
                  </span>
                  {folha.assinatura_gerente_cpf ? (
                    <span className="text-[10px] print:text-[8.5px] font-semibold text-emerald-700">
                      Assinado Eletronicamente
                    </span>
                  ) : (
                    <span className="text-[10px] print:text-[8.5px] text-amber-700 font-medium">
                      Aguardando Assinatura
                    </span>
                  )}
                </div>
                <p className="text-[10.5px] print:text-[8px] text-slate-700 leading-tight italic bg-white p-1.5 rounded border border-slate-200">
                  "Atesto que as informações registradas nesta folha de ponto, assim como o cálculo
                  das horas foram conferidas por mim. Declaro estar ciente da destinação dos saldos
                  descrita acima."
                </p>
              </div>

              <div className="mt-3 print:mt-1 pt-1.5 border-t border-slate-400 space-y-1">
                {folha.assinatura_gerente_cpf ? (
                  <div className="text-center text-[10.5px] print:text-[8px] space-y-0.5">
                    <div className="font-bold text-slate-900">
                      {folha.assinatura_gerente_nome || 'Gerência Responsável'}
                    </div>
                    <div className="text-[10px] print:text-[8px] text-slate-600">
                      CPF: {folha.assinatura_gerente_cpf}
                    </div>
                    <div className="text-[9px] print:text-[7.5px] text-slate-500">
                      Assinado em:{' '}
                      {formatarDataHoraSegura(folha.assinatura_gerente_em)} • IP:{' '}
                      {folha.assinatura_gerente_ip || 'Auditado'}
                    </div>
                    <div className="text-[8.5px] text-emerald-800 font-semibold pt-0.5">
                      Portaria MTP nº 671/2021
                    </div>
                    {(folha.assinatura_gerente_imagem_url ||
                      (folha.assinatura_gerente_imagem && folha.id)) && (
                      <div className="pt-1.5 flex flex-col items-center">
                        <span className="text-[8.5px] text-slate-500 uppercase font-semibold">
                          Rubrica
                        </span>
                        <img
                          src={
                            folha.assinatura_gerente_imagem_url ||
                            pb.files.getUrl(folha, folha.assinatura_gerente_imagem)
                          }
                          alt="Rubrica do Gerente"
                          className="max-h-12 max-w-[140px] object-contain my-0.5"
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="text-center">
                      <div className="text-[11px] print:text-[8.5px] font-bold text-slate-900">
                        {folha.expand?.conferido_por_id?.name ||
                          loja?.gerente ||
                          'Gerência / Responsável'}
                      </div>
                      <div className="text-[10px] print:text-[8px] text-slate-500">
                        Gerência / Loja {loja?.codigo || ''}
                      </div>
                    </div>

                    {/* Botão de assinar na própria tela para o gerente ou RH/Admin (perfil 'Loja' NUNCA assina como gerente) */}
                    <div className="text-center print:hidden">
                      <Button
                        size="sm"
                        disabled={isLoja}
                        onClick={() => {
                          if (isLoja) {
                            toast.error('O perfil Loja não pode assinar como gerente.')
                            return
                          }
                          setPapelAssinaturaModal('gerente')
                          setModalAssinaturaAberto(true)
                        }}
                        className="h-7 text-xs bg-indigo-700 hover:bg-indigo-800 text-white w-full sm:w-auto disabled:opacity-50"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 mr-1" />
                        Assinar como Gerente (Portaria 671)
                      </Button>
                    </div>

                    {/* Exibição do Link Seguro para WhatsApp / Despacho Manual com botão Copiar Link (RH / Admin) */}
                    {folha.assinatura_gerente_token && (
                      <div className="p-2 bg-slate-100 rounded text-[11px] text-slate-700 space-y-1 print:hidden border border-slate-200">
                        <div className="font-semibold text-slate-800 flex items-center justify-between">
                          <span>Link de assinatura do gerente:</span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              const url = `${window.location.origin}/assinar/${folha.assinatura_gerente_token}`
                              navigator.clipboard.writeText(url)
                              toast.success(
                                'Link do gerente copiado para a área de transferência! Envie pelo WhatsApp.',
                              )
                            }}
                            className="h-6 text-[11px] border-indigo-300 text-indigo-700 hover:bg-indigo-50 flex items-center gap-1 font-medium px-2"
                          >
                            <Copy className="w-3 h-3 text-indigo-600" />
                            <span>Copiar link</span>
                          </Button>
                        </div>
                        <div className="truncate font-mono text-[9.5px] text-slate-500 bg-white p-1 rounded border border-slate-200 select-all">
                          {`${window.location.origin}/assinar/${folha.assinatura_gerente_token}`}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bloco RESUMO PARA A CONTABILIDADE — fim da grade na tela e rodapé da
          versão impressa (mesmo elemento; o CSS de impressão o compacta).
          Lê SEMPRE do saldoHorasCompensarMinutos do recálculo atual, refletindo
          reaberturas/ajustes automaticamente. */}
      <ResumoContabilidadeFolha
        folha={folha}
        lancamentos={lancamentosAtualizados}
        saldoHorasCompensarMinutos={saldoHorasCompensarMinutos}
        colaboradorNome={colab?.nome_completo || 'Colaborador não identificado'}
        lojaCodigo={loja?.codigo || ''}
        lojaNome={loja?.nome || ''}
      />

      {/* Rodapé com Botões de Ação (Oculto na Impressão) */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-4 rounded-lg border border-slate-200 shadow-sm print:hidden">
        <div className="text-xs text-slate-500">
          Período: <strong className="text-slate-800">{tituloPeriodo}</strong> • Folha vinculada à{' '}
          <strong>{loja?.nome}</strong> (loja atuante).
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => imprimirSemTituloArquivo()}
            className="text-xs flex items-center gap-1.5 border-slate-300"
          >
            <Printer className="w-3.5 h-3.5 text-slate-600" />
            Imprimir Documento
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/rh/folhas-ponto')}
            className="text-xs"
          >
            Voltar à Lista
          </Button>

          {podeEditar && (
            <Button
              size="sm"
              disabled={salvando}
              onClick={() => handleSalvar(folha.status)}
              className="bg-amber-600 hover:bg-amber-700 text-white text-xs flex items-center gap-1.5"
            >
              <Save className="w-4 h-4" />
              <span>Salvar Grade</span>
            </Button>
          )}

          {podeFechar && (
            <Button
              size="sm"
              onClick={() => setModalFechamentoAberto(true)}
              className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs flex items-center gap-1.5"
            >
              <FileCheck2 className="w-4 h-4" />
              <span>{folha.status === 'Fechada' ? 'Ver Fechamento' : 'Fechamento Mensal'}</span>
            </Button>
          )}
        </div>
      </div>

      {/* Modal para Falta Justificada (Atestado Médico / Declaração) */}
      <Dialog open={modalAtestadoAberto} onOpenChange={setModalAtestadoAberto}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Registrar Falta Justificada (Atestado)
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              O dia com atestado é totalmente abonado: sem desconto para o colaborador e sem crédito
              de horas a compensar para o CNPJ.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div>
              <Label className="text-xs font-semibold text-slate-700">Tipo de Atestado</Label>
              <select
                value={formAtestado.tipo_atestado}
                onChange={(e) =>
                  setFormAtestado((prev) => ({ ...prev, tipo_atestado: e.target.value }))
                }
                className="mt-1 w-full h-8 text-xs border border-slate-300 rounded px-2 bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-slate-400"
              >
                <option value="Médico">Médico</option>
                <option value="Odontológico">Odontológico</option>
                <option value="Declaração de Comparecimento">Declaração de Comparecimento</option>
                <option value="Outro">Outro</option>
              </select>
            </div>

            <div>
              <Label className="text-xs font-semibold text-slate-700">
                Quantidade de Horas Justificadas (no dia) *
              </Label>
              <Input
                type="number"
                step="0.5"
                min={0.5}
                max={24}
                value={formAtestado.horas_justificadas}
                onChange={(e) =>
                  setFormAtestado((prev) => ({
                    ...prev,
                    horas_justificadas: Math.max(0.5, parseFloat(e.target.value) || 0),
                  }))
                }
                className="mt-1 h-8 text-xs font-mono"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Exemplo: se trabalhou 4h e foi ao médico nas outras 4h, lance 4h aqui para somar 8h
                no total do dia.
              </p>
            </div>

            <div>
              <Label className="text-xs font-semibold text-slate-700">
                Referência / CRM / Observação (opcional)
              </Label>
              <Input
                type="text"
                placeholder="Ex.: CRM 123456/SP, Dr. Carlos"
                value={formAtestado.atestado_referencia}
                onChange={(e) =>
                  setFormAtestado((prev) => ({ ...prev, atestado_referencia: e.target.value }))
                }
                className="mt-1 h-8 text-xs"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setModalAtestadoAberto(false)
                setIndexDiaAtestado(null)
              }}
              className="h-8 text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleConfirmarAtestado}
              className="h-8 text-xs bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              Confirmar Falta Justificada
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Fechamento Mensal (Passo 2) */}
      <ModalFechamentoMensal
        aberto={modalFechamentoAberto}
        onOpenChange={setModalFechamentoAberto}
        folha={folha}
        usuarioId={user?.id}
        usuarioNome={user?.name || user?.email}
        isAdmin={isAdmin}
        onSucesso={(folhaAtualizada) => {
          setFolha(folhaAtualizada)
        }}
      />

      {/* Modal de Reset de PIN com Auditoria Obrigatória (apenas RH/Gerente/Admin) */}
      {colab && (
        <ModalResetPinColaborador
          aberto={modalResetPinAberto}
          onOpenChange={setModalResetPinAberto}
          colaboradorId={colab.id}
          colaboradorNome={colab.nome_completo}
          colaboradorCpf={colab.cpf}
        />
      )}

      {/* Modal de Solicitação de Ajuste/Correção da Folha pelo Gerente (observação obrigatória) */}
      <ModalSolicitarAjusteFolha
        aberto={modalSolicitarAjusteAberto}
        onOpenChange={setModalSolicitarAjusteAberto}
        folhaId={folha.id}
        colaboradorNome={colab?.nome_completo || 'Colaborador'}
        lojaId={loja?.id}
        lojaNome={loja?.nome}
      />

      {/* Modal de Assinatura Eletrônica Simples (Item 3a) */}
      {modalAssinaturaAberto && (
        <ModalAssinaturaEletronica
          aberto={modalAssinaturaAberto}
          onOpenChange={setModalAssinaturaAberto}
          folha={folha}
          papel={papelAssinaturaModal}
          nomePadrao={
            papelAssinaturaModal === 'funcionario'
              ? colab?.nome_completo || ''
              : user?.name || loja?.gerente || ''
          }
          cpfPadrao={papelAssinaturaModal === 'funcionario' ? colab?.cpf || '' : ''}
          usuarioId={user?.id}
          onSucesso={(folhaAtualizada) => {
            setFolha(folhaAtualizada)
          }}
        />
      )}

      {/* Modal de Confirmação de Troca de Carga Horária (Exclusivo L01) */}
      <Dialog open={modalTrocaCargaAberto} onOpenChange={setModalTrocaCargaAberto}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-amber-600" />
              <span>Alterar Carga Horária — Loja 01</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Isso recalcula as jornadas previstas de todos os dias preservando as marcações reais
              preenchidas.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="p-2.5 bg-amber-50 border border-amber-200 rounded text-amber-900 space-y-1">
              <div className="font-semibold text-amber-950">Atenção ao recálculo da grade:</div>
              <div>
                • Carga atual:{' '}
                <strong>
                  {folha?.tipo_jornada === '6h' ? '6h / 36h semanais' : '8h / 44h semanais'}
                </strong>
              </div>
              <div>
                • Nova carga:{' '}
                <strong className="text-emerald-800">
                  {novaCargaSelecionada === '6h'
                    ? '6h / 36h semanais (30min lanche)'
                    : '8h / 44h semanais (1h almoço)'}
                </strong>
              </div>
              <div className="pt-1 text-[11px] text-amber-800">
                Todas as batidas reais já registradas serão preservadas. Os saldos diários e o banco
                de horas serão recalculados automaticamente para a nova jornada contratual.
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={alterandoCargaHoraria}
              onClick={() => setModalTrocaCargaAberto(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={alterandoCargaHoraria}
              onClick={handleConfirmarTrocaCarga}
              className="bg-slate-900 hover:bg-slate-800 text-white text-xs"
            >
              {alterandoCargaHoraria ? 'Recalculando...' : 'Confirmar e Recalcular'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Exclusão do Administrador (Item 2) */}
      <Dialog open={modalExcluirAdminAberto} onOpenChange={setModalExcluirAdminAberto}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-red-700 flex items-center gap-1.5">
              <Trash2 className="w-4 h-4 text-red-600" />
              <span>Poder de Administrador: Excluir Folha</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Esta ação removerá permanentemente a folha e seus lançamentos, gravando auditoria
              completa no sistema.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="p-2.5 bg-red-50 border border-red-200 rounded text-red-900 space-y-1">
              <div className="font-semibold">Atenção Administrador:</div>
              <div>
                Folha: <strong>{folha.titulo}</strong>
              </div>
              <div>
                Colaborador: <strong>{colab?.nome_completo}</strong>
              </div>
              <div>
                Status atual: <strong>{folha.status}</strong>
              </div>
            </div>

            <div>
              <Label className="text-xs font-semibold text-slate-700 mb-1 block">
                Motivo / Justificativa da Exclusão *
              </Label>
              <Input
                placeholder="Informe o motivo da exclusão desta folha..."
                value={justificativaExclusao}
                onChange={(e) => setJustificativaExclusao(e.target.value)}
                className="h-8 text-xs"
                required
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalExcluirAdminAberto(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              disabled={excluindoAdmin || !justificativaExclusao.trim()}
              onClick={async () => {
                setExcluindoAdmin(true)
                try {
                  await excluirFolhaPontoComAuditoria({
                    folhaId: folha.id,
                    usuarioId: user?.id || '',
                    usuarioNome: user?.name || user?.email || 'Administrador',
                    justificativa: justificativaExclusao.trim(),
                  })
                  toast.success(
                    'Folha de ponto excluída pelo Administrador com registro de auditoria.',
                  )
                  navigate('/rh/folhas-ponto')
                } catch (err: any) {
                  toast.error(err.message || 'Erro ao excluir folha.')
                } finally {
                  setExcluindoAdmin(false)
                }
              }}
              className="bg-red-600 hover:bg-red-700 text-white text-xs"
            >
              {excluindoAdmin ? 'Excluindo...' : 'Confirmar Exclusão'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de REABERTURA DIRETA DE DIA (B3) — exclusivo RH/Administrador, justificativa obrigatória */}
      <Dialog
        open={modalReabrirDiaAberto}
        onOpenChange={(abrir) => {
          if (!reabrindoDia) setModalReabrirDiaAberto(abrir)
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-purple-800 flex items-center gap-1.5">
              <Unlock className="w-4 h-4 text-purple-600" />
              <span>Poder de RH/Administrador: Reabrir Dia</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Reabre este dia trancado para o colaborador corrigir pelo prazo de até 23:59 do dia
              seguinte. A justificativa é obrigatória e fica registrada na auditoria.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="p-2.5 bg-purple-50 border border-purple-200 rounded text-purple-900 space-y-1">
              <div className="font-semibold">Atenção:</div>
              <div>
                Dia:{' '}
                <strong>
                  {indexDiaReabrir !== null
                    ? formatarDataDDMMAA(lancamentos[indexDiaReabrir]?.data)
                    : '-'}
                </strong>
              </div>
              <div>
                Colaborador: <strong>{colab?.nome_completo}</strong>
              </div>
              <div>
                Status da folha: <strong>{folha.status}</strong>
              </div>
            </div>

            <div>
              <Label className="text-xs font-semibold text-slate-700 mb-1 block">
                Justificativa da Reabertura *
              </Label>
              <Input
                placeholder="Informe o motivo da reabertura deste dia (auditoria)..."
                value={justificativaReaberturaDia}
                onChange={(e) => setJustificativaReaberturaDia(e.target.value)}
                className="h-8 text-xs"
                required
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalReabrirDiaAberto(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              disabled={
                reabrindoDia || !justificativaReaberturaDia.trim() || indexDiaReabrir === null
              }
              onClick={async () => {
                if (indexDiaReabrir === null) return
                const lanc = lancamentos[indexDiaReabrir]
                if (!lanc?.id) {
                  toast.error('Lançamento do dia não encontrado.')
                  return
                }
                setReabrindoDia(true)
                try {
                  await reabrirDiaPontoRHAdmin({
                    lancamentoId: lanc.id,
                    usuarioId: user?.id || '',
                    usuarioNome: user?.name || user?.email || 'RH',
                    justificativa: justificativaReaberturaDia.trim(),
                  })
                  toast.success(
                    'Dia reaberto para o colaborador até 23:59 do 3º dia corrido, com auditoria registrada.',
                  )
                  setModalReabrirDiaAberto(false)
                  setJustificativaReaberturaDia('')
                  setIndexDiaReabrir(null)
                  await carregarDados()
                } catch (err: any) {
                  toast.error(err?.message || 'Erro ao reabrir o dia.')
                } finally {
                  setReabrindoDia(false)
                }
              }}
              className="bg-purple-700 hover:bg-purple-800 text-white text-xs"
            >
              {reabrindoDia ? 'Reabrindo...' : 'Confirmar Reabertura'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Edição Administrativa (Item 2) */}
      <Dialog open={modalEditarAdminAberto} onOpenChange={setModalEditarAdminAberto}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Edit className="w-4 h-4 text-purple-600" />
              <span>Poder de Administrador: Alterar Parâmetros</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Permite ao Administrador redefinir o status ou observações de uma folha já
              fechada/assinada.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div>
              <Label className="text-xs font-semibold text-slate-700 mb-1 block">
                Status da Folha
              </Label>
              <select
                value={adminNovoStatus}
                onChange={(e) => setAdminNovoStatus(e.target.value as StatusFolhaPonto)}
                className="w-full h-8 text-xs border border-slate-300 rounded px-2 bg-white"
              >
                <option value="Em preenchimento">Em preenchimento</option>
                <option value="Conferida">Conferida</option>
                <option value="Aguardando assinaturas">Aguardando assinaturas</option>
                <option value="Fechada">Fechada (Encerrada)</option>
              </select>
            </div>

            <div>
              <Label className="text-xs font-semibold text-slate-700 mb-1 block">
                Observações Administrativas
              </Label>
              <Input
                value={adminNovasObs}
                onChange={(e) => setAdminNovasObs(e.target.value)}
                placeholder="Anotação ou observação interna..."
                className="h-8 text-xs"
              />
            </div>

            <div>
              <Label className="text-xs font-semibold text-slate-700 mb-1 block">
                Justificativa da Alteração Administrativa *
              </Label>
              <Input
                value={justificativaEdicao}
                onChange={(e) => setJustificativaEdicao(e.target.value)}
                placeholder="Por que esta folha está sendo modificada?"
                className="h-8 text-xs"
                required
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalEditarAdminAberto(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              disabled={salvandoAdmin || !justificativaEdicao.trim()}
              onClick={async () => {
                setSalvandoAdmin(true)
                try {
                  const atualizada = await editarFolhaPontoAdmin({
                    folhaId: folha.id,
                    usuarioId: user?.id || '',
                    usuarioNome: user?.name || user?.email || 'Administrador',
                    camposModificados: {
                      status: adminNovoStatus,
                      observacoes: adminNovasObs,
                    },
                    justificativa: justificativaEdicao.trim(),
                  })
                  setFolha(atualizada)
                  toast.success('Folha atualizada com registro em auditoria.')
                  setModalEditarAdminAberto(false)
                } catch (err: any) {
                  toast.error(err.message || 'Erro ao atualizar folha.')
                } finally {
                  setSalvandoAdmin(false)
                }
              }}
              className="bg-purple-700 hover:bg-purple-800 text-white text-xs"
            >
              {salvandoAdmin ? 'Salvando...' : 'Salvar Alteração'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
