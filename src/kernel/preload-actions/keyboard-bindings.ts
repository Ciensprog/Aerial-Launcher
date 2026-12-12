import type {
  KeyboardBindingsConfig,
  KeyboardBindingsState,
} from '../core/keyboard-bindings'

import type { IpcRendererEvent } from 'electron'

import { ipcRenderer } from 'electron'

export function keyboardBindingsGet(): Promise<KeyboardBindingsState> {
  return ipcRenderer.invoke('keyboard-bindings:get')
}

export function keyboardBindingsSave(
  config: KeyboardBindingsConfig,
): Promise<KeyboardBindingsState> {
  return ipcRenderer.invoke('keyboard-bindings:save', config)
}

export function keyboardBindingsPause(paused: boolean): Promise<void> {
  return ipcRenderer.invoke('keyboard-bindings:pause', paused)
}

export function keyboardBindingsTest(id: string): Promise<KeyboardBindingsState> {
  return ipcRenderer.invoke('keyboard-bindings:test', id)
}

export function onKeyboardBindingFired(
  callback: (data: { id: string; ok: boolean; message: string }) => Promise<void>,
) {
  const customCallback = (
    _: IpcRendererEvent,
    data: { id: string; ok: boolean; message: string },
  ) => {
    callback(data).catch(() => {})
  }
  const rendererInstance = ipcRenderer.on(
    'keyboard-bindings:fired',
    customCallback,
  )

  return {
    removeListener: () =>
      rendererInstance.removeListener('keyboard-bindings:fired', customCallback),
  }
}
