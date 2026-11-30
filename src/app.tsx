import './styles/app.css';

import React from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';

import { AppStore } from './configureStore';
import { AtorchConsole } from './components/AtorchConsole';

/** Renders the console into a new #root element. */
export function mountApp(store: AppStore) {
  const container = document.createElement('div');
  container.id = 'root';
  document.body.appendChild(container);

  createRoot(container).render(
    <Provider store={store}>
      <AtorchConsole />
    </Provider>,
  );
}
