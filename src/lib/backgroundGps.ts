import notifee, { AndroidForegroundServiceType, AndroidImportance } from '@notifee/react-native';
import Geolocation from '@react-native-community/geolocation';
import { AppState, Platform } from 'react-native';

import { loadRiderOrders, postRiderLocation } from './api';
import { isActiveOrder } from './orderStatus';

const CHANNEL_ID = 'hera_rider_tracking';
const SEND_GAP_MS = 20000;
const ORDER_CHECK_MS = 60000;

let running = false;
let watchId: number | null = null;
let lastSentAt = 0;
let lastCheckAt = 0;

function clearWatch() {
  if (watchId !== null) Geolocation.clearWatch(watchId);
  watchId = null;
}

async function stopBackgroundGps() {
  if (!running) return;
  running = false;
  clearWatch();
  await notifee.stopForegroundService().catch(() => undefined);
}

async function onPosition(latitude: number, longitude: number) {
  const now = Date.now();
  if (now - lastSentAt < SEND_GAP_MS) return;
  lastSentAt = now;
  try {
    if (now - lastCheckAt >= ORDER_CHECK_MS) {
      lastCheckAt = now;
      const orders = await loadRiderOrders({ includeCompleted: false });
      if (!orders.some(isActiveOrder)) return await stopBackgroundGps();
    }
    await postRiderLocation(latitude, longitude);
  } catch {
    /* network issue: next position will retry */
  }
}

if (Platform.OS === 'android') {
  notifee.registerForegroundService(
    () =>
      new Promise<void>(() => {
        clearWatch();
        watchId = Geolocation.watchPosition(
          (pos) => void onPosition(pos.coords.latitude, pos.coords.longitude),
          () => undefined,
          { enableHighAccuracy: true, distanceFilter: 0, interval: SEND_GAP_MS, fastestInterval: 15000 },
        );
      }),
  );
}

async function startBackgroundGps() {
  // Android only allows starting a location service while the app is open.
  if (Platform.OS !== 'android' || running || AppState.currentState !== 'active') return;
  running = true;
  lastCheckAt = Date.now();
  try {
    await notifee.createChannel({ id: CHANNEL_ID, name: 'Delivery tracking', importance: AndroidImportance.LOW });
    await notifee.displayNotification({
      id: 'hera-rider-gps',
      title: 'Delivery in progress',
      body: 'Sharing your live location with the customer.',
      android: {
        channelId: CHANNEL_ID,
        asForegroundService: true,
        foregroundServiceTypes: [AndroidForegroundServiceType.FOREGROUND_SERVICE_TYPE_LOCATION],
        ongoing: true,
        pressAction: { id: 'default' },
      },
    });
  } catch (error) {
    running = false;
    console.warn('Background GPS start failed', error);
  }
}

export function syncBackgroundGps(status: string) {
  if (status === 'active') void startBackgroundGps();
  else if (status === 'idle' || status === 'no_active_delivery' || status === 'permission_denied') {
    void stopBackgroundGps();
  }
}