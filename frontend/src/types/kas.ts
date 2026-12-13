export type PaymentStatus = 'pending' | 'verified' | 'cancelled' | 'rejected';

export type AccountStatus = 'pending' | 'verified' | 'rejected';

export type LearningCategory = 'coding' | 'cyber' | 'ai' | 'network' | 'tfjs';

export interface UserProfile {
  email: string;
  googleName: string;
  avatarUrl: string;
  nim: string;
  accountStatus: AccountStatus;
  xp: number;
  gamesPlayed: number;
  createdAt: string;
  updatedAt?: string;
}

export interface LearningProgressRecord {
  id: string;
  email: string;
  googleName: string;
  category: LearningCategory;
  score: number;
  accuracy: number;
  streak: number;
  badges: string[];
  tfTrainedSamples?: number;
  tfFinalAccuracy?: number;
  createdAt: string;
}

export interface LearningStatsSummary {
  xp: number;
  gamesPlayed: number;
  averageAccuracy: number;
  bestStreak: number;
  bestScores: Record<LearningCategory, number>;
  badges: string[];
}

export interface KasSummary {
  tarifDasar: number;
  totalPemasukanVerified: number;
  totalPengeluaran: number;
  sisaSaldo: number;
  pendingCount: number;
  verifiedCount: number;
  cancelledCount: number;
  rejectedCount: number;
}

export interface KasSettings {
  tarifDasar: number;
  namaAngkatan: string;
}

export interface PublicPayment {
  id: string;
  nama: string;
  nim: string;
  nominal: number;
  kelipatan: number;
  keterangan: string;
  status: PaymentStatus;
  createdAt: string;
  verifiedAt?: string;
  cancelledAt?: string;
}

export interface AdminPayment extends PublicPayment {
  buktiUrl: string;
  userEmail?: string;
  sessionId?: string;
}

export interface ExpenseItem {
  id: string;
  keperluan: string;
  nominal: number;
  tanggal: string;
  notaUrl?: string;
  createdAt: string;
}

export interface AnalyticsEventItem {
  id: string;
  sessionId: string;
  action: string;
  label: string;
  page: string;
  deviceType: 'Mobile' | 'Desktop';
  browser: string;
  nama?: string;
  nim?: string;
  timestamp: string;
}

export interface SheetsSyncStatus {
  configured: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
}

export interface AdminLearningStats {
  totalLearners: number;
  totalGamesPlayed: number;
  averageAccuracy: number;
  totalXpDistributed: number;
  byCategory: Array<{ category: string; count: number }>;
  topLearners: Array<{
    email: string;
    googleName: string;
    nim: string;
    xp: number;
    gamesPlayed: number;
  }>;
}

export interface AdminDashboardData {
  serverTime: string;
  settings: KasSettings;
  sheetsSync?: SheetsSyncStatus;
  summary: KasSummary & {
    uniqueVisitorsToday: number;
    totalActivitiesToday: number;
    totalVisitorsAllTime: number;
    pendingUsersCount: number;
    verifiedUsersCount: number;
    totalUsersCount: number;
  };
  users: UserProfile[];
  payments: AdminPayment[];
  expenses: ExpenseItem[];
  analytics: AnalyticsEventItem[];
  learningStats?: AdminLearningStats;
  sessionPayments: Record<
    string,
    Array<{
      id: string;
      nama: string;
      nim: string;
      nominal: number;
      status: PaymentStatus;
      createdAt: string;
    }>
  >;
  charts: {
    trafficHourly: Array<{
      time: string;
      kunjungan: number;
      interaksi: number;
    }>;
    cashFlowDaily: Array<{
      date: string;
      label: string;
      masuk: number;
      keluar: number;
    }>;
    paymentStatus: Array<{
      name: string;
      value: number;
      color: string;
    }>;
  };
}
