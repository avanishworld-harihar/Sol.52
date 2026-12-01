/**
 * Monthly generation share for Golden forecast page (Central India irradiance).
 * Logic mirrors Canvas; kept local so Golden does not import Canvas UI.
 */

const MP_GEN_SHARE = [
  0.072, 0.078, 0.092, 0.098, 0.105, 0.095, 0.068, 0.065, 0.082, 0.095, 0.088, 0.062,
] as const;

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export type EditorialGenerationMonth = {
  label: string;
  units: number;
  savings_inr: number;
  bar_pct: number;
  is_peak: boolean;
};

export function buildEditorialGenerationMonths(
  annualUnits: number,
  annualSavingsInr: number,
  monthlyWeights?: number[]
): EditorialGenerationMonth[] {
  const shares = monthlyWeights?.length === 12 && monthlyWeights.every((value) => Number.isFinite(value) && value >= 0) &&
    monthlyWeights.some((value) => value > 0) ? monthlyWeights : MP_GEN_SHARE;
  const shareSum = shares.reduce((s, v) => s + v, 0);
  const maxShare = Math.max(...shares);
  const peakMonths = monthlyWeights === shares
    ? new Set(shares.map((share, i) => ({ share, i })).sort((a, b) => b.share - a.share).slice(0, 3).map(({ i }) => i))
    : null;
  let cumulativeShare = 0;
  const effectiveSavingPerUnit =
    annualUnits > 0 && annualSavingsInr > 0 ? annualSavingsInr / annualUnits : 0;

  return MONTH_SHORT.map((label, i) => {
    const share = shares[i]! / shareSum;
    const previousShare = cumulativeShare;
    cumulativeShare += share;
    const units = annualUnits <= 0 ? 0 : monthlyWeights === shares
      ? Math.round(annualUnits * cumulativeShare) - Math.round(annualUnits * previousShare)
      : Math.round(annualUnits * share);
    const savings_inr =
      effectiveSavingPerUnit > 0 ? Math.round(units * effectiveSavingPerUnit) : 0;
    return {
      label,
      units,
      savings_inr,
      bar_pct: Math.max(0, Math.round((shares[i]! / maxShare) * 100)),
      is_peak: peakMonths ? peakMonths.has(i) : i >= 3 && i <= 5,
    };
  });
}

/** ₹/unit used to derive monthly savings from units (for footnote). */
export function editorialEffectiveSavingPerUnit(
  annualUnits: number,
  annualSavingsInr: number
): number {
  if (annualUnits <= 0 || annualSavingsInr <= 0) return 0;
  return annualSavingsInr / annualUnits;
}
