/** SVG icon sprite. Render <IconSprite /> once; use <Icon name="download" />. */
import React from 'react';

export type IconName = 'signal' | 'chevron' | 'bluetooth' | 'download' | 'info' | 'external';

export const IconSprite: React.FC = () => (
  <svg xmlns='http://www.w3.org/2000/svg' className='sr-only' aria-hidden='true'>
    <symbol id='i-signal' viewBox='0 0 24 24'><path d='M2.5 12h5l2.3-5 4.1 10 2.5-5h5.1' /></symbol>
    <symbol id='i-chevron' viewBox='0 0 24 24'><path d='m6 9 6 6 6-6' /></symbol>
    <symbol id='i-bluetooth' viewBox='0 0 24 24'><path d='m7 7 10 10-5 4V3l5 4L7 17' /></symbol>
    <symbol id='i-download' viewBox='0 0 24 24'><path d='M12 3v11m-4-4 4 4 4-4M5 15v5h14v-5' /></symbol>
    <symbol id='i-info' viewBox='0 0 24 24'><circle cx='12' cy='12' r='9' /><path d='M12 11v5m0-8h.01' /></symbol>
    <symbol id='i-external' viewBox='0 0 24 24'><path d='M5 8V5h14v14h-3M12 12l7-7M5 12v7h7' /></symbol>
  </svg>
);

export const Icon: React.FC<{ name: IconName }> = ({ name }) => (
  <svg className='icon' aria-hidden='true'>
    <use href={`#i-${name}`} />
  </svg>
);
