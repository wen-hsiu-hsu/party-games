import { Smartphone } from 'lucide-react'
import { Button } from '@/components/ui/button'

type Props = {
  leaveLabel: string
  onLeave: () => void
}

export default function RotatePrompt({ leaveLabel, onLeave }: Props) {
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-6 bg-background p-6 text-center">
      <Smartphone className="size-20 rotate-90 text-primary" aria-hidden="true" />
      <p role="alert" className="text-3xl font-bold">
        請把手機轉橫
      </p>
      <Button variant="secondary" onClick={onLeave}>
        {leaveLabel}
      </Button>
    </div>
  )
}
