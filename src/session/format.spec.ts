import { expect } from 'chai';
import { display, timer } from './format';

const row = (temp: number | null) => ({ t: 0, v: 1, a: 1, w: 1, wh: 1, temp });

describe('format.display temperature', () => {
  it('shows Celsius and Fahrenheit', () => {
    expect(display(row(29), 'temp')).to.equal('29 °C · 84.2 °F');
    expect(display(row(0), 'temp')).to.equal('0 °C · 32 °F');
    expect(display(row(-5), 'temp')).to.equal('-5 °C · 23 °F');
  });
  it('shows a dash without a value', () => {
    expect(display(row(null), 'temp')).to.equal('—');
  });
});

describe('format.timer', () => {
  it('shows hours without leading zeros', () => {
    expect(timer(6 * 3600 + 39 * 60 + 13)).to.equal('6:39:13');
    expect(timer(59)).to.equal('0:00:59');
    expect(timer(123 * 3600 + 5 * 60 + 7)).to.equal('123:05:07');
  });
  it('is used for the Meter timer row', () => {
    expect(display({ t: 0, v: 1, a: 1, w: 1, wh: 1, duration: 3723 }, 'duration')).to.equal('1:02:03');
  });
});
