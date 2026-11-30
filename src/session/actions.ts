/**
 * Session thunks: Web Bluetooth via AtorchService, transition table in types.ts.
 * Each connect attempt has a token; results of a superseded or cancelled attempt are ignored.
 */
import { AnyAction } from 'redux';
import { ThunkAction, ThunkDispatch } from 'redux-thunk';
import { isMeterPacket } from '../service/atorch-packet';
import { AtorchService } from '../service/atorch-service';
import { packetToSample } from './recorder';
import { deviceSelected, reportReceived, statusChanged } from './reducer';
import { WithSession } from './selectors';
import { ConnectionStatus } from './types';

type Thunk<R = void> = ThunkAction<R, WithSession, unknown, AnyAction>;
type Dispatch = ThunkDispatch<WithSession, unknown, AnyAction>;

interface Connection {
  attempt: number;
  service: AtorchService;
  /** Set once the connection ended (user disconnect, failure or loss): later events are ignored. */
  closed: boolean;
}

let attempt = 0;
let connection: Connection | undefined;

const STARTABLE: ConnectionStatus[] = ['idle', 'cancelled', 'failed', 'lost'];
const setStatus = (dispatch: Dispatch, status: ConnectionStatus) => dispatch(statusChanged({ status, at: Date.now() }));
const errorName = (error: unknown) => (error instanceof Object && 'name' in error ? (error as { name: unknown }).name : undefined);

/** idle|cancelled|failed|lost -> picking -> waiting -> live (or cancelled/failed). Resolves when the attempt settles (connected and waiting, cancelled or failed). */
export const connectMeter = (): Thunk<Promise<void>> => async (dispatch, getState) => {
  if (!STARTABLE.includes(getState().session.status)) return;
  const id = ++attempt;
  setStatus(dispatch, 'picking');

  let service: AtorchService;
  try {
    service = await AtorchService.requestDevice();
  } catch (error) {
    if (id === attempt) setStatus(dispatch, errorName(error) === 'NotFoundError' ? 'cancelled' : 'failed');
    return;
  }
  if (id !== attempt) {
    await service.disconnect();
    return;
  }

  const current: Connection = { attempt: id, service, closed: false };
  connection = current;
  dispatch(deviceSelected({ name: service.deviceName ?? 'Atorch meter' }));
  setStatus(dispatch, 'waiting');

  service.on('packet', (packet) => {
    if (current.closed || !isMeterPacket(packet)) return;
    dispatch(reportReceived({ ...packetToSample(packet), at: Date.now() }));
  });
  service.on('disconnected', () => {
    if (current.closed) return;
    release(current);
    setStatus(dispatch, 'lost');
  });

  try {
    await service.connect();
  } catch {
    if (current.closed) return;
    release(current);
    setStatus(dispatch, 'failed');
  }
};

/** Marks the connection ended and releases its service (GATT and every listener it added). */
function release(current: Connection) {
  current.closed = true;
  if (connection === current) connection = undefined;
  void current.service.disconnect();
}

/** waiting|live -> idle; samples kept. */
export const disconnectMeter = (): Thunk<Promise<void>> => async (dispatch, getState) => {
  const status = getState().session.status;
  if ((status !== 'waiting' && status !== 'live') || !connection) return;
  const current = connection;
  current.closed = true;
  connection = undefined;
  setStatus(dispatch, 'idle');
  await current.service.disconnect();
};

/** picking -> cancelled; a later picker result of that attempt is ignored. */
export const cancelPicking = (): Thunk => (dispatch, getState) => {
  if (getState().session.status !== 'picking') return;
  attempt++;
  setStatus(dispatch, 'cancelled');
};

/** Resolves when the GATT write succeeded; rejects otherwise or when not live. */
export const sendMeterCommand =
  (block: Buffer): Thunk<Promise<void>> =>
  async (_dispatch, getState) => {
    if (getState().session.status !== 'live' || !connection || connection.closed) throw new Error('Meter is not connected');
    await connection.service.sendCommand(block);
  };
