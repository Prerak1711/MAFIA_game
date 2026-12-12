import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { AppErrorBoundary, FirebaseProvider } from './components/FirebaseProvider';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <FirebaseProvider>
        <App />
      </FirebaseProvider>
    </AppErrorBoundary>
  </React.StrictMode>
);
