import React, { useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { AppDispatch } from '../../configureStore';
import { CommandSet } from '../../service/atorch-packet';
import { sendMeterCommand } from '../../session/actions';
import { TOAST } from '../../session/copy';
import { selectLatest, selectMeterKind, selectStatus } from '../../session/selectors';
import { HAS_SETTINGS } from '../../session/types';
import { TYPE_CODE } from './meter';

interface Props {
  announce: (message: string) => void;
}

export const Settings: React.FC<Props> = ({ announce }) => {
  const dispatch = useDispatch<AppDispatch>();
  const status = useSelector(selectStatus);
  const kind = useSelector(selectMeterKind);
  // Primitives only: the page must not re-render with every new sample.
  const reportedPrice = useSelector((state: Parameters<typeof selectLatest>[0]) => selectLatest(state)?.price ?? null);
  const reportedBacklight = useSelector((state: Parameters<typeof selectLatest>[0]) => selectLatest(state)?.backlight ?? null);
  const settings = kind !== undefined && HAS_SETTINGS[kind];
  const live = status === 'live';
  const disabled = !live || !settings;
  // null = not edited yet: show the meter's value (AC and DC only; USB stays empty). AtorchConsole keys this
  // component by meter kind, so edits never leak between kinds.
  const [priceEdit, setPriceEdit] = useState<string | null>(null);
  const [backlightEdit, setBacklightEdit] = useState<string | null>(null);
  const price = priceEdit ?? (settings && reportedPrice != null ? reportedPrice.toFixed(2) : '');
  const backlight = backlightEdit ?? (settings && reportedBacklight != null ? String(reportedBacklight) : '');
  const priceRef = useRef<HTMLInputElement>(null);
  const backlightRef = useRef<HTMLInputElement>(null);

  const submit = (ref: React.RefObject<HTMLInputElement | null>, build: (value: number, type: number) => Buffer, okMessage: string) => (event: React.FormEvent) => {
    event.preventDefault();
    const input = ref.current;
    if (!live || !kind || !settings || !input || !input.reportValidity()) return;
    dispatch(sendMeterCommand(build(input.valueAsNumber, TYPE_CODE[kind]))).then(
      () => announce(okMessage),
      () => announce(TOAST.failed),
    );
  };

  const note = !kind
    ? 'Available on AC and DC meters.'
    : !settings
      ? 'Unavailable on this USB meter.'
      : live
        ? 'Use the same currency as the meter.'
        : 'Reconnect to change settings.';

  return (
    <section className='panel settings' id='settings' aria-labelledby='settings-title'>
      <div className='side-head'>
        <h2 id='settings-title'>AC / DC settings</h2>
        <p id='settings-note'>{note}</p>
      </div>
      <div className='actions'>
        <form className='setting' id='price-form' onSubmit={submit(priceRef, (value, type) => CommandSet.setPrice(type, Math.round(value * 100)), TOAST.price)}>
          <label htmlFor='price'>Price / kWh</label>
          <div className='input-row'>
            <input
              ref={priceRef}
              type='number'
              id='price'
              placeholder='—'
              min='0.01'
              step='0.01'
              required
              disabled={disabled}
              value={price}
              onChange={(e) => setPriceEdit(e.target.value)}
            />
            <button type='submit' disabled={disabled}>
              Set price
            </button>
          </div>
        </form>
        <form className='setting' id='backlight-form' onSubmit={submit(backlightRef, (value, type) => CommandSet.setBacklightTime(type, value), TOAST.backlight)}>
          <label htmlFor='backlight'>Backlight time (s)</label>
          <div className='input-row'>
            <input
              ref={backlightRef}
              type='number'
              id='backlight'
              placeholder='—'
              min='0'
              max='60'
              step='1'
              required
              aria-describedby='backlight-range'
              disabled={disabled}
              value={backlight}
              onChange={(e) => setBacklightEdit(e.target.value)}
            />
            <button type='submit' disabled={disabled}>
              Set backlight
            </button>
          </div>
          <p className='side-note' id='backlight-range'>
            0 s: always off · 60 s: always on
          </p>
        </form>
      </div>
    </section>
  );
};
