export type PaymentStatus = 'pending' | 'verified' | 'cancelled' | 'rejected';

export type AccountStatus = 'pending' | 'verified' | 'rejected';

export type LearningCategory = 'coding' | 'cyber' | 'ai' | 'network' | 'tfjs';

export interface UserRecord {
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

export interface PaymentRecord {
  id: string;
  nama: string;
  nim: string;
  nominal: number;
  kelipatan: number;
  keterangan: string;
  buktiUrl: string;
  status: PaymentStatus;
  userEmail?: string;
  sessionId?: string;
  createdAt: string;
  verifiedAt?: string;
  cancelledAt?: string;
}

export interface ExpenseRecord {
  id: string;
  keperluan: string;
  nominal: number;
  tanggal: string;
  notaUrl?: string;
  createdAt: string;
}

export interface AnalyticsEvent {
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

export interface KasSettings {
  tarifDasar: number;
  namaAngkatan: string;
}

export interface DatabaseSchema {
  settings: KasSettings;
  users: UserRecord[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  learningProgress: LearningProgressRecord[];
  analytics: AnalyticsEvent[];
}
