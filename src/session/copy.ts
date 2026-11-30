/** User-facing text for connection states, notices, command notes and toasts. */
import { ConnectionStatus } from './types';

export interface StatusCopy {
  pill: string;
  tone: 'good' | 'warn' | 'error' | 'neutral';
  action: string;
  /** Notice title/body; undefined = no notice. */
  title?: string;
  body?: string;
}

export const STATUS_COPY: Record<ConnectionStatus, StatusCopy> = {
  live: { pill: 'Live', tone: 'good', action: 'Disconnect' },
  idle: {
    pill: 'Disconnected',
    tone: 'neutral',
    action: 'Connect meter',
    title: 'No meter connected',
    body: 'Turn the meter on, select Connect meter and choose it in Chrome’s Bluetooth window.',
  },
  picking: {
    pill: 'Selecting device',
    tone: 'neutral',
    action: 'Cancel connection',
    title: 'Choose your meter',
    body: 'Pick the meter in Chrome’s Bluetooth window. Its name usually starts with UD24 or Atorch.',
  },
  waiting: { pill: 'Waiting for data', tone: 'warn', action: 'Disconnect' },
  cancelled: {
    pill: 'Picker cancelled',
    tone: 'neutral',
    action: 'Connect meter',
    title: 'No meter selected',
    body: 'Select Connect meter when you’re ready to try again.',
  },
  failed: {
    pill: 'Connection failed',
    tone: 'error',
    action: 'Retry connection',
    title: 'Couldn’t connect to the meter',
    body: 'Keep it powered on and nearby. Disconnect any phone app or other page using the meter, then retry.',
  },
  unsupported: {
    pill: 'Unsupported browser',
    tone: 'error',
    action: 'Connect meter',
    title: 'Web Bluetooth isn’t available here',
    body: 'Open this page in Chrome on desktop or Android to connect a meter.',
  },
  lost: {
    pill: 'Connection lost',
    tone: 'error',
    action: 'Reconnect',
    title: 'Connection to the meter was lost',
    body: 'Check that the meter is on and nearby. You can still download the readings already recorded.',
  },
};
/** Notice body for 'lost' when nothing was recorded yet. */
export const LOST_EMPTY_BODY = 'Check that the meter is on and nearby, then reconnect.';

/** Command note under Meter controls. */
export const COMMAND_NOTE = {
  notLive: 'Controls are available when readings are live.',
  usb: 'Presses act like the buttons on the meter.',
  acdc: 'This meter supports Reset Wh and Reset all.',
};

/** Toasts after a command was sent or failed. */
export const TOAST = {
  pressed: (button: string) => `Pressed ${button} on the meter.`,
  reset: (what: string) => `Reset sent: ${what}.`,
  price: 'Price sent to the meter.',
  backlight: 'Backlight time sent to the meter.',
  failed: 'Couldn’t reach the meter. Check the connection and try again.',
};
