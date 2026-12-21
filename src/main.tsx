import React from 'react';
import ReactDOM from 'react-dom/client';
import { STAGING_SUBMISSIONS, prepareStagingFirebase } from '@/config/firebase.config';
import App from '@/App';
import '@/index.css';

const root = ReactDOM.createRoot(document.getElementById('root')!);
const render = () => root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

if (STAGING_SUBMISSIONS) {
  void prepareStagingFirebase(window.location.origin).then(render, () => {
    root.render(<p role="alert">Staging Firebase configuration is unavailable for this origin.</p>);
  });
} else {
  render();
}
