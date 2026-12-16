import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './app/App';

// Clear tokens left by the pre-session scaffold.
try { localStorage.removeItem('accoffice_token'); } catch { /* Browser storage may be restricted. */ }
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
