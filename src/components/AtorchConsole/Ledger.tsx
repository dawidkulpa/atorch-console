import React from 'react';
import { useSelector } from 'react-redux';
import { LEDGER, display } from '../../session/format';
import { selectLatest, selectMeterKind, selectStatus } from '../../session/selectors';

export const Ledger: React.FC = () => {
  const latest = useSelector(selectLatest);
  const kind = useSelector(selectMeterKind);
  const status = useSelector(selectStatus);
  const source = !kind ? 'Details appear with the first report.' : status === 'live' ? 'Reported by the meter' : 'Last readings received';
  return (
    <section className='panel device-readings' aria-labelledby='meter-title'>
      <div className='side-head'>
        <h2 id='meter-title'>Meter readings</h2>
        <p id='meter-source'>{source}</p>
      </div>
      <dl className='ledger' id='meter-ledger'>
        {(kind ? LEDGER[kind] : []).map(([name, key]) => (
          <div key={key}>
            <dt>{name}</dt>
            <dd data-read={key}>{display(latest, key)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
};
