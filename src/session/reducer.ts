/**
 * Session slice: connection status and the samples recorded in this page session
 * (time rule and gap rule in types.ts).
 */
import { produce } from 'immer';
import actionCreatorFactory from 'typescript-fsa';
import { reducerWithInitialState } from 'typescript-fsa-reducers';
import { ConnectionStatus, MeterKind, Sample, SessionState } from './types';

const create = actionCreatorFactory('SESSION');

/** Status change. `at` = Date.now() of the change (kept explicit for tests). */
export const statusChanged = create<{ status: ConnectionStatus; at: number }>('STATUS_CHANGED');
/** Device chosen in the picker. */
export const deviceSelected = create<{ name: string }>('DEVICE_SELECTED');
/** A meter report converted to a Sample (without `t`); `at` = Date.now() at arrival. */
export const reportReceived = create<{ kind: MeterKind; sample: Omit<Sample, 't'>; at: number }>('REPORT_RECEIVED');

export const initialSessionState = (): SessionState => ({
  status: typeof navigator !== 'undefined' && navigator.bluetooth ? 'idle' : 'unsupported',
  samples: [],
});

const GAP_AFTER_MS = 1300;

/** Allowed status changes (transition table in types.ts); 'live' is entered by a report only. */
const ALLOWED: Record<ConnectionStatus, ConnectionStatus[]> = {
  unsupported: [],
  idle: ['picking'],
  cancelled: ['picking'],
  failed: ['picking'],
  lost: ['picking'],
  picking: ['waiting', 'cancelled', 'failed'],
  waiting: ['failed', 'lost', 'idle'],
  live: ['lost', 'idle'],
};

export const sessionReducer = reducerWithInitialState<SessionState>(initialSessionState())
  .case(statusChanged, (state, { status, at }) =>
    produce(state, (draft) => {
      if (!ALLOWED[draft.status].includes(status)) return;
      if (draft.status === 'live' && status !== 'live') draft.leftLiveAt = at;
      draft.status = status;
    }),
  )
  .case(deviceSelected, (state, { name }) =>
    produce(state, (draft) => {
      if (draft.status !== 'picking') return;
      draft.deviceName = name;
    }),
  )
  .case(reportReceived, (state, { kind, sample, at }) =>
    produce(state, (draft) => {
      if (draft.status !== 'waiting' && draft.status !== 'live') return;
      if (draft.meterKind !== undefined && draft.meterKind !== kind) {
        draft.samples = [];
        draft.startedAt = undefined;
      }
      draft.meterKind = kind;
      const last = draft.samples[draft.samples.length - 1];
      if (!last || draft.startedAt === undefined) {
        draft.startedAt = at;
        draft.samples.push({ ...sample, t: 0 });
      } else {
        let previousT = last.t;
        const resumed = draft.status !== 'live' && draft.leftLiveAt !== undefined && at - draft.leftLiveAt > GAP_AFTER_MS;
        if (resumed) {
          previousT += 1;
          draft.samples.push({ t: previousT, v: null, a: null, w: null, wh: null, ...(kind === 'ac' ? {} : { ah: null }) });
        }
        const t = Math.max(previousT + 1, Math.round((at - draft.startedAt) / 1000));
        draft.samples.push({ ...sample, t });
      }
      draft.status = 'live';
    }),
  );
