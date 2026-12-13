import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Flame,
  Heart,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ArcadeCategoryId, ArcadeGameMeta, ArcadeQuestion } from '../../data/arcadeQuestions';

export interface QuizRoundResult {
  category: ArcadeCategoryId;
  score: number;
  accuracy: number;
  streak: number;
}

interface WordwallQuizGameProps {
  game: ArcadeGameMeta;
  highScore: number;
  onSaveHighScore: (category: ArcadeCategoryId, score: number) => void;
  onRoundComplete?: (result: QuizRoundResult) => void;
}

const ROUND_SECONDS = 90;
const MAX_LIVES = 3;

function shuffleQuestions(list: ArcadeQuestion[]): ArcadeQuestion[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function WordwallQuizGame({
  game,
  highScore,
  onSaveHighScore,
  onRoundComplete,
}: WordwallQuizGameProps) {
  const [questions, setQuestions] = useState<ArcadeQuestion[]>(() =>
    shuffleQuestions(game.questions)
  );
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(MAX_LIVES);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [timeLeft, setTimeLeft] = useState(ROUND_SECONDS);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [finished, setFinished] = useState(false);
  const reportedRoundRef = useRef(false);

  const resetGame = useCallback(() => {
    setQuestions(shuffleQuestions(game.questions));
    setIndex(0);
    setScore(0);
    setLives(MAX_LIVES);
    setStreak(0);
    setBestStreak(0);
    setCorrectCount(0);
    setTimeLeft(ROUND_SECONDS);
    setSelectedIdx(null);
    setFinished(false);
    reportedRoundRef.current = false;
  }, [game.questions]);

  useEffect(() => {
    resetGame();
  }, [game.id, resetGame]);

  useEffect(() => {
    if (finished || selectedIdx !== null) return;
    const timer = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          setFinished(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [finished, selectedIdx]);

  const accuracyPct = useMemo(() => {
    const answered = Math.min(
      questions.length,
      finished && lives <= 0 ? index + 1 : index + (selectedIdx !== null ? 1 : 0)
    );
    if (answered === 0) return 0;
    return Math.round((correctCount / Math.max(1, answered)) * 100);
  }, [correctCount, index, questions.length, finished, lives, selectedIdx]);

  useEffect(() => {
    if (finished && !reportedRoundRef.current) {
      reportedRoundRef.current = true;
      if (score > 0) {
        onSaveHighScore(game.id, score);
      }
      onRoundComplete?.({
        category: game.id,
        score,
        accuracy: accuracyPct,
        streak: bestStreak,
      });
    }
  }, [finished, score, game.id, accuracyPct, bestStreak, onSaveHighScore, onRoundComplete]);

  const currentQuestion = questions[index];
  const multiplier = Math.min(3, 1 + Math.floor(streak / 2));

  const handleAnswer = useCallback(
    (optIndex: number) => {
      if (finished || selectedIdx !== null || !currentQuestion) return;
      setSelectedIdx(optIndex);

      if (optIndex === currentQuestion.correctIndex) {
        const nextStreak = streak + 1;
        const earned = 100 * Math.min(3, 1 + Math.floor(streak / 2));
        setScore((prev) => prev + earned);
        setStreak(nextStreak);
        setBestStreak((prev) => Math.max(prev, nextStreak));
        setCorrectCount((prev) => prev + 1);
      } else {
        setStreak(0);
        setLives((prev) => prev - 1);
      }
    },
    [finished, selectedIdx, currentQuestion, streak]
  );

  const handleNext = useCallback(() => {
    if (lives <= 0 || index + 1 >= questions.length) {
      setFinished(true);
      return;
    }
    setIndex((prev) => prev + 1);
    setSelectedIdx(null);
  }, [lives, index, questions.length]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (finished) return;
      if (selectedIdx === null) {
        if (['1', '2', '3', '4'].includes(e.key)) {
          handleAnswer(Number(e.key) - 1);
        }
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [finished, selectedIdx, handleAnswer, handleNext]);

  if (finished || !currentQuestion) {
    const timeBonus = lives > 0 ? timeLeft * 5 : 0;
    const finalTotal = score;
    return (
      <div className="tech-card overflow-hidden bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-[#0F172A] px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#2563EB] to-[#06B6D4] text-white shadow-sm">
              <Award className="h-5 w-5" />
            </span>
            <div>
              <h3 className="font-heading text-lg font-bold text-white">
                Hasil Ronde: {game.shortTitle}
              </h3>
              <p className="font-mono text-[11px] text-[#38BDF8]">
                {lives <= 0
                  ? 'NYAWAMU HABIS — AYO COBA LAGI!'
                  : timeLeft <= 0
                    ? 'WAKTU HABIS!'
                    : 'SEMUA SOAL SELESAI!'}
              </p>
            </div>
          </div>

          <span className="rounded-full border border-[#06B6D4]/40 bg-[#06B6D4]/15 px-3 py-1 font-mono text-xs font-bold text-[#38BDF8]">
            Rekor Terbaik: {Math.max(highScore, finalTotal)} pts
          </span>
        </div>

        <div className="p-6 sm:p-8">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-[#E2E8F0] bg-[#EFF6FF] p-4">
              <span className="font-mono text-[10px] font-bold uppercase text-[#2563EB]">
                Skor Akhir
              </span>
              <p className="font-numeric mt-1 text-2xl font-extrabold text-[#0F172A]">
                {finalTotal}
              </p>
            </div>
            <div className="rounded-xl border border-[#E2E8F0] bg-[#ECFDF5] p-4">
              <span className="font-mono text-[10px] font-bold uppercase text-[#047857]">
                Jawaban Benar
              </span>
              <p className="font-numeric mt-1 text-2xl font-extrabold text-[#0F172A]">
                {correctCount}/{questions.length}
              </p>
            </div>
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
              <span className="font-mono text-[10px] font-bold uppercase text-[#64748B]">
                Akurasi
              </span>
              <p className="font-numeric mt-1 text-2xl font-extrabold text-[#0F172A]">
                {accuracyPct}%
              </p>
            </div>
            <div className="rounded-xl border border-[#E2E8F0] bg-[#ECFEFF] p-4">
              <span className="font-mono text-[10px] font-bold uppercase text-[#0891B2]">
                Best Streak
              </span>
              <p className="font-numeric mt-1 text-2xl font-extrabold text-[#0F172A]">
                {bestStreak}x
              </p>
            </div>
          </div>

          {timeBonus > 0 && (
            <p className="mt-4 rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-2.5 font-mono text-xs text-[#475569]">
              Sisa waktu: <strong>{timeLeft} detik</strong>. Kerjakan terus untuk menambah XP &amp;
              memecahkan rekor terbaikmu!
            </p>
          )}

          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" onClick={resetGame} className="tech-btn-primary px-5 py-3">
              <RotateCcw className="h-4 w-4" />
              Main Lagi (Acak Soal)
            </button>
          </div>
        </div>
      </div>
    );
  }

  const timePct = Math.round((timeLeft / ROUND_SECONDS) * 100);
  const answeredCorrectly = selectedIdx === currentQuestion.correctIndex;

  return (
    <div className="tech-card overflow-hidden bg-white">
      {/* HUD Top Bar */}
      <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3.5 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="rounded-md bg-[#EFF6FF] px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase text-[#2563EB]">
              {game.badge}
            </span>
            <span className="font-numeric text-xs font-bold text-[#475569]">
              Soal {index + 1} / {questions.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Nyawa */}
            <div
              className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1"
              title="Sisa Nyawa"
            >
              {Array.from({ length: MAX_LIVES }).map((_, idx) => (
                <Heart
                  key={idx}
                  className={`h-4 w-4 ${
                    idx < lives ? 'fill-rose-500 text-rose-500' : 'text-slate-200'
                  }`}
                />
              ))}
            </div>

            {/* Streak */}
            <div className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-mono text-xs font-bold text-amber-800">
              <Flame className="h-3.5 w-3.5 text-amber-600" />
              {streak} ({multiplier}x)
            </div>

            {/* Timer */}
            <div
              className={`font-numeric inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold ${
                timeLeft <= 15
                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                  : 'border-[#E2E8F0] bg-white text-[#0F172A]'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              {timeLeft}s
            </div>

            {/* Skor */}
            <div className="font-numeric rounded-lg bg-[#0F172A] px-3 py-1 text-xs font-bold text-[#38BDF8]">
              {score} pts
            </div>
          </div>
        </div>

        {/* Progress Timer Bar */}
        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
          <div
            style={{ width: `${timePct}%` }}
            className={`h-full transition-all duration-500 ${
              timeLeft <= 15 ? 'bg-rose-500' : 'bg-[#2563EB]'
            }`}
          />
        </div>
      </div>

      {/* Question Arena */}
      <div className="p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 rounded-md bg-[#ECFEFF] px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[#0891B2]">
            <Sparkles className="h-3 w-3" />
            {currentQuestion.tag}
          </span>
          <span className="font-mono text-[11px] text-[#64748B]">
            Shortcut keyboard: tombol 1–4
          </span>
        </div>

        <h3 className="mt-3 font-heading text-lg font-bold leading-snug text-[#0F172A] sm:text-xl">
          {currentQuestion.prompt}
        </h3>

        {currentQuestion.code && (
          <pre className="mt-4 overflow-x-auto rounded-xl border border-slate-800 bg-[#0F172A] p-4 font-mono text-xs leading-relaxed text-[#38BDF8] sm:text-sm">
            <code>{currentQuestion.code}</code>
          </pre>
        )}

        {/* Wordwall-style Answer Tiles */}
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {currentQuestion.options.map((opt, optIdx) => {
            const isPicked = selectedIdx === optIdx;
            const isCorrect = optIdx === currentQuestion.correctIndex;

            let tileStyle =
              'border-[#E2E8F0] bg-white text-[#0F172A] hover:border-[#2563EB]/50 hover:bg-[#EFF6FF]/40 hover:shadow-sm';

            if (selectedIdx !== null) {
              if (isCorrect) {
                tileStyle =
                  'border-[#10B981] bg-[#ECFDF5] text-[#065F46] ring-2 ring-[#10B981]/30';
              } else if (isPicked && !isCorrect) {
                tileStyle = 'border-rose-300 bg-rose-50 text-rose-900';
              } else {
                tileStyle = 'border-[#E2E8F0] bg-slate-50 text-slate-400 opacity-75';
              }
            }

            return (
              <button
                key={optIdx}
                type="button"
                disabled={selectedIdx !== null}
                onClick={() => handleAnswer(optIdx)}
                className={`flex items-start gap-3 rounded-xl border p-4 text-left transition-all duration-150 ${tileStyle}`}
              >
                <span className="font-numeric flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-xs font-bold text-[#0F172A]">
                  {optIdx + 1}
                </span>
                <span className="text-sm font-semibold leading-snug">{opt}</span>
              </button>
            );
          })}
        </div>

        {/* Pembahasan Instan */}
        {selectedIdx !== null && (
          <div
            className={`animate-fade-in-up mt-5 rounded-2xl border p-4 ${
              answeredCorrectly
                ? 'border-[#A7F3D0] bg-[#ECFDF5]'
                : 'border-rose-200 bg-rose-50'
            }`}
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                {answeredCorrectly ? (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#10B981]" />
                ) : (
                  <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                )}
                <div>
                  <p className="font-heading text-sm font-bold text-[#0F172A]">
                    {answeredCorrectly
                      ? 'Mantap, Jawaban Benar!'
                      : 'Kurang Tepat — Nyawa Berkurang 1'}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#334155] sm:text-sm">
                    <strong>Pembahasan:</strong> {currentQuestion.explanation}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleNext}
                className="tech-btn-primary shrink-0 px-4 py-2.5 text-xs"
              >
                {lives <= 0 || index + 1 >= questions.length ? 'Lihat Skor Akhir' : 'Lanjut Soal'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
