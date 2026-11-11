import React from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { AlertTriangle } from 'lucide-react'

interface ModalConfirmacaoProps {
  aberto: boolean
  onOpenChange: (aberto: boolean) => void
  titulo: string
  descricao: string
  rotuloConfirmar?: string
  onConfirmar: () => void
}

export const ModalConfirmacao: React.FC<ModalConfirmacaoProps> = ({
  aberto,
  onOpenChange,
  titulo,
  descricao,
  rotuloConfirmar = 'Confirmar',
  onConfirmar,
}) => {
  return (
    <Dialog open={aberto} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-amber-600" />
            {titulo}
          </DialogTitle>
          <DialogDescription>{descricao}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            onClick={() => {
              onConfirmar()
            }}
            className="bg-rose-700 hover:bg-rose-800 text-white"
          >
            {rotuloConfirmar}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default ModalConfirmacao
