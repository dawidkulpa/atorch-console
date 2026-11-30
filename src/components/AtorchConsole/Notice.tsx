import React from 'react';
import { useSelector } from 'react-redux';
import { Icon } from '../Icons';
import { LOST_EMPTY_BODY, STATUS_COPY } from '../../session/copy';
import { selectHasSamples, selectStatus } from '../../session/selectors';

export const Notice: React.FC = () => {
  const status = useSelector(selectStatus);
  const hasSamples = useSelector(selectHasSamples);
  const { title, body } = STATUS_COPY[status];
  const text = status === 'lost' && !hasSamples ? LOST_EMPTY_BODY : body;
  return (
    <div className='notice' id='notice' hidden={!title}>
      <Icon name='info' />
      <div>
        <strong id='notice-title'>{title ?? ''}</strong>
        <p id='notice-copy'>{text ?? ''}</p>
      </div>
    </div>
  );
};
