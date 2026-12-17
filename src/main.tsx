import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './app/App';

// Clear legacy localStorage tokens when using per-tab sessionStorage.
try {
  localStorage.removeItem('accoffice_token');
  localStorage.removeItem('accoffice_refresh_token');
} catch { /* Browser storage may be restricted. */ }

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
