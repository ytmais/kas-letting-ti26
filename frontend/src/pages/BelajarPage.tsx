import {
  Award,
  BrainCircuit,
  Code2,
  Cpu,
  Flame,
  Gamepad2,
  History,
  Loader2,
  LogOut,
  Medal,
  Network,
  ShieldAlert,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { PublicLayout } from '../components/PublicLayout';
import { AccountStatusBadge } from '../components/UserStatusBadge';
import { WordwallQuizGame, type QuizRoundResult } from '../components/games/WordwallQuizGame';
import { useAuth } from '../context/AuthContext';
import { ARCADE_GAMES, type ArcadeCategoryId } from '../data/arcadeQuestions';
import { useTrackPageView } from '../hooks/useAnalytics';
import {
  ApiUnauthorizedError,
  fetchLearningProgress,
  saveLearningProgress,
} from '../services/kasApi';
import type {
  LearningCategory,
  LearningProgressRecord,
  LearningStatsSummary,
} from '../types/kas';
import { formatDateTime } from '../utils/format';

const TensorFlowSketchGame = lazy(() =>
  import('../components/games/TensorFlowSketchGame').then((m) => ({
    default: m.TensorFlowSketchGame,
  }))
);

type BelajarTabId = ArcadeCategoryId | 'tfjs';

const HIGH_SCORES_KEY = 'kas_ti26_arcade_high_scores_v1';

type HighScoreMap = Record<BelajarTabId, number>;

const DEFAULT_HIGH_SCORES: HighScoreMap = {
  coding: 0,
  cyber: 0,
  ai: 0,
  network: 0,
  tfjs: 0,
};

function loadHighScores(): HighScoreMap {
  try {
    const raw = localStorage.getItem(HIGH_SCORES_KEY);
    if (!raw) return DEFAULT_HIGH_SCORES;
    const parsed = JSON.parse(raw) as Partial<HighScoreMap>;
    return { ...DEFAULT_HIGH_SCORES, ...parsed };
  } catch {
    return DEFAULT_HIGH_SCORES;
  }
}

const CATEGORY_LABELS: Record<LearningCategory, string> = {
  coding: 'Codingan Dasar',
  cyber: 'Cybersecurity',
  ai: 'AI Dasar',
  network: 'IT & Jaringan',
  tfjs: 'TensorFlow.js AI',
};

const TABS: Array<{
  id: BelajarTabId;
  label: string;
  badge: string;
  icon: typeof Code2;
}> = [
  { id: 'coding', label: 'Codingan Dasar', badge: 'Wordwall', icon: Code2 },
  { id: 'cyber', label: 'Cybersecurity', badge: 'Wordwall', icon: ShieldAlert },
  { id: 'ai', label: 'AI Dasar', badge: 'Wordwall', icon: BrainCircuit },
  { id: 'network', label: 'IT & Jaringan', badge: 'Wordwall', icon: Network },
  { id: 'tfjs', label: 'TensorFlow.js AI', badge: 'Neural Sketch', icon: Cpu },
];

function isValidTab(value: string | null): value is BelajarTabId {
  return (
    value === 'coding' ||
    value === 'cyber' ||
    value === 'ai' ||
    value === 'network' ||
    value === 'tfjs'
  );
}

export function BelajarPage() {
  useTrackPageView('/belajar', 'Membuka halaman Belajar & IT Arcade');
  const { user, userToken, logout, refreshUser } = useAuth();

  const [searchParams, setSearchParams] = useSearchParams();
  const initialParam = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<BelajarTabId>(
    isValidTab(initialParam) ? initialParam : 'coding'
  );
  const [highScores, setHighScores] = useState<HighScoreMap>(() => loadHighScores());

  const [stats, setStats] = useState<LearningStatsSummary | null>(null);
  const [records, setRecords] = useState<LearningProgressRecord[]>([]);
  const [loadingProgress, setLoadingProgress] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);

  const loadProgress = useCallback(async () => {
    if (!userToken) {
      setStats(null);
      setRecords([]);
      return;
    }
    setLoadingProgress(true);
    try {
      const data = await fetchLearningProgress(userToken);
      setStats(data.stats);
      setRecords(data.records || []);
      if (data.stats?.bestScores) {
        setHighScores((prev) => ({
          coding: Math.max(prev.coding, data.stats.bestScores.coding || 0),
          cyber: Math.max(prev.cyber, data.stats.bestScores.cyber || 0),
          ai: Math.max(prev.ai, data.stats.bestScores.ai || 0),
          network: Math.max(prev.network, data.stats.bestScores.network || 0),
          tfjs: Math.max(prev.tfjs, data.stats.bestScores.tfjs || 0),
        }));
      }
    } catch (err) {
      if (err instanceof ApiUnauthorizedError) {
        logout();
      }
    } finally {
      setLoadingProgress(false);
    }
  }, [userToken, logout]);

  useEffect(() => {
    void loadProgress();
  }, [loadProgress]);

  useEffect(() => {
    const param = searchParams.get('tab');
    if (isValidTab(param) && param !== activeTab) {
      setActiveTab(param);
    }
  }, [searchParams, activeTab]);

  const handleSelectTab = (tab: BelajarTabId) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  const handleSaveHighScore = useCallback((tab: BelajarTabId, score: number) => {
    setHighScores((prev) => {
      if (score <= prev[tab]) return prev;
      const next = { ...prev, [tab]: score };
      try {
        localStorage.setItem(HIGH_SCORES_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  }, []);

  const persistToCloud = useCallback(
    async (payload: {
      category: LearningCategory;
      score: number;
      accuracy: number;
      streak: number;
      badges?: string[];
      tfTrainedSamples?: number;
      tfFinalAccuracy?: number;
    }) => {
      if (!userToken) return;
      try {
        const res = await saveLearningProgress(userToken, payload);
        setSaveToast(`+${res.xpEarned} XP tersimpan ke Track Record!`);
        window.setTimeout(() => setSaveToast(null), 3500);
        await Promise.all([loadProgress(), refreshUser()]);
      } catch (err) {
        if (err instanceof ApiUnauthorizedError) logout();
      }
    },
    [userToken, loadProgress, refreshUser, logout]
  );

  const handleWordwallComplete = useCallback(
    (result: QuizRoundResult) => {
      const earnedBadges: string[] = [];
      if (result.accuracy >= 90) earnedBadges.push('Precision Mind');
      if (result.streak >= 5) earnedBadges.push('Hot Streak 5x');
      if (result.category === 'cyber' && result.score >= 400) earnedBadges.push('Cyber Defender');
      void persistToCloud({
        category: result.category,
        score: result.score,
        accuracy: result.accuracy,
        streak: result.streak,
        badges: earnedBadges,
      });
    },
    [persistToCloud]
  );

  const handleTfTrainingComplete = useCallback(
    (info: { samplesCount: number; finalAccuracy: number }) => {
      void persistToCloud({
        category: 'tfjs',
        score: Math.max(50, info.finalAccuracy * 2),
        accuracy: info.finalAccuracy,
        streak: 1,
        badges: info.finalAccuracy >= 75 ? ['Neural Trainer'] : [],
        tfTrainedSamples: info.samplesCount,
        tfFinalAccuracy: info.finalAccuracy,
      });
    },
    [persistToCloud]
  );

  const handleTfChallengeComplete = useCallback(
    (info: { score: number; streak: number; accuracy: number }) => {
      void persistToCloud({
        category: 'tfjs',
        score: info.score,
        accuracy: info.accuracy,
        streak: info.streak,
        badges: info.score >= 300 ? ['Neural Trainer'] : [],
      });
    },
    [persistToCloud]
  );

  const totalArcadeScore =
    highScores.coding +
    highScores.cyber +
    highScores.ai +
    highScores.network +
    highScores.tfjs;

  return (
    <PublicLayout>
      {/* Header */}
      <div className="animate-fade-in-up mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#06B6D4]/30 bg-[#ECFEFF] px-3 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#0891B2]">
            <Gamepad2 className="h-3.5 w-3.5" />
            IT Arcade TI &apos;26 &bull; 100% Client-Side
          </span>
          <h1 className="mt-2.5 font-heading text-2xl font-extrabold tracking-tight text-[#0F172A] sm:text-3xl">
            Zona Belajar &amp; Game Interaktif IT
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Asah logika ngoding, cybersecurity, jaringan, hingga latih Neural Network TensorFlow.js
            langsung di browsermu.
          </p>
        </div>

        <div className="inline-flex items-center gap-2.5 self-start rounded-xl border border-[#E2E8F0] bg-white px-4 py-2 shadow-sm">
          <Trophy className="h-4 w-4 text-amber-500" />
          <div>
            <span className="block font-mono text-[10px] font-bold uppercase text-[#64748B]">
              Total Poin Rekor
            </span>
            <span className="font-numeric text-sm font-extrabold text-[#2563EB]">
              {totalArcadeScore} pts
            </span>
          </div>
        </div>
      </div>

      {/* Toast Notification saat XP tersimpan */}
      {saveToast && (
        <div className="animate-fade-in-up mb-4 flex items-center gap-2 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-2.5 text-xs font-bold text-[#047857] shadow-sm">
          <Sparkles className="h-4 w-4 text-[#10B981]" />
          {saveToast}
        </div>
      )}

      {/* Panel Track Record Belajar Saya atau Ajakan Login Ringan */}
      {user && userToken ? (
        <section className="tech-card animate-fade-in-up mb-5 overflow-hidden bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-[#0F172A] px-5 py-3.5 text-white">
            <div className="flex items-center gap-2.5">
              <Medal className="h-5 w-5 text-[#38BDF8]" />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-heading text-sm font-bold text-white">
                    Track Record Belajar Saya &bull; {user.googleName}
                  </h2>
                  <span className="rounded-md bg-white/95 px-2 py-0.5">
                    <AccountStatusBadge status={user.accountStatus} compact />
                  </span>
                </div>
                <p className="font-mono text-[10px] text-slate-400">{user.email}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {loadingProgress && <Loader2 className="h-4 w-4 animate-spin text-[#38BDF8]" />}
              <button
                type="button"
                onClick={logout}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-400/40 bg-rose-500/15 px-2.5 py-1 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25"
                aria-label="Keluar akun"
              >
                <LogOut className="h-3.5 w-3.5" />
                Keluar
              </button>
            </div>
          </div>

          <div className="p-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-[#E2E8F0] bg-[#EFF6FF] p-3.5">
                <span className="font-mono text-[10px] font-bold uppercase text-[#2563EB]">
                  Total XP
                </span>
                <p className="font-numeric mt-1 text-xl font-extrabold text-[#0F172A]">
                  {stats?.xp ?? user.xp} XP
                </p>
              </div>
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                <span className="font-mono text-[10px] font-bold uppercase text-[#64748B]">
                  Sesi Dimainkan
                </span>
                <p className="font-numeric mt-1 text-xl font-extrabold text-[#0F172A]">
                  {stats?.gamesPlayed ?? user.gamesPlayed}x
                </p>
              </div>
              <div className="rounded-xl border border-[#E2E8F0] bg-[#ECFDF5] p-3.5">
                <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-[#047857]">
                  <Target className="h-3 w-3" />
                  Rata-rata Akurasi
                </span>
                <p className="font-numeric mt-1 text-xl font-extrabold text-[#0F172A]">
                  {stats?.averageAccuracy ?? 0}%
                </p>
              </div>
              <div className="rounded-xl border border-[#E2E8F0] bg-[#ECFEFF] p-3.5">
                <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-[#0891B2]">
                  <Flame className="h-3 w-3" />
                  Best Streak
                </span>
                <p className="font-numeric mt-1 text-xl font-extrabold text-[#0F172A]">
                  {stats?.bestStreak ?? 0}x
                </p>
              </div>
            </div>

            {/* Badges & Recent History */}
            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 lg:col-span-5">
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#475569]">
                  <Award className="h-3.5 w-3.5 text-[#2563EB]" />
                  Lencana Terkumpul ({stats?.badges?.length ?? 0})
                </span>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {stats?.badges && stats.badges.length > 0 ? (
                    stats.badges.map((b) => (
                      <span
                        key={b}
                        className="inline-flex items-center gap-1 rounded-full border border-[#2563EB]/20 bg-[#EFF6FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#1D4ED8]"
                      >
                        <Sparkles className="h-2.5 w-2.5 text-[#06B6D4]" />
                        {b}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-[#64748B]">
                      Selesaikan minimal 1 kuis atau latih model TensorFlow.js untuk membuka lencana!
                    </span>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 lg:col-span-7">
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#475569]">
                  <History className="h-3.5 w-3.5 text-[#06B6D4]" />
                  Aktivitas Latihan Terbaru
                </span>
                {records.length === 0 ? (
                  <p className="mt-2 text-xs text-[#64748B]">
                    Belum ada riwayat latihan tersimpan di akun Anda.
                  </p>
                ) : (
                  <div className="mt-2 flex flex-col gap-1.5">
                    {records.slice(0, 3).map((rec) => (
                      <div
                        key={rec.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[#0F172A]">
                            {CATEGORY_LABELS[rec.category]}
                          </span>
                          {rec.tfTrainedSamples ? (
                            <span className="font-mono text-[10px] text-[#0891B2]">
                              ({rec.tfTrainedSamples} sampel • Akurasi {rec.tfFinalAccuracy ?? rec.accuracy}%)
                            </span>
                          ) : (
                            <span className="font-mono text-[10px] text-[#64748B]">
                              Akurasi {rec.accuracy}% • Streak {rec.streak}x
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-numeric font-bold text-[#2563EB]">
                            {rec.score} pts
                          </span>
                          <span className="font-numeric text-[10px] text-[#94A3B8]">
                            {formatDateTime(rec.createdAt)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      ) : (
        <div className="tech-card animate-fade-in-up mb-5 flex flex-col justify-between gap-3 bg-gradient-to-r from-[#EFF6FF] via-white to-[#ECFEFF] p-4 sm:flex-row sm:items-center">
          <div>
            <p className="font-heading text-sm font-bold text-[#0F172A]">
              Mode Tamu Aktif — Masuk untuk Menyimpan Track Record &amp; Lencana!
            </p>
            <p className="text-xs text-[#64748B]">
              Anda tetap bisa bermain langsung tanpa login, atau masuk akun mahasiswa agar skor,
              akurasi, streak, XP, dan latihan TensorFlow.js tersimpan otomatis.
            </p>
          </div>
          <div className="shrink-0">
            <GoogleSignInButton compact label="Masuk / Daftar" />
          </div>
        </div>
      )}

      {/* Tab Selector */}
      <div className="tech-card animate-fade-in-up mb-5 flex flex-wrap gap-2 bg-white p-3">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleSelectTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all duration-150 sm:text-sm ${
                active
                  ? tab.id === 'tfjs'
                    ? 'border-[#0F172A] bg-[#0F172A] text-[#38BDF8] shadow-sm'
                    : 'border-[#2563EB] bg-[#2563EB] text-white shadow-sm'
                  : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:border-[#CBD5E1] hover:text-[#0F172A]'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{tab.label}</span>
              <span
                className={`font-numeric rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                  active ? 'bg-white/15 text-white' : 'border border-[#E2E8F0] bg-white text-[#64748B]'
                }`}
              >
                {highScores[tab.id] > 0 ? `${highScores[tab.id]}p` : tab.badge}
              </span>
            </button>
          );
        })}
      </div>

      {/* Game Stage */}
      <div className="animate-fade-in-up" style={{ animationDelay: '60ms' }}>
        {activeTab === 'tfjs' ? (
          <Suspense
            fallback={
              <div className="tech-card flex flex-col items-center justify-center bg-white p-12 text-center">
                <Loader2 className="h-8 w-8 animate-spin text-[#2563EB]" />
                <p className="mt-3 font-mono text-xs font-bold text-[#0F172A]">
                  Memuat modul TensorFlow.js secara dinamis...
                </p>
              </div>
            }
          >
            <TensorFlowSketchGame
              highScore={highScores.tfjs}
              onSaveHighScore={(score) => handleSaveHighScore('tfjs', score)}
              onTrainingComplete={handleTfTrainingComplete}
              onChallengeComplete={handleTfChallengeComplete}
            />
          </Suspense>
        ) : (
          <WordwallQuizGame
            game={ARCADE_GAMES[activeTab]}
            highScore={highScores[activeTab]}
            onSaveHighScore={(cat, score) => handleSaveHighScore(cat, score)}
            onRoundComplete={handleWordwallComplete}
          />
        )}
      </div>
    </PublicLayout>
  );
}
