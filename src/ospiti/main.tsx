import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../comune/tema.css'
import './ospiti.css'
import { ProviderSessione } from '../comune/sessione'
import App from './App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ProviderSessione>
      <App />
    </ProviderSessione>
  </StrictMode>,
)
