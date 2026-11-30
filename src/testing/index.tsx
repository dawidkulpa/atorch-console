/**
 * Entry point of the test build (`npm run build:test`, used by Playwright and `npm run perf`).
 * The production entry (src/index.tsx) never imports this directory.
 */
import { mountApp } from '../app';
import { installHistoryHook } from './historyHook';
import { configureTestStore, sessionLoaded } from './store';
import { testStateFromSearch } from './testStates';

const store = configureTestStore();
const session = testStateFromSearch(window.location.search);
if (session) store.dispatch(sessionLoaded(session));
installHistoryHook(store);
mountApp(store);
