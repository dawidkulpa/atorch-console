/** Session selectors; components read the session slice only through these. */
import { ConnectionStatus, MeterKind, Sample, SessionState } from './types';

export interface WithSession {
  session: SessionState;
}

const isGap = (s: Sample) => s.v === null && s.a === null && s.w === null;

export const selectStatus = (state: WithSession): ConnectionStatus => state.session.status;
/** Whole history. Only the History component may subscribe to this (it changes every second). */
export const selectSamples = (state: WithSession): Sample[] => state.session.samples;
/** Last non-gap sample. */
export const selectLatest = (state: WithSession): Sample | undefined => {
  const { samples } = state.session;
  for (let i = samples.length - 1; i >= 0; i--) if (!isGap(samples[i])) return samples[i];
  return undefined;
};
export const selectMeterKind = (state: WithSession): MeterKind | undefined => state.session.meterKind;
export const selectDeviceName = (state: WithSession): string | undefined => state.session.deviceName;
export const selectHasSamples = (state: WithSession): boolean => state.session.samples.length > 0;
/** Page heading. */
export const selectHeading = (state: WithSession): 'Live measurements' | 'Last measurements' | 'Measurements' => {
  const { status, samples } = state.session;
  if (status === 'live') return 'Live measurements';
  return samples.length ? 'Last measurements' : 'Measurements';
};
