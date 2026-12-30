// The rate math from guide MT-01: can one robot keep up with several machines?
// Used twice: once while the site is built, so the page works without JavaScript, and again as the visitor moves a slider.
const CHANGE = 45, AWAY = 50, SPAN = 900; // seconds: at the machine, away from it, and shown on the timeline

export function rate(machines, cut) {
  const cycle = cut + CHANGE, robot = CHANGE + AWAY;
  const busy = Math.round(machines * robot / cycle * 100);
  const period = Math.max(cycle, machines * robot); // a robot with too much to do makes every machine wait
  const perHour = Math.round(3600 * machines / period);
  const verdict = busy > 100 ? 'The robot is the bottleneck. Machines stand and wait for it.'
    : busy >= 85 ? 'It keeps up on paper, but machines will sometimes wait.'
    : 'The robot keeps up. The machines set the pace.';

  const rows = machines + 1, bars = [];
  const bar = (row, from, length, kind) => {
    const a = Math.max(from, 0), b = Math.min(from + length, SPAN);
    if (b > a) bars.push(`<rect class="${kind}" x="${a}" y="${row * 30}" width="${b - a}" height="22"/>`);
  };
  for (let m = 0; m < machines; m++) for (let t = m * robot - period; t < SPAN; t += period) {
    bar(m, t, CHANGE, 'change');
    bar(m, t + CHANGE, cut, 'cut');
    bar(m, t + cycle, period - cycle, 'wait');
    bar(machines, t, CHANGE, 'change');
    bar(machines, t + CHANGE, AWAY, 'away');
  }
  const svg = `<svg viewBox="0 0 ${SPAN} ${rows * 30 - 8}" preserveAspectRatio="none" aria-hidden="true">${bars.join('')}</svg>`;
  return { busy, perHour, verdict, svg };
}
