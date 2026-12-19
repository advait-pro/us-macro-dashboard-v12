// A grid of time charts described by specs, all following one range control.
import { timeChart, legend } from '../charts.js';
import { panel, panels } from '../ui.js';

// spec: {title, src, series: [{name, color, points, type, dash}], yFmt, freq, span, tall}
export function chartGrid(specs, x0, cols = 2) {
  const items = specs.map((s) => {
    const p = panel(s.title, s.src, { cls: s.span ? 'span-2' : '', chartCls: s.tall ? 'tall' : '' });
    if (s.series.length > 1 || s.legend) p.head.after(legend(s.series.map((x) => ({ name: x.name, color: x.color, dash: x.dash, box: x.type === 'bar' }))));
    return { s, p };
  });
  const draw = (start) => items.forEach(({ s, p }) => timeChart(p.body, { series: s.series, yFmt: s.yFmt, tipFmt: s.tipFmt, freq: s.freq, x0: start, x1: Date.now(), zero: s.zero, label: s.title }));
  draw(x0);
  return { node: panels(cols, ...items.map((i) => i.p.node)), draw };
}
