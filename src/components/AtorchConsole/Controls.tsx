import React, { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { AppDispatch } from '../../configureStore';
import { CommandSet } from '../../service/atorch-packet';
import { sendMeterCommand } from '../../session/actions';
import { COMMAND_NOTE, TOAST } from '../../session/copy';
import { selectMeterKind, selectStatus } from '../../session/selectors';
import { RESETS } from '../../session/types';
import { RESET_BUTTONS, RESET_LABEL, ResetKey, TYPE_CODE } from './meter';

interface Props {
  announce: (message: string) => void;
}

const DEVICE_BUTTONS = [
  { name: 'Setup', text: 'Setup', aria: undefined },
  { name: 'Enter', text: 'Enter', aria: undefined },
  { name: 'Plus', text: '+', aria: 'Press plus on meter' },
  { name: 'Minus', text: '−', aria: 'Press minus on meter' },
] as const;

export const Controls: React.FC<Props> = ({ announce }) => {
  const dispatch = useDispatch<AppDispatch>();
  const status = useSelector(selectStatus);
  const kind = useSelector(selectMeterKind);
  const live = status === 'live';
  const [pending, setPending] = useState<ResetKey | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (pending && dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal();
  }, [pending]);

  // The dialog must not outlive the live state.
  useEffect(() => {
    if (!live && dialogRef.current?.open) dialogRef.current.close();
  }, [live]);

  const send = (block: Buffer, okMessage: string) => {
    dispatch(sendMeterCommand(block)).then(
      () => announce(okMessage),
      () => announce(TOAST.failed),
    );
  };

  const press = (name: (typeof DEVICE_BUTTONS)[number]['name']) => {
    if (!kind) return;
    const type = TYPE_CODE[kind];
    const block =
      name === 'Setup' ? CommandSet.setup(type) : name === 'Enter' ? CommandSet.enter(type) : name === 'Plus' ? CommandSet.setPlus(type) : CommandSet.setMinus(type);
    send(block, TOAST.pressed(name));
  };

  const allowed = (key: ResetKey) => live && kind !== undefined && RESETS[kind].includes(key);

  const askReset = (key: ResetKey) => {
    if (allowed(key)) setPending(key);
  };

  const confirmReset = () => {
    const key = pending;
    dialogRef.current?.close();
    if (!key || !kind || !allowed(key)) return;
    const type = TYPE_CODE[kind];
    const block =
      key === 'ah' ? CommandSet.resetAh(type) : key === 'wh' ? CommandSet.resetWh(type) : key === 'duration' ? CommandSet.resetDuration(type) : CommandSet.resetAll(type);
    send(block, TOAST.reset(RESET_LABEL[key]));
  };

  const label = pending ? RESET_LABEL[pending] : '';
  const counters = kind === 'ac' ? 'energy and the meter timer' : 'capacity, energy, and the meter timer';
  const note = !live ? COMMAND_NOTE.notLive : kind === 'usb' ? COMMAND_NOTE.usb : COMMAND_NOTE.acdc;

  return (
    <>
      <section className='panel' aria-labelledby='controls-title'>
        <div className='side-head'>
          <h2 id='controls-title'>Meter controls</h2>
        </div>
        <div className='actions'>
          <p className='action-label'>Device buttons</p>
          <div className='device-buttons'>
            {DEVICE_BUTTONS.map((b) => (
              <button type='button' key={b.name} data-command={b.name} aria-label={b.aria} disabled={!live} onClick={() => press(b.name)}>
                {b.text}
              </button>
            ))}
          </div>
          <div className='reset-group'>
            <p className='action-label'>Reset counters</p>
            <div className='resets'>
              {RESET_BUTTONS.map((b) => (
                <button type='button' key={b.key} data-reset={b.key} aria-label={b.aria} disabled={!allowed(b.key)} onClick={() => askReset(b.key)}>
                  {b.text}
                </button>
              ))}
            </div>
          </div>
          <p className='side-note' id='command-note'>
            {note}
          </p>
        </div>
      </section>
      <dialog ref={dialogRef} id='reset-dialog' aria-labelledby='reset-title' aria-describedby='reset-copy' onClose={() => setPending(null)}>
        <h2 id='reset-title'>{pending ? `Reset ${label}?` : 'Reset counter?'}</h2>
        <p id='reset-copy'>
          {pending === 'all'
            ? `This sets ${counters} to zero. Recorded samples and meter settings are kept.`
            : pending
              ? `This sets the ${label} to zero. Samples already recorded in this session are kept.`
              : ''}
        </p>
        <div className='dialog-actions'>
          <button id='cancel-reset' type='button' onClick={() => dialogRef.current?.close()}>
            Cancel
          </button>
          <button className='primary' id='confirm-reset' type='button' onClick={confirmReset}>
            {pending === 'all' ? 'Reset all' : pending ? `Reset ${label}` : 'Reset counter'}
          </button>
        </div>
      </dialog>
    </>
  );
};
