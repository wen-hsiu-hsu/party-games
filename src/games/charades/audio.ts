let context: AudioContext | undefined

// iOS only lets an AudioContext start from a user gesture, so call this from the tap that starts a round.
export function prepareAudio(): void {
  try {
    context ??= new AudioContext()
    if (context.state !== 'running') void context.resume()
  } catch {
    context = undefined
  }
}

function tone(frequency: number, delay: number, duration: number): void {
  if (!context) return
  const start = context.currentTime + delay
  const oscillator = context.createOscillator()
  const gain = context.createGain()
  oscillator.frequency.value = frequency
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.exponentialRampToValueAtTime(0.4, start + 0.01)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
  oscillator.connect(gain).connect(context.destination)
  oscillator.start(start)
  oscillator.stop(start + duration + 0.02)
}

export function beep(): void {
  tone(880, 0, 0.12)
}

export function endTone(): void {
  tone(660, 0, 0.25)
  tone(520, 0.28, 0.25)
  tone(392, 0.56, 0.7)
}
