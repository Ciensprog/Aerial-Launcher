import { useEffect } from 'react'

import { toast } from '../../lib/notifications'

/**
 * Shows a toast in the launcher every time a keyboard binding runs
 * (Advanced Mode > Keyboard Binding), also when the Windows
 * notification is off.
 */
export function KeyboardBindingsListener() {
  useEffect(() => {
    const listener = window.electronAPI.onKeyboardBindingFired(
      async (data) => {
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
