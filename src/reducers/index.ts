import { combineReducers } from 'redux';

import { sessionReducer } from '../session/reducer';
import { SessionState } from '../session/types';

export interface RootState {
  session: SessionState;
}

export const createRootReducer = () =>
  combineReducers({
    session: sessionReducer,
  });
