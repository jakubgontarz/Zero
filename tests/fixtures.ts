/** Test na prawdziwym arkuszu: kratownica MES (macierz sztywności, warunki brzegowe, reakcje, siły, naprężenia). */
import { readFileSync } from 'node:fs';
import { nodesToText } from '../src/core/MathEdit.ts';
import { sanitize } from '../src/core/Worksheet.ts';
import { evalSheet } from '../src/core/MathEval.ts';
import { eq, ok } from './helpers.ts';

const data = sanitize(JSON.parse(readFileSync(new URL('./fixtures/mes.zws', import.meta.url), 'utf8')));
ok('arkusz MES się wczytuje', !!data);
if (data) {
  const ev = evalSheet(data);
  const errors = data.regions.filter((r) => r.kind === 'math' && ev.get(r.id)?.res?.error);
  ok('arkusz MES: żadne pole nie zgłasza błędu', errors.length === 0);
  const find = (start: string, nth = 0) => data.regions.filter((r) => r.kind === 'math' && r.result && nodesToText(r.body).startsWith(start))[nth];
  const show = (start: string, nth = 0): string => {
    const r = find(start, nth);
    const res = r && ev.get(r.id)?.res;
    if (!res) return '-';
    return (res.num ? res.num.mant : res.mat?.cells.map((c) => c.num?.mant ?? '?').join(' ')) ?? '-';
  };
  eq('wyznacznik macierzy z warunkami brzegowymi', show('|KP*(m)/(kN)|').replace('−', '-'), '9.079');
  eq('przemieszczenia u', show('u').replace(/−/g, '-'), '2.835 1.485 -6.18 -0.091 -0.025 -0.016 0.958 -2.327');
  eq('siły normalne N', show('N').replace(/−/g, '-'), '-11.078 -3.641 4.491 11.224 11.045');
  eq('naprężenia σ', show('σ').replace(/−/g, '-'), '-6.366 -2.89 3.564 20.079 6.348');
  eq('reakcje R', show('R:=K0*u-p').replace(/−/g, '-'), '3.38 12.735 -18.38 -2.092 -6.185 -2.001 0 3.638');
}
