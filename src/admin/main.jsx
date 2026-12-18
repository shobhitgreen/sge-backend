import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { App } from './App.jsx';
import { ToastViewport } from './components/ui/toast-viewport.jsx';
import { adminCache } from './lib/admin-cache.js';
import './styles.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <QueryClientProvider client={adminCache}><App /><ToastViewport /></QueryClientProvider>
  </StrictMode>,
);
