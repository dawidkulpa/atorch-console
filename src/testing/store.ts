/**
 * Store of the test build: the production reducer plus `sessionLoaded`, which replaces the whole
 * session slice, so the test build can start in a given state and the performance script can load a
 * long session. The production store (src/configureStore.ts) has no such action.
 */
import { applyMiddleware, legacy_createStore as createStore } from 'redux';
import { thunk } from 'redux-thunk';
import actionCreatorFactory, { isType } from 'typescript-fsa';
import { createRootReducer } from '../reducers';
import { SessionState } from '../session/types';

export const sessionLoaded = actionCreatorFactory('TEST')<SessionState>('SESSION_LOADED');

const rootReducer = createRootReducer();

export const testReducer: typeof rootReducer = (state, action) =>
  isType(action, sessionLoaded) ? { ...rootReducer(state, action), session: action.payload } : rootReducer(state, action);

export const configureTestStore = () => createStore(testReducer, applyMiddleware(thunk));
