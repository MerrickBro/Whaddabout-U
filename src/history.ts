import { STATS, state } from './device/state';
import type { History, HistoryPoint, Link } from './link/link';
import type { Panel } from './panel';

// --== VARIABLES ==--
const SVG = 'http://www.w3.org/2000/svg';
const SERIES = { you: { label: 'You', color: 'var(--series-you)' }, them: { label: 'Them', color: 'var(--series-them)' } };
const ROW = { title: 16, plot: 46, gap: 10 };
const PAD = { left: 4, right: 4, bottom: 18 };
const RANGES = [7, 30];
const DAY_MS = 86400000;

type Series = keyof typeof SERIES;

// -= Helpers =-
function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

function valueAt(points: HistoryPoint[], t: number, i: number): number | null {
  let found: number | null = null;
  for (const p of points) {
    if (Date.parse(p.at) > t) break;
    found = p.mood[i];
  }
  return found;
}

function stepPath(points: HistoryPoint[], i: number, x: (t: number) => number, y: (v: number) => number, now: number): string {
  if (!points.length) return '';
  let d = '';
  points.forEach((p, n) => {
    const px = x(Date.parse(p.at));
    const py = y(p.mood[i]);
    d += n === 0 ? `M${px},${py}` : `H${px}V${py}`;
  });
  return `${d}H${x(now)}`;
}

function formatTime(t: number, days: number): string {
  const date = new Date(t);
  return days <= 7
    ? date.toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })
    : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

// -= Render Chart =-
function renderChart(host: HTMLElement, history: History, days: number): void {
  const width = Math.max(200, host.clientWidth);
  const now = Date.now();
  const since = now - days * DAY_MS;
  const height = STATS.length * (ROW.title + ROW.plot + ROW.gap) + PAD.bottom;
  const x = (t: number) => PAD.left + ((t - since) / (now - since)) * (width - PAD.left - PAD.right);
  const root = svg('svg', { width, height, viewBox: `0 0 ${width} ${height}`, role: 'img' });
  root.setAttribute('aria-label', `Mood history for the last ${days} days`);
  const hairlines: SVGLineElement[] = [];

  STATS.forEach((stat, i) => {
    const top = i * (ROW.title + ROW.plot + ROW.gap);
    const plotTop = top + ROW.title;
    const y = (v: number) => plotTop + ROW.plot - (v / 100) * ROW.plot;

    const title = svg('text', { x: PAD.left, y: top + 11, class: 'h-title' });
    title.textContent = `${i + 1}  You: ${state.yourKey[i] || stat}  ·  Them: ${state.theirKey[i] || stat}`;
    root.append(title);
    for (const v of [0, 50, 100]) {
      root.append(svg('line', { x1: PAD.left, x2: width - PAD.right, y1: y(v), y2: y(v), class: v === 0 ? 'h-base' : 'h-grid' }));
    }
    for (const key of ['you', 'them'] as Series[]) {
      const d = stepPath(history[key], i, x, y, now);
      if (d) root.append(svg('path', { d, class: 'h-line', stroke: SERIES[key].color }));
    }
    const hair = svg('line', { x1: 0, x2: 0, y1: plotTop, y2: plotTop + ROW.plot, class: 'h-hair' });
    hair.style.display = 'none';
    hairlines.push(hair);
    root.append(hair);
  });

  const axisY = height - 4;
  const startLabel = svg('text', { x: PAD.left, y: axisY, class: 'h-axis' });
  startLabel.textContent = formatTime(since, days);
  const endLabel = svg('text', { x: width - PAD.right, y: axisY, class: 'h-axis', 'text-anchor': 'end' });
  endLabel.textContent = 'now';
  root.append(startLabel, endLabel);

  const tooltip = document.createElement('div');
  tooltip.className = 'h-tip';
  tooltip.hidden = true;
  host.replaceChildren(root, tooltip);

  // -= Hover =-
  root.addEventListener('pointermove', (e) => {
    const rect = root.getBoundingClientRect();
    const px = Math.min(Math.max(e.clientX - rect.left, PAD.left), width - PAD.right);
    const t = since + ((px - PAD.left) / (width - PAD.left - PAD.right)) * (now - since);
    hairlines.forEach((h) => {
      h.setAttribute('x1', String(px));
      h.setAttribute('x2', String(px));
      h.style.display = '';
    });
    const rows = STATS.map((stat, i) => {
      const row = document.createElement('div');
      const you = valueAt(history.you, t, i);
      const them = valueAt(history.them, t, i);
      row.textContent = `${state.yourKey[i] || stat}: ${you ?? '-'}   ${state.theirKey[i] || stat}: ${them ?? '-'}`;
      return row;
    });
    const when = document.createElement('strong');
    when.textContent = formatTime(t, 1);
    tooltip.replaceChildren(when, ...rows);
    tooltip.hidden = false;
    const left = px > width / 2 ? px - tooltip.offsetWidth - 10 : px + 10;
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${Math.max(0, e.clientY - rect.top - 20)}px`;
  });
  root.addEventListener('pointerleave', () => {
    tooltip.hidden = true;
    hairlines.forEach((h) => (h.style.display = 'none'));
  });
}

// -= Open =-
export function openHistory(panel: Panel, link: Link, days = RANGES[0]): void {
  const body = panel.open('Mood history');

  const ranges = document.createElement('div');
  ranges.className = 'row ranges';
  for (const range of RANGES) {
    const button = document.createElement('button');
    button.textContent = `${range} days`;
    button.setAttribute('aria-pressed', String(range === days));
    button.addEventListener('click', () => openHistory(panel, link, range));
    ranges.append(button);
  }

  const legend = document.createElement('div');
  legend.className = 'legend';
  for (const key of ['you', 'them'] as Series[]) {
    const item = document.createElement('span');
    const swatch = document.createElement('i');
    swatch.style.background = SERIES[key].color;
    item.append(swatch, SERIES[key].label);
    legend.append(item);
  }

  const chart = document.createElement('div');
  chart.className = 'h-chart';
  const status = document.createElement('p');
  status.textContent = 'Loading...';
  chart.append(status);
  body.append(ranges, legend, chart);

  if (link.status !== 'paired') {
    status.textContent = 'Connect to your partner to start a history.';
    return;
  }
  void link.history(days).then((history) => {
    if (!panel.visible) return;
    if (!history) {
      status.textContent = 'Could not load history. Check your connection.';
      return;
    }
    if (!history.you.length && !history.them.length) {
      status.textContent = `Nothing sent in the last ${days} days yet.`;
      return;
    }
    renderChart(chart, history, days);
  });
}
