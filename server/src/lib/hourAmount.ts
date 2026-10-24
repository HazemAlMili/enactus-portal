// hour_logs.amount is numeric(6,2); the API stores Math.round(amount) minutes.
// This is a storage boundary, not an organizational limit on earned hours.
export const MAX_STORED_HOUR_LOG_MINUTES = 9999;
export const fitsHourLogStorage = (amount: number) =>
  Number.isFinite(amount) && Math.abs(Math.round(amount)) <= MAX_STORED_HOUR_LOG_MINUTES;
