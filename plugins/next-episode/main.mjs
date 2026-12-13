import { activateEditorControl, deactivateEditorControl } from './src/editor-control.mjs'

export default async function activate(orca) {
  await activateEditorControl(orca)
}

export function deactivate() {
  deactivateEditorControl()
}
