/**
 * `window.__atorchHistory` (test build only): lets the performance script load a long session and
 * append samples through the real reducer, as a meter report would.
 */
import { AnyAction, Store } from 'redux';
import { reportReceived } from '../session/reducer';
import { sessionLoaded } from './store';
import { WithSession } from '../session/selectors';
import { MeterKind, Sample } from '../session/types';

export interface HistoryTestHook {
  /** Replace the session with `count` live samples (t = 0…count-1). */
  load(count: number, kind?: MeterKind): void;
  /** Append one report one second after the last sample. */
  append(): void;
}

declare global {
  interface Window {
    __atorchHistory?: HistoryTestHook;
  }
}

const reading = (t: number, kind: MeterKind): Omit<Sample, 't'> => {
  const v = kind === 'ac' ? 230 + (t % 7) * 0.1 : 5.07 + ((t % 62) - 31) * 0.001;
  const a = 0.07 + (t % 57) * 0.001;
  const w = Number((v * a).toFixed(2));
  return { v: Number(v.toFixed(2)), a: Number(a.toFixed(2)), w, wh: t * 0.0001, ...(kind === 'ac' ? {} : { ah: t * 0.00002 }), temp: 29 };
};

export function installHistoryHook(store: Store<WithSession, AnyAction>): void {
  window.__atorchHistory = {
    load(count, kind = 'usb') {
      const startedAt = Date.now() - count * 1000;
      const samples = Array.from({ length: count }, (_, t) => ({ ...reading(t, kind), t }));
      store.dispatch(sessionLoaded({ status: 'live', samples, meterKind: kind, deviceName: 'Test meter', startedAt }));
    },
    append() {
      const { samples, startedAt = Date.now(), meterKind = 'usb' } = store.getState().session;
      const t = samples.length ? samples[samples.length - 1].t + 1 : 0;
      store.dispatch(reportReceived({ kind: meterKind, sample: reading(t, meterKind), at: startedAt + t * 1000 }));
    },
  };
}
