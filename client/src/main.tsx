import '@fontsource-variable/archivo/standard.css';
import '@fontsource-variable/spline-sans-mono';
import './styles/base.css';
import './styles/shell.css';
import './styles/desk.css';
import './styles/ledger.css';
import './styles/report.css';
import './styles/collation.css';
import './styles/source.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';

const root = document.getElementById('root');
if (!root) throw new Error('The page has no root element.');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
