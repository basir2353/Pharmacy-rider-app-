import type { AppStackParamList } from '../navigation/types';
import type { FaName } from '../components/Icon';

type Destination = 'Handovers' | 'DeliveryHistory' | 'Shift' | 'RouteOptimize' | 'Map' | 'CodCash' | 'DailySummary' | 'Performance' | 'Notifications' | 'Profile' | 'Support';
export type MoreItem = { screen: Destination; icon: FaName; labelKey: string; detailKey: string };
export type MoreGroup = { title: string; items: readonly MoreItem[] };

// One canonical entry for every secondary Rider module. Deep links continue to use AppStackParamList.
export const MORE_GROUPS: readonly MoreGroup[] = [
  { title: 'Delivery', items: [
    { screen: 'Handovers', icon: 'exchange-alt', labelKey: 'Parcel handovers', detailKey: 'Transfer or accept a parcel' },
    { screen: 'DeliveryHistory', icon: 'clock', labelKey: 'Delivery history & issues', detailKey: 'Completed, failed, returned and active deliveries' },
  ] },
  { title: 'Duty & navigation', items: [
    { screen: 'Shift', icon: 'business-time', labelKey: 'hub.shift', detailKey: 'hub.shiftSub' },
    { screen: 'RouteOptimize', icon: 'route', labelKey: 'hub.route', detailKey: 'hub.routeSub' },
    { screen: 'Map', icon: 'map-marker', labelKey: 'map.title', detailKey: 'View active delivery locations' },
  ] },
  { title: 'Cash & insights', items: [
    { screen: 'CodCash', icon: 'coins', labelKey: 'profile.cod', detailKey: 'hub.codSub' },
    { screen: 'DailySummary', icon: 'chart-bar', labelKey: 'profile.dailySummary', detailKey: 'hub.daily' },
    { screen: 'Performance', icon: 'chart-line', labelKey: 'hub.performance', detailKey: 'hub.performanceSub' },
  ] },
  { title: 'Account & help', items: [
    { screen: 'Notifications', icon: 'bell', labelKey: 'profile.notifications', detailKey: 'hub.notifications' },
    { screen: 'Profile', icon: 'user', labelKey: 'tabs.profile', detailKey: 'hub.profileSub' },
    { screen: 'Support', icon: 'life-ring', labelKey: 'profile.support', detailKey: 'hub.supportSub' },
  ] },
];

export function getMoreDestinations(groups: readonly MoreGroup[] = MORE_GROUPS): (keyof AppStackParamList)[] {
  return groups.flatMap((group) => group.items.map((item) => item.screen));
}
