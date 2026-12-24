export type RiderProfile = {
  id: string;
  name: string;
  phone: string;
  email?: string;
  profilePhoto?: string | null;
  address?: string;
  vehicle: string;
  vehicleRegistration?: string;
  emergencyContact?: string;
  emergencyPhone?: string;
  storeId: string | null;
  storeName: string;
  storeAddress: string;
  storePhone?: string;
  isPrimary: boolean;
  active?: boolean;
  isOnline?: boolean;
  onBreak?: boolean;
  approvalStatus?: string;
  rejectedReason?: string;
  reviewedAt?: string | null;
  joinedAt?: string;
  documents?: {
    id: boolean;
    license: boolean;
    vehicle: boolean;
    status: string;
  };
};

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  role: string;
  storeId?: string | null;
};

export type RiderCodInfo = {
  isCod: boolean;
  expectedAmount: number | null;
  collectedAmount: number | null;
  collectedAt: string | null;
  note?: string;
};

export type RiderOrderItem = {
  productId: string | null;
  name: string;
  sku: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  /** Free-text rack/shelf/bin from pharmacy ERP when backend exposes it. Never invent. */
  rackLocation?: string | null;
  /** Real product barcode when backend exposes it. Never invent. */
  barcode?: string | null;
};

export type RiderOrder = {
  id: string;
  number: string;
  checkoutGroupId?: string | null;
  relatedOrders?: Array<{ number: string; status: string; storeName: string }>;
  parcelCustody?: {
    state: string;
    currentRider: { id: string; name: string } | null;
    pickedUpAt: string | null;
    closedAt: string | null;
    history: Array<{
      id: string; kind: string; fromRiderId: string | null; toRiderId: string | null;
      reason: string; createdAt: string;
    }>;
  } | null;
  status: string;
  deliveryType: string;
  paymentLabel: string;
  paymentStatus?: string;
  total: number;
  productSubtotal?: number;
  deliveryCharge?: number;
  serviceCharge?: number;
  bfpCharge?: number;
  storeName?: string;
  storeAddress?: string;
  storePhone?: string;
  /** Present only when backend includes real pharmacy map coords. */
  storeLatitude?: number | null;
  storeLongitude?: number | null;
  /** Present only when addressJson includes real delivery GPS. */
  deliveryLatitude?: number | null;
  deliveryLongitude?: number | null;
  addressLine?: string;
  customerName?: string;
  customerPhone?: string;
  nextAction?: 'confirm' | 'pickup' | 'deliver' | null;
  itemCount?: number;
  items?: RiderOrderItem[];
  createdAt?: string;
  pickupVerification?: {
    verified: boolean;
    verifiedAt: string | null;
    verifiedByRiderId: string | null;
    packageCode?: string;
    quantityVerified?: boolean;
    packageCondition?: 'intact' | 'damaged' | null;
    damageProofCount?: number;
    rejectedAt?: string | null;
    rejectionReason?: string;
    rejectedByRiderId?: string | null;
  };
  cod?: RiderCodInfo;
  deliveryDistanceKm?: number | null;
  deliveryVerification?: {
    otpRequired: boolean;
    otpVerified: boolean;
    otpVerifiedAt: string | null;
    otpPending: boolean;
    otpExpiresAt?: string | null;
    otpSentAt?: string | null;
    otpAttempts?: number;
    otpMaxAttempts?: number;
    otpResendAvailableInSec?: number;
    arrivedAt?: string | null;
    emailStatus?: string | null;
    emailSentAt?: string | null;
    emailError?: string | null;
    proofRequired: boolean;
    proofCount: number;
    photoCount?: number;
    signatureCount?: number;
    signatureRequired?: boolean;
    gpsRequired?: boolean;
    gpsVerified?: boolean;
    podLat?: number | null;
    podLng?: number | null;
    podGpsDistanceM?: number | null;
    deliveryFailedAt?: string | null;
    deliveryFailReason?: string;
    deliveryReturnInitiatedAt?: string | null;
    deliveryReturnNote?: string;
    deliveryReturnedAt?: string | null;
    deliveryReturnCondition?: string;
    deliveryRetryCount?: number;
    lastDeliveryRetryAt?: string | null;
    deliveredAt: string | null;
  };
  deliveryProofs?: Array<{
    id: string;
    kind?: string;
    createdAt: string;
    mimeType?: string;
    byteSize?: number;
    lat?: number | null;
    lng?: number | null;
    gpsVerified?: boolean;
    gpsDistanceM?: number | null;
    note?: string;
  }>;
};

export type RiderNotification = {
  id: string;
  type: string;
  title: string;
  body: string;
  data?: Record<string, unknown> | null;
  read: boolean;
  createdAt: string;
  /** Backend ownership flag — only navigate when true. */
  orderAccessible?: boolean;
};

export type PharmacyOption = {
  id: string;
  name: string;
  address?: string;
  city?: string;
};

export type OrderMessage = {
  id: string;
  body: string;
  senderRole: string;
  senderName: string;
  createdAt: string;
};

export type CurrencyCode = 'PKR' | 'USD';
export type AppCurrency = 'Rs' | '$';

export type CurrencyConfig = {
  code: CurrencyCode;
  symbol: string;
  name: string;
  locale: string;
  fractionDigits: number;
  convertsAmounts: false;
  updatedAt: string | null;
};

export type RiderDashboard = {
  online: boolean;
  active: boolean;
  approvalStatus: string;
  unreadNotifications: number;
  currency?: AppCurrency;
  currencyCode?: CurrencyCode;
  currencyConfig?: CurrencyConfig;
  today: {
    deliveredCount: number;
    pendingCount: number;
    associatedDeliveryFees: number;
    orderValueCompleted: number;
  };
  month: {
    deliveredCount: number;
    associatedDeliveryFees: number;
  };
  lifetime: {
    deliveredCount: number;
  };
  cod: {
    heldAmount: number;
    note: string;
  };
  payoutRulesConfigured: boolean;
  activeOrders: Array<{
    number: string;
    status: string;
    customerName: string;
    addressLine: string;
    total: number;
    createdAt: string;
  }>;
  recentActivity: Array<{
    number: string;
    status: string;
    customerName: string;
    addressLine: string;
    deliveryFee: number;
    deliveredAt: string | null;
  }>;
};

export type RiderEarnings = {
  range: string;
  from: string | null;
  to: string | null;
  payoutRulesConfigured: boolean;
  /** @deprecated Prefer currencyCode / currencyConfig */
  currency?: AppCurrency;
  currencyCode?: CurrencyCode;
  currencyConfig?: CurrencyConfig;
  bonusesSupported: boolean;
  deductionsSupported: boolean;
  associatedDeliveryFees: number;
  bonuses: number;
  deductions: number;
  netEarnings: number | null;
  pendingPayout: number | null;
  paidAmount: number | null;
  codCollectedOnTrips: number;
  codNote: string;
  missingRequirements: string[];
  deliveries: Array<{
    orderNumber: string;
    deliveredAt: string | null;
    customerName: string;
    deliveryFee: number;
    orderTotal: number;
    paymentLabel: string;
    codCollected: number;
    paymentStatus: string;
  }>;
};

export type RiderPerformanceAnalytics = {
  range: string;
  from: string | null;
  to: string | null;
  currency?: AppCurrency;
  currencyCode?: CurrencyCode;
  currencyConfig?: CurrencyConfig;
  completedDeliveries: number;
  averageDeliveryTimeMinutes: number | null;
  averageDeliveryTimeLabel: string | null;
  validDurationCount: number;
  customerRating: number | null;
  customerRatingCount: number | null;
  ratingDistribution: Record<string, number> | null;
  customerRatingStatus: 'available' | 'not_available';
  customerRatingReason: string;
  acceptanceRate: number | null;
  acceptedCount: number | null;
  eligibleOfferCount: number | null;
  acceptanceStatus: 'available' | 'not_available';
  acceptanceReason: string;
  failedDeliveries: number;
  failedDeliveryRate: number | null;
  failedDeliveryDenominator: number;
  failedDeliveryFormula: string;
  monthlyEarnings: {
    amount: number;
    status: 'associated_delivery_fees_not_rider_payout' | 'configured_ledger_earnings';
    netEarnings: number | null;
    pendingPayout: number | null;
    paidAmount: number | null;
    codCollectedExcluded: boolean;
    payoutNote: string;
  };
};

export type RiderHistoryItem = {
  orderNumber: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  deliveredAt: string | null;
  deliveryFee: number;
  addressLine: string;
  customerName: string;
  customerPhone: string;
  paymentLabel: string;
  reason: string | null;
};
