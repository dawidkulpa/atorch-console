import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { AppDispatch } from '../../configureStore';
import { Icon } from '../Icons';
import { cancelPicking, connectMeter, disconnectMeter } from '../../session/actions';
import { STATUS_COPY } from '../../session/copy';
import { KIND_LABEL } from '../../session/format';
import { selectDeviceName, selectHeading, selectMeterKind, selectStatus } from '../../session/selectors';
import { ConnectionStatus } from '../../session/types';

const NOT_PRIMARY: ConnectionStatus[] = ['live', 'waiting', 'unsupported', 'picking'];

export const PageHead: React.FC = () => {
  const dispatch = useDispatch<AppDispatch>();
  const status = useSelector(selectStatus);
  const kind = useSelector(selectMeterKind);
  const deviceName = useSelector(selectDeviceName);
  const heading = useSelector(selectHeading);
  const copy = STATUS_COPY[status];

  const showType = kind !== undefined && status !== 'waiting' && status !== 'picking';
  const showName = showType || status === 'waiting';
  const namePrefix = status === 'live' || status === 'waiting' ? '' : 'Last meter: ';

  const onAction = () => {
    if (status === 'live' || status === 'waiting') void dispatch(disconnectMeter());
    else if (status === 'picking') dispatch(cancelPicking());
    else void dispatch(connectMeter());
  };

  return (
    <div className='page-head'>
      <div>
        <h1>{heading}</h1>
        <p className='subtitle' id='meter-identity' hidden={!showName}>
          <strong id='meter-name'>{showName ? `${namePrefix}${deviceName ?? ''}` : ''}</strong>
          <span id='meter-separator' className='sep' aria-hidden='true' hidden={!showType}>
            /
          </span>
          <span id='meter-type' hidden={!showType}>
            {showType ? KIND_LABEL[kind] : ''}
          </span>
        </p>
      </div>
      <div className='connection'>
        <span className='status' id='status' data-tone={copy.tone} role='status'>
          {copy.pill}
        </span>
        <button
          type='button'
          id='connect'
          className={NOT_PRIMARY.includes(status) ? undefined : 'primary'}
          disabled={status === 'unsupported'}
          onClick={onAction}
        >
          <Icon name='bluetooth' />
          <span>{copy.action}</span>
        </button>
      </div>
    </div>
  );
};
