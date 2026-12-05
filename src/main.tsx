import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter } from 'react-router-dom'
import { Capacitor } from '@capacitor/core'
import { registerSW } from 'virtual:pwa-register'
import { AuthProvider } from './auth/AuthProvider'
import { PwaInstallProvider } from './pwa/PwaInstallProvider'
import './index.css'
import './stage2.css'
import './pwa-mobile.css'
import './stage3.css'
import './stage6.css'
import './stage7.css'
import './stage8.css'
import './design-system.css'
import './landing.css'
import './lifeos-redesign.css'
import './atlas-wallet-ui.css'
import App from './App'

if (!Capacitor.isNativePlatform()) registerSW({ immediate: true })

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <PwaInstallProvider>
          <AuthProvider><App /></AuthProvider>
        </PwaInstallProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
