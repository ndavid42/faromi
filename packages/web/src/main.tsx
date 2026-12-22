import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ErrorBoundary, installErrorReporting } from './errors';
import { installPwa } from './pwa';
import { installWoodGrain } from './woodGrain';
import './styles.css';
import { startAnalytics } from './analytics';

installErrorReporting();
installPwa();
installWoodGrain();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
startAnalytics();
