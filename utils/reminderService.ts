
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import i18n from './i18n';
import { reminderOffsetMinutes } from './inactivitySchedule';

const CHANNEL_ID = 'inactivity';
const REMINDER_TYPE = 'inactivity_reminder';

let handlerInstalled = false;

// Without a handler, notifications that arrive while the app is open are not shown.
// Show inactivity reminders in that case too; every other notification keeps the
// previous behaviour (not shown while the app is open).
function installForegroundHandler() {
  if (handlerInstalled) return;
  handlerInstalled = true;
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const show = notification.request.content.data?.type === REMINDER_TYPE;
      return {
        shouldShowBanner: show,
        shouldShowList: show,
        shouldPlaySound: show,
        shouldSetBadge: false,
      };
    },
  });
}

/** Prepares notifications for inactivity reminders. Returns false if they cannot be shown. */
export async function prepareInactivityReminders(): Promise<boolean> {
  if (!Device.isDevice) return false;
  try {
    installForegroundHandler();

    let { status } = await Notifications.getPermissionsAsync();
    if (status === 'undetermined') {
      ({ status } = await Notifications.requestPermissionsAsync());
    }
    if (status !== 'granted') {
      console.log('[Reminders] Notification permission not granted');
      return false;
    }

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: i18n.t('notifications.inactivityChannel'),
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
        sound: 'default',
      });
    }
    return true;
  } catch (e) {
    console.log('[Reminders] prepare error', e);
    return false;
  }
}

function reminderBody(level: number, minutes: number): string {
  const key = level >= 3 ? 'inactivityBody3' : `inactivityBody${level}`;
  return i18n.t(`notifications.${key}`, { minutes });
}

/**
 * Schedules reminders `fromLevel` .. `fromLevel + count - 1` with the phone's own
 * notification timer, timed from `stillSince` (ms). They fire even if the app is in
 * the background. Returns the last level scheduled.
 */
export async function scheduleInactivityReminders(
  stillSince: number,
  fromLevel: number,
  count: number
): Promise<number> {
  const now = Date.now();
  let lastLevel = fromLevel - 1;
  for (let level = fromLevel; level < fromLevel + count; level++) {
    const minutes = reminderOffsetMinutes(level);
    const seconds = Math.round((stillSince + minutes * 60_000 - now) / 1000);
    lastLevel = level;
    if (seconds < 1) continue; // already past
    try {
      await Notifications.scheduleNotificationAsync({
        identifier: `${REMINDER_TYPE}-${level}`,
        content: {
          title: i18n.t('notifications.inactivityTitle'),
          body: reminderBody(level, minutes),
          sound: 'default',
          data: { type: REMINDER_TYPE, level },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds,
          channelId: CHANNEL_ID,
        },
      });
    } catch (e) {
      console.log('[Reminders] schedule error', e);
    }
  }
  return lastLevel;
}

/** Cancels pending reminders; with `dismissShown`, also removes ones already shown. */
export async function cancelInactivityReminders(dismissShown = false): Promise<void> {
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const n of scheduled) {
      if (n.content.data?.type === REMINDER_TYPE) {
        await Notifications.cancelScheduledNotificationAsync(n.identifier);
      }
    }
    if (dismissShown) {
      const shown = await Notifications.getPresentedNotificationsAsync();
      for (const n of shown) {
        if (n.request.content.data?.type === REMINDER_TYPE) {
          await Notifications.dismissNotificationAsync(n.request.identifier);
        }
      }
    }
  } catch (e) {
    console.log('[Reminders] cancel error', e);
  }
}
