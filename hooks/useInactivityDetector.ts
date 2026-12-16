import { useEffect } from 'react';
import type { GpsSample } from '../utils/backgroundGps';
import { distanceMeters, reminderOffsetMinutes } from '../utils/inactivitySchedule';
import {
  cancelInactivityReminders,
  prepareInactivityReminders,
  scheduleInactivityReminders,
} from '../utils/reminderService';

// The location counts as "not changing" while it stays within this radius
// (or within the fix's own accuracy, if that is larger) to absorb GPS jitter.
const STILL_RADIUS_M = 50;
// Hand the reminders to the phone's notification timer once the user has been
// still this long, so short stops (traffic lights) don't cause rescheduling.
const SCHEDULE_AFTER_SEC = 2 * 60;
// How many reminders to schedule at once, and when to add more.
const BATCH_SIZE = 30;
const TOP_UP_WHEN_MINUTES_LEFT = 10;
const CHECK_INTERVAL_MS = 10_000;

/**
 * Reminds the user to stop a recording when the location has not changed for a
 * while: after 10 min, then 5, 3, and every 1 min until the recording stops or
 * the user moves. While GPS is off (e.g. offline without background GPS) the
 * location is unknown, so no reminders are scheduled.
 */
export function useInactivityDetector(
  isRecording: boolean,
  latestPositionRef: React.MutableRefObject<GpsSample | null>,
  gpsActiveRef: React.MutableRefObject<boolean>
) {
  useEffect(() => {
    if (!isRecording) return;

    let cancelled = false;
    let busy = false;
    let enabled = false;
    let anchor: { latitude: number; longitude: number; since: number } | null = null;
    let scheduledUpTo = 0; // last reminder level handed to the phone; 0 = none

    const resetSchedule = async () => {
      if (scheduledUpTo > 0) {
        scheduledUpTo = 0;
        await cancelInactivityReminders();
      }
    };

    const check = async () => {
      if (cancelled || busy || !enabled) return;
      busy = true;
      try {
        const position = latestPositionRef.current;
        if (!gpsActiveRef.current || !position) {
          anchor = null;
          await resetSchedule();
          return;
        }

        const now = Date.now();
        const moved =
          anchor &&
          distanceMeters(anchor.latitude, anchor.longitude, position.latitude, position.longitude) >
            Math.max(STILL_RADIUS_M, position.accuracy ?? 0);
        if (!anchor || moved) {
          anchor = { latitude: position.latitude, longitude: position.longitude, since: now };
          await resetSchedule();
          return;
        }

        const stillMinutes = (now - anchor.since) / 60_000;
        if (scheduledUpTo === 0 && stillMinutes * 60 >= SCHEDULE_AFTER_SEC) {
          scheduledUpTo = await scheduleInactivityReminders(anchor.since, 1, BATCH_SIZE);
        } else if (
          scheduledUpTo > 0 &&
          reminderOffsetMinutes(scheduledUpTo) - stillMinutes < TOP_UP_WHEN_MINUTES_LEFT
        ) {
          scheduledUpTo = await scheduleInactivityReminders(anchor.since, scheduledUpTo + 1, BATCH_SIZE);
        }
      } finally {
        busy = false;
        // Recording stopped while reminders were being scheduled: remove them again.
        if (cancelled) await cancelInactivityReminders(true);
      }
    };

    (async () => {
      await cancelInactivityReminders(true); // clear leftovers from an earlier recording
      enabled = await prepareInactivityReminders();
      check();
    })();
    const interval = setInterval(check, CHECK_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearInterval(interval);
      cancelInactivityReminders(true);
    };
  }, [isRecording, latestPositionRef, gpsActiveRef]);
}
