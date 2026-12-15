import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../comune/tema.css'
import './tv.css'
import { ProviderSessione } from '../comune/sessione'
import Tv from './Tv'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ProviderSessione>
      <Tv />
    </ProviderSessione>
  </StrictMode>,
)
