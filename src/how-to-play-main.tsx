import React from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import './howToPlay/howToPlay.css';
import { HowToPlayPage } from './howToPlay/components/HowToPlayPage';

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <React.StrictMode>
      <HowToPlayPage />
    </React.StrictMode>
  );
}
