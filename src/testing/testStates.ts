/**
 * Deterministic session states for visual tests and performance measurement (test build only).
 *
 * `?state=<status>&meter=<usb|ac|dc>` starts the console in that connection state with the fixture
 * samples of fixtures.ts instead of a meter; `values=max` uses samples near the largest values the
 * meter kind shows.
 * Without `state` the test build behaves like the production build.
 */
import { FIXTURE_DEVICE_NAME, fixtureMaxSamples, fixtureSamples } from './fixtures';
import { ConnectionStatus, MeterKind, SessionState } from '../session/types';

const STATUSES: ConnectionStatus[] = ['unsupported', 'idle', 'picking', 'cancelled', 'waiting', 'live', 'lost', 'failed'];
const KINDS: MeterKind[] = ['usb', 'ac', 'dc'];

export function testStateFromSearch(search: string): SessionState | undefined {
  const params = new URLSearchParams(search);
  const state = params.get('state');
  if (state === null) return undefined;
  const status = (STATUSES as string[]).includes(state) ? (state as ConnectionStatus) : 'live';
  const kind = (KINDS as string[]).includes(params.get('meter') ?? '') ? (params.get('meter') as MeterKind) : 'usb';
  // Only 'live' and 'lost' have recorded samples; 'waiting' knows the device name only.
  const withRows = status === 'live' || status === 'lost';
  return {
    status,
    samples: withRows ? (params.get('values') === 'max' ? fixtureMaxSamples(kind) : fixtureSamples(kind)) : [],
    meterKind: withRows ? kind : undefined,
    deviceName: withRows || status === 'waiting' ? FIXTURE_DEVICE_NAME[kind] : undefined,
    startedAt: withRows ? Date.now() - 240_000 : undefined,
    leftLiveAt: status === 'lost' ? Date.now() : undefined,
  };
}
