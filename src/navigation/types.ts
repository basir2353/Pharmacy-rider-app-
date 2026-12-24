export type AuthStackParamList = {
  SignIn: undefined;
  Register: undefined;
};

export type MainTabParamList = {
  Home: undefined;
  Orders: { filter?: 'all' | 'progress' | 'assigned' | 'pickup' | 'delivery' | 'completed' | 'issues' } | undefined;
  Earnings: undefined;
  Activity: undefined;
  More: undefined;
};

export type AppStackParamList = {
  Tabs: undefined;
  OrderDetail: { number: string };
  OrderChat: { number: string };
  Profile: undefined;
  Notifications: undefined;
  LiveTracking: { number: string };
  CodCash: undefined;
  Map: undefined;
  DeliveryHistory: { status?: 'all' | 'delivered' | 'failed' | 'returned' | 'cancelled' | 'rejected' | 'active' } | undefined;
  EditProfile: undefined;
  DailySummary: undefined;
  Support: undefined;
  Shift: undefined;
  RouteOptimize: undefined;
  Performance: undefined;
  Handovers: undefined;
};
