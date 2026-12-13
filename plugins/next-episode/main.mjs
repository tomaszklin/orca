import { activateDivide, deactivateDivide } from './src/divide.mjs'

export default async function activate(orca) {
  await activateDivide(orca)
}

export function deactivate() {
  deactivateDivide()
}
