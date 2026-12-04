/** Whole rectangular repeats on either side of a blocked width, before edge stitches. */
export function planRepeatWidth(stitchesPerRepeat: number, stitchesPer10Cm: number, targetCm: number) {
  const repeatCm = stitchesPerRepeat * 10 / stitchesPer10Cm;
  const ratio = targetCm / repeatCm;
  if (
    !Number.isSafeInteger(stitchesPerRepeat) || stitchesPerRepeat <= 0 ||
    !Number.isFinite(stitchesPer10Cm) || stitchesPer10Cm <= 0 ||
    !Number.isFinite(targetCm) || targetCm <= 0 || !Number.isFinite(ratio) ||
    !Number.isSafeInteger(Math.ceil(ratio) * stitchesPerRepeat)
  ) return [];

  // An exact multiple in cm can land one floating-point step below the integer.
  const nearest = Math.round(ratio);
  const exact = nearest >= 1 && Math.abs(ratio - nearest) <= 4 * Number.EPSILON * ratio;
  const first = Math.max(1, Math.floor(ratio));
  const last = Math.max(1, Math.ceil(ratio));
  const counts = exact ? [nearest] : first === last ? [first] : [first, last];
  return counts.map(repeats => {
    const widthCm = repeats * repeatCm;
    return {
      repeats,
      stitches: repeats * stitchesPerRepeat,
      widthCm,
      differenceCm: exact ? 0 : widthCm - targetCm,
    };
  });
}
