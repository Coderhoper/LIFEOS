import { createContext, useContext } from 'react'

export type InstallChoice = { outcome: 'accepted' | 'dismissed'; platform: string }
export type PwaInstallContextValue = {
  canInstall: boolean
  isInstalled: boolean
  promptInstall: () => Promise<InstallChoice | null>
}

export const PwaInstallContext = createContext<PwaInstallContextValue | null>(null)

export function usePwaInstall() {
  const context = useContext(PwaInstallContext)
  if (!context) throw new Error('usePwaInstall must be used within PwaInstallProvider')
  return context
}
