// When to remind the user that a recording is still running without movement.
//
// Minutes between reminders, starting from the moment the location stopped changing:
// 1st after 10 min, then 5 min later, then 3, then every 1 min until the recording stops.
// Reminders therefore arrive at 10, 15, 18, 19, 20, 21, ... minutes without movement.
export const REMINDER_GAPS_MIN = [10, 5, 3];
export const REPEAT_GAP_MIN = 1;

/** Minutes without movement at which reminder number `level` (1-based) is sent. */
export function reminderOffsetMinutes(level: number): number {
  let minutes = 0;
  for (let i = 1; i <= level; i++) {
    minutes += i <= REMINDER_GAPS_MIN.length ? REMINDER_GAPS_MIN[i - 1] : REPEAT_GAP_MIN;
  }
  return minutes;
}

/** Distance in metres between two coordinates (haversine). */
export function distanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
