import { useEffect } from 'react'

import { useAutomationStore } from '../../state/stw-operations/automation'

import { toast } from '../../lib/notifications'

let audioContext: AudioContext | null = null

/**
 * Short beep, so you know the shortcut ran while in game (Windows hides
 * notifications over full screen games): two rising notes = OK, one low
 * note = failed.
 */
function playBeep(ok: boolean) {
  try {
    audioContext ??= new AudioContext()

    const notes = ok ? [880, 1320] : [220]
    const start = audioContext.currentTime

    notes.forEach((frequency, index) => {
      const context = audioContext as AudioContext
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      const at = start + index * 0.09
      const length = ok ? 0.08 : 0.25

      oscillator.type = ok ? 'sine' : 'square'
      oscillator.frequency.value = frequency
      gain.gain.setValueAtTime(0.0001, at)
      gain.gain.exponentialRampToValueAtTime(ok ? 0.25 : 0.12, at + 0.01)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
      oscillator.connect(gain).connect(context.destination)
      oscillator.start(at)
      oscillator.stop(at + length + 0.02)
    })
  } catch {
    //
  }
}

/**
 * Shows a toast in the launcher every time a keyboard binding runs
 * (Advanced Mode > Keyboard Binding), also when the Windows
 * notification is off, and plays a beep if turned on.
 */
export function KeyboardBindingsListener() {
  const updateAccountAction = useAutomationStore(
    (state) => state.updateAccountAction,
  )

  useEffect(() => {
    const listener = window.electronAPI.onKeyboardBindingFired(
      async (data) => {
        if (data.sound) {
          playBeep(data.ok)
        }

        if (data.autoKick) {
          Object.entries(data.autoKick).forEach(([accountId, value]) => {
            try {
              updateAccountAction('kick', { accountId, value })
            } catch {
              //
            }
          })
        }

        if (data.ok) {
          toast.success(data.message)
        } else {
          toast.error(data.message)
        }
      },
    )

    return () => {
      listener.removeListener()
    }
  }, [])

  return null
}
