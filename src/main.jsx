import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import { watchFetch } from './utils/away'
import { watchPresses } from './utils/lastPress'
import { watchUse } from './utils/lastUse'
import { dropOldDraft } from './utils/oldDraft'
import './index.css'

// Catch unhandled promise rejections globally
window.addEventListener('unhandledrejection', (event) => {
  console.error('Unhandled promise rejection:', event.reason)
})

dropOldDraft();
watchUse(window);
watchPresses(window);
watchFetch(window);

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
