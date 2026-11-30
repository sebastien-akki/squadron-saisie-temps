import './bridge'
import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { lang } from '@shared/i18n'
import './styles.css'

document.documentElement.lang = lang

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
