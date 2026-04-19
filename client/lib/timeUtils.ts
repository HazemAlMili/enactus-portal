/**
 * Time Utilities for HR Pseudo-Decimal Format
 * 
 * The HR team inputs hours using a pseudo-decimal format where:
 * - The integer part = Hours
 * - The decimal part = Minutes (literal, NOT fractional)
 * 
 * Examples:
 *   "55.4"  → 55 hours 40 minutes → 3340 total minutes
 *   "55.15" → 55 hours 15 minutes → 3315 total minutes
 *   "55.60" → 56 hours 0 minutes  → 3360 total minutes (auto-rollover)
 *   "2.5"   → 2 hours 50 minutes  → 170 total minutes
 *   "1.05"  → 1 hour 5 minutes    → 65 total minutes
 * 
 * Storage: Everything is stored in Supabase as total minutes (INTEGER).
 */

/**
 * Parses an HR pseudo-decimal input string into total minutes.
 * 
 * Rules:
 * - Split by "." — left = hours, right = minutes
 * - Single-digit decimal (e.g. "4") is treated as tens of minutes → 40
 * - Two-digit decimal is literal minutes (e.g. "15" → 15, "05" → 5)
 * - Minutes ≥ 60 automatically roll over into hours
 * - Whole numbers (no dot) are treated as hours only
 */
export function parseHRInputToMinutes(input: string): number {
  if (!input || input.trim() === '') return 0;

  const trimmed = input.trim();
  const dotIndex = trimmed.indexOf('.');

  let hours = 0;
  let minutes = 0;

  if (dotIndex === -1) {
    // No decimal — treat entire input as hours
    hours = parseInt(trimmed, 10) || 0;
  } else {
    const leftPart = trimmed.substring(0, dotIndex);
    const rightPart = trimmed.substring(dotIndex + 1);

    hours = parseInt(leftPart, 10) || 0;

    if (rightPart.length === 0) {
      // Trailing dot like "5." — 0 minutes
      minutes = 0;
    } else if (rightPart.length === 1) {
      // Single digit: "5.4" → 40 minutes (the digit represents tens)
      minutes = (parseInt(rightPart, 10) || 0) * 10;
    } else {
      // Two or more digits: "5.15" → 15 minutes, "5.05" → 5 minutes
      minutes = parseInt(rightPart.substring(0, 2), 10) || 0;
    }
  }

  // Handle minute rollover: 55.60 → 56 hours 0 minutes
  const totalMinutes = (hours * 60) + minutes;

  return Math.abs(totalMinutes);
}

/**
 * Converts total minutes back into the HR pseudo-decimal display format.
 * 
 * Examples:
 *   3340 → "55.40"
 *   3315 → "55.15"
 *   3360 → "56.00"
 *   65   → "1.05"
 *   120  → "2.00"
 *   0    → "0.00"
 */
export function formatMinutesToPseudoDecimal(totalMinutes: number): string {
  const absMins = Math.abs(Math.round(totalMinutes));
  const hours = Math.floor(absMins / 60);
  const mins = absMins % 60;
  const sign = totalMinutes < 0 ? '-' : '';
  return `${sign}${hours}.${mins.toString().padStart(2, '0')}`;
}

/**
 * Converts total minutes to a human-readable time string for display.
 * 
 * Examples:
 *   3340 → "55h 40m"
 *   65   → "1h 05m"
 *   30   → "0h 30m"
 */
export function formatMinutesToDisplay(totalMinutes: number): string {
  const absMins = Math.abs(Math.round(totalMinutes));
  const hours = Math.floor(absMins / 60);
  const mins = absMins % 60;
  const sign = totalMinutes < 0 ? '-' : '+';
  return `${sign}${hours}h ${mins.toString().padStart(2, '0')}m`;
}
