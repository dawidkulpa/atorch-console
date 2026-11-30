import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { Icon, IconSprite } from '../Icons';
import { selectMeterKind } from '../../session/selectors';
import { Controls } from './Controls';
import { PageHead } from './Header';
import { History } from './History';
import { Ledger } from './Ledger';
import { Notice } from './Notice';
import { Readouts } from './Readouts';
import { Settings } from './Settings';

const TOAST_MS = 3000;

const MemoPageHead = React.memo(PageHead);
const MemoNotice = React.memo(Notice);
const MemoReadouts = React.memo(Readouts);
const MemoHistory = React.memo(History);
const MemoLedger = React.memo(Ledger);
const MemoControls = React.memo(Controls);
const MemoSettings = React.memo(Settings);

export const AtorchConsole: React.FC = () => {
  const kind = useSelector(selectMeterKind);
  const [toast, setToast] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const announce = useCallback((message: string) => {
    clearTimeout(timerRef.current);
    setToast(message);
    timerRef.current = setTimeout(() => setToast(null), TOAST_MS);
  }, []);
  useEffect(() => () => clearTimeout(timerRef.current), []);

  return (
    <>
      <IconSprite />
      <header className='topbar'>
        <div className='shell topbar-inner'>
          <div className='brand'>
            <span className='brand-mark'>
              <Icon name='signal' />
            </span>
            Atorch Console
          </div>
        </div>
      </header>
      <main className='shell'>
        <MemoPageHead />
        <MemoNotice />
        <div className='workspace'>
          <div className='measurements'>
            <MemoReadouts />
            <MemoHistory />
          </div>
          <aside className='side' aria-label='Meter details and controls'>
            <MemoLedger />
            <MemoControls announce={announce} />
            <MemoSettings key={kind ?? 'none'} announce={announce} />
          </aside>
        </div>
      </main>
      <div className='toast' id='toast' role='status' hidden={toast === null}>
        {toast ?? ''}
      </div>
    </>
  );
};
