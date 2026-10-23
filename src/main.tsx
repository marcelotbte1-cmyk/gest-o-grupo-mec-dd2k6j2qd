/* Main entry point for the application - renders the root React component */
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './main.css'

// Desregistra qualquer Service Worker residual que possa ter sido registrado no navegador
// e limpa caches da Cache API para garantir que o bundle sempre seja carregado da rede
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then((registrations) => {
      for (const registration of registrations) {
        registration.unregister().catch(() => {
          // silencioso
        })
      }
    })
    .catch(() => {
      // silencioso
    })
}

// @skip-protected: Do not remove. Required for React rendering.
createRoot(document.getElementById('root')!).render(<App />)
