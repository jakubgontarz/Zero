/** Testy logiki (bez przeglądarki): `npm test`. Wzorzec dla nowych funkcji i elementów – patrz README, rozdział „Testy”. */
import { call, ch, eq, mat, ok, run, txt, typed } from './helpers.ts';

// liczby zespolone
eq('2i', run([typed('2i=')]), '+2i');
eq('3+4i', run([typed('3+4i=')]), '3+4i');
eq('(1+2i)(1-2i)', run([typed('(1+2i)(1-2i)=')]), '5');
eq('sqrt(-4)', run([typed('sqrt(-4)=')]), '+2i');
eq('asin(2)', run([typed('asin(2)=')]), '1.570796-1.316958i');
ok('2*i bez definicji to błąd (i jest zmienną)', run([typed('2*i=')]).startsWith('ERR'));
eq('2*i po i:=3', run([typed('i:3'), typed('2*i=')]), '6');
eq('|3+4i|', run([typed('|3+4i=')]), '5');
eq('exp(1i*pi)', run([typed('exp(1i*pi)=')]), '-1');
eq('conj', run([typed('conj(3+4i)=')]), '3-4i');
eq('polyroots x^2+1', run([call('polyroots', [mat(['1', '0', '1'], 3, 1)])]), '-1i ; +1i');

// silnia
eq('5!', run([typed('5!=')]), '120');
eq('(2+1)!', run([typed('(2+1)!=')]), '6');
ok('2.5! to błąd', run([typed('2.5!=')]).startsWith('ERR'));

// funkcje
eq('gcd 1 arg', run([call('gcd', txt('12'))]), '12');
eq('lcm 4,6', run([call('lcm', txt('4'), txt('6'))]), '12');
const b = mat(['9', '5', '8', '2'], 4, 1);
eq('linterp wektorowy', run([call('linterp', call('sort', [b]), [b], [b])]), '2 ; 5 ; 8 ; 9');

// wartości własne: macierz symetryczna – kolejność malejąca, jak w Mathcadzie
const D = mat(['2', '10', '5', '6', '10', '10', '14', '11', '5', '14', '2', '7', '6', '11', '7', '16'], 4, 4);
eq('eigenvals D', run([call('eigenvals', [D])], { precision: 3 }), '35.981 ; 5.733 ; -2.548 ; -9.166');
const Z = mat(['1', '2', '5', '6', '3', '2', '5', '1', '4', '2', '5', '8', '9', '6', '3', '2'], 4, 4);
eq('eigenvecs Z (zespolone)', run([call('eigenvecs', [Z])], { precision: 3 }).split(' ; ').slice(0, 4).join(' ; '), '0.456 ; -0.266-0.096i ; -0.266+0.096i ; 0.55');

// zestaw zmiennych po lewej stronie :=
eq('[b c d]:=[1 2 3]', run([[mat(['b', 'c', 'd'], 1, 3), ch(':='), mat(['1', '2', '3'], 1, 3)], txt('c')]), '2');

// zapis liczb
eq('ogólny 1234.5', run([typed('1234.5=')], { notation: 'general', precision: 3 }), '1.235·10^3');
eq('naukowy', run([typed('0.25=')], { notation: 'scientific', precision: 3 }), '2.5·10^-1');
eq('inżynierski', run([typed('12345.5=')], { notation: 'engineering', precision: 3 }), '12.346·10^3');
eq('procent', run([typed('0.25=')], { notation: 'percent', precision: 3 }), '25%');
eq('końcowe zera', run([typed('1.5=')], { notation: 'decimal', zeros: true, precision: 3 }), '1.500');

