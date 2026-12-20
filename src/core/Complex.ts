/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/** Liczby zespolone jako pary [część rzeczywista, część urojona]; wartości główne funkcji (jak w Mathcadzie). */
export type C = [number, number];

export const cadd = (a: C, b: C): C => [a[0] + b[0], a[1] + b[1]];
export const csub = (a: C, b: C): C => [a[0] - b[0], a[1] - b[1]];
export const cmul = (a: C, b: C): C => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
export const cabs = (a: C): number => Math.hypot(a[0], a[1]);
export function cdiv(a: C, b: C): C {
  // algorytm Smitha: odporny na przepełnienie
  if (Math.abs(b[0]) >= Math.abs(b[1])) {
    const r = b[1] / b[0];
    const d = b[0] + b[1] * r;
    return [(a[0] + a[1] * r) / d, (a[1] - a[0] * r) / d];
  }
  const r = b[0] / b[1];
  const d = b[0] * r + b[1];
  return [(a[0] * r + a[1]) / d, (a[1] * r - a[0]) / d];
}
export const cscale = (a: C, k: number): C => [a[0] * k, a[1] * k];
export const cneg = (a: C): C => [-a[0], -a[1]];
export const cconj = (a: C): C => [a[0], -a[1]];
export const I: C = [0, 1];
const timesI = (a: C): C => [-a[1], a[0]];

export const carg = (a: C): number => Math.atan2(a[1], a[0]);
export const cexp = (a: C): C => {
  const e = Math.exp(a[0]);
  return [e * Math.cos(a[1]), e * Math.sin(a[1])];
};
export const clog = (a: C): C => [Math.log(cabs(a)), carg(a)];
export function csqrt(a: C): C {
  if (a[1] === 0) return a[0] >= 0 ? [Math.sqrt(a[0]), 0] : [0, Math.sqrt(-a[0])];
  const m = cabs(a);
  const re = Math.sqrt((m + a[0]) / 2);
  const im = Math.sqrt((m - a[0]) / 2);
  return [re, a[1] < 0 ? -im : im];
}
/** a^b dla zespolonych (a = 0 daje 0, o ile Re b > 0). */
export function cpow(a: C, b: C): C {
  if (a[0] === 0 && a[1] === 0) return b[0] === 0 && b[1] === 0 ? [1, 0] : [0, 0];
  if (b[1] === 0 && b[0] === 0.5) return csqrt(a);
  if (b[1] === 0 && Number.isInteger(b[0]) && Math.abs(b[0]) <= 64) {
    // całkowity wykładnik: mnożenie, żeby (1+i)^2 = 2i wychodziło dokładnie
    let r: C = [1, 0];
    for (let k = 0; k < Math.abs(b[0]); k++) r = cmul(r, a);
    return b[0] < 0 ? cdiv([1, 0], r) : r;
  }
  return cexp(cmul(b, clog(a)));
}

export const csin = (z: C): C => [Math.sin(z[0]) * Math.cosh(z[1]), Math.cos(z[0]) * Math.sinh(z[1])];
export const ccos = (z: C): C => [Math.cos(z[0]) * Math.cosh(z[1]), -Math.sin(z[0]) * Math.sinh(z[1])];
export const ctan = (z: C): C => cdiv(csin(z), ccos(z));
export const csinh = (z: C): C => [Math.sinh(z[0]) * Math.cos(z[1]), Math.cosh(z[0]) * Math.sin(z[1])];
export const ccosh = (z: C): C => [Math.cosh(z[0]) * Math.cos(z[1]), Math.sinh(z[0]) * Math.sin(z[1])];
export const ctanh = (z: C): C => cdiv(csinh(z), ccosh(z));

/** asin: dla rzeczywistych |x| > 1 część urojona ma znak jak w Mathcadzie/Wolframie (asin 2 = π/2 − 1,317i). */
export function casin(z: C): C {
  if (z[1] === 0 && Math.abs(z[0]) > 1) {
    const l = Math.log(Math.abs(z[0]) + Math.sqrt(z[0] * z[0] - 1));
    return z[0] > 0 ? [Math.PI / 2, -l] : [-Math.PI / 2, l];
  }
  // −i·ln(iz + √(1 − z²))
  const w = clog(cadd(timesI(z), csqrt(csub([1, 0], cmul(z, z)))));
  return [w[1], -w[0]];
}
export function cacos(z: C): C {
  const a = casin(z);
  return [Math.PI / 2 - a[0], -a[1]];
}
export function catan(z: C): C {
  // (i/2)·ln((i + z)/(i − z)) ≡ (1/2i)·ln((1 + iz)/(1 − iz))
  const w = clog(cdiv(cadd([1, 0], timesI(z)), csub([1, 0], timesI(z))));
  return [w[1] / 2, -w[0] / 2];
}
export const casinh = (z: C): C => clog(cadd(z, csqrt(cadd(cmul(z, z), [1, 0]))));
export const cacosh = (z: C): C => clog(cadd(z, cmul(csqrt(cadd(z, [1, 0])), csqrt(csub(z, [1, 0])))));
export const catanh = (z: C): C => cscale(clog(cdiv(cadd([1, 0], z), csub([1, 0], z))), 0.5);
