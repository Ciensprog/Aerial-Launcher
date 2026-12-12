import type {
  KeyboardBindingsConfig,
  KeyboardBindingsState,
} from '../core/keyboard-bindings'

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
