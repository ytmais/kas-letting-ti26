import type * as TF from '@tensorflow/tfjs';
import {
  BrainCircuit,
  Clock,
  Eraser,
  Loader2,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Trophy,
  Wand2,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';

interface TensorFlowSketchGameProps {
  highScore: number;
  onSaveHighScore: (score: number) => void;
  onTrainingComplete?: (info: { samplesCount: number; finalAccuracy: number }) => void;
  onChallengeComplete?: (info: { score: number; streak: number; accuracy: number }) => void;
}

type SymbolClassId = 0 | 1 | 2 | 3;

interface SymbolMeta {
  id: SymbolClassId;
  code: string;
  label: string;
  hint: string;
  bg: string;
}

const SYMBOLS: SymbolMeta[] = [
  {
    id: 0,
    code: '0',
    label: 'Biner 0',
    hint: 'Gambar lingkaran penuh seperti huruf O',
    bg: 'border-[#2563EB] bg-[#EFF6FF]',
  },
  {
    id: 1,
    code: '1',
    label: 'Biner 1',
    hint: 'Gambar garis lurus tegak ke bawah',
    bg: 'border-[#06B6D4] bg-[#ECFEFF]',
  },
  {
    id: 2,
    code: 'AND',
    label: 'Gerbang AND',
    hint: 'Gambar bentuk huruf D (garis kiri + lengkung kanan)',
    bg: 'border-[#10B981] bg-[#ECFDF5]',
  },
  {
    id: 3,
    code: 'NOT',
    label: 'Gerbang NOT',
    hint: 'Gambar segitiga △',
    bg: 'border-amber-400 bg-amber-50',
  },
];

interface TrainingSample {
  id: string;
  classId: SymbolClassId;
  features: number[];
  thumbUrl: string;
}

interface EpochMetric {
  epoch: number;
  loss: number;
  acc: number;
}

const GRID_SIZE = 20;
const CANVAS_SIZE = 220;

function extractNormalizedFeatures(sourceCanvas: HTMLCanvasElement): {
  features: number[];
  hasInk: boolean;
} {
  const ctx = sourceCanvas.getContext('2d');
  if (!ctx) return { features: new Array(GRID_SIZE * GRID_SIZE).fill(0), hasInk: false };

  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const imgData = ctx.getImageData(0, 0, w, h).data;

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const brightness = (imgData[idx] + imgData[idx + 1] + imgData[idx + 2]) / 3;
      if (brightness < 210) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX === -1) {
    return { features: new Array(GRID_SIZE * GRID_SIZE).fill(0), hasInk: false };
  }

  const boxW = Math.max(8, maxX - minX + 1);
  const boxH = Math.max(8, maxY - minY + 1);
  const targetInner = 16;
  const scale = Math.min(targetInner / boxW, targetInner / boxH);
  const drawW = boxW * scale;
  const drawH = boxH * scale;
  const offsetX = (GRID_SIZE - drawW) / 2;
  const offsetY = (GRID_SIZE - drawH) / 2;

  const off = document.createElement('canvas');
  off.width = GRID_SIZE;
  off.height = GRID_SIZE;
  const offCtx = off.getContext('2d');
  if (!offCtx) return { features: new Array(GRID_SIZE * GRID_SIZE).fill(0), hasInk: false };

  offCtx.fillStyle = '#FFFFFF';
  offCtx.fillRect(0, 0, GRID_SIZE, GRID_SIZE);
  offCtx.drawImage(sourceCanvas, minX, minY, boxW, boxH, offsetX, offsetY, drawW, drawH);

  const scaled = offCtx.getImageData(0, 0, GRID_SIZE, GRID_SIZE).data;
  const features: number[] = [];
  for (let i = 0; i < scaled.length; i += 4) {
    const gray = (scaled[i] + scaled[i + 1] + scaled[i + 2]) / 3;
    features.push(Math.max(0, Math.min(1, (255 - gray) / 255)));
  }

  return { features, hasInk: true };
}

function drawSyntheticSymbol(classId: SymbolClassId, variantSeed: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = CANVAS_SIZE;
  c.height = CANVAS_SIZE;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 14 + (variantSeed % 3) * 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const jx = ((variantSeed * 17) % 24) - 12;
  const jy = ((variantSeed * 29) % 24) - 12;
  const rScale = 0.85 + (variantSeed % 5) * 0.06;

  ctx.beginPath();
  if (classId === 0) {
    ctx.ellipse(110 + jx, 110 + jy, 54 * rScale, 62 * rScale, 0, 0, Math.PI * 2);
  } else if (classId === 1) {
    ctx.moveTo(110 + jx, 42 + jy * 0.5);
    ctx.lineTo(110 + jx * 0.7, 178 + jy * 0.5);
  } else if (classId === 2) {
    const left = 65 + jx * 0.5;
    const top = 55 + jy * 0.5;
    const h = 110 * rScale;
    const w = 65 * rScale;
    ctx.moveTo(left, top);
    ctx.lineTo(left, top + h);
    ctx.lineTo(left + w * 0.35, top + h);
    ctx.arc(left + w * 0.35, top + h / 2, h / 2, Math.PI / 2, -Math.PI / 2, true);
    ctx.lineTo(left, top);
  } else {
    const cx = 110 + jx * 0.5;
    const topY = 50 + jy * 0.5;
    const botY = 165 + jy * 0.5;
    const halfW = 60 * rScale;
    ctx.moveTo(cx, topY);
    ctx.lineTo(cx + halfW, botY);
    ctx.lineTo(cx - halfW, botY);
    ctx.closePath();
  }
  ctx.stroke();
  return c;
}

export function TensorFlowSketchGame({
  highScore,
  onSaveHighScore,
  onTrainingComplete,
  onChallengeComplete,
}: TensorFlowSketchGameProps) {
  const tfRef = useRef<typeof TF | null>(null);
  const modelRef = useRef<TF.LayersModel | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const reportedChallengeRef = useRef(false);

  const [tfReady, setTfReady] = useState(false);
  const [tfLoading, setTfLoading] = useState(true);
  const [tfBackend, setTfBackend] = useState('');
  const [tfError, setTfError] = useState<string | null>(null);

  const [selectedClass, setSelectedClass] = useState<SymbolClassId>(0);
  const [samples, setSamples] = useState<TrainingSample[]>([]);
  const [training, setTraining] = useState(false);
  const [metrics, setMetrics] = useState<EpochMetric[]>([]);
  const [modelTrained, setModelTrained] = useState(false);

  const [predictions, setPredictions] = useState<number[] | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [challengeActive, setChallengeActive] = useState(false);
  const [challengeTarget, setChallengeTarget] = useState<SymbolClassId>(0);
  const [challengeScore, setChallengeScore] = useState(0);
  const [challengeStreak, setChallengeStreak] = useState(0);
  const [challengeBestStreak, setChallengeBestStreak] = useState(0);
  const [challengeAttempts, setChallengeAttempts] = useState(0);
  const [challengeHits, setChallengeHits] = useState(0);
  const [challengeTime, setChallengeTime] = useState(45);
  const [challengeFinished, setChallengeFinished] = useState(false);

  useEffect(() => {
    let active = true;

    async function initTensorFlow() {
      setTfLoading(true);
      try {
        const tf = await import('@tensorflow/tfjs');
        await tf.ready();
        if (!active) return;
        tfRef.current = tf;
        setTfBackend(tf.getBackend() || 'cpu');
        setTfReady(true);
      } catch (err) {
        if (!active) return;
        setTfError(err instanceof Error ? err.message : 'Gagal memuat TensorFlow.js.');
      } finally {
        if (active) setTfLoading(false);
      }
    }

    void initTensorFlow();

    return () => {
      active = false;
      if (modelRef.current) {
        modelRef.current.dispose();
        modelRef.current = null;
      }
    };
  }, []);

  const clearCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    setPredictions(null);
  }, []);

  useEffect(() => {
    clearCanvas();
  }, [clearCanvas]);

  useEffect(() => {
    if (!challengeActive || challengeFinished) return;
    const id = window.setInterval(() => {
      setChallengeTime((prev) => {
        if (prev <= 1) {
          setChallengeFinished(true);
          setChallengeActive(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [challengeActive, challengeFinished]);

  useEffect(() => {
    if (challengeFinished && !reportedChallengeRef.current) {
      reportedChallengeRef.current = true;
      if (challengeScore > 0) {
        onSaveHighScore(challengeScore);
      }
      const acc =
        challengeAttempts > 0 ? Math.round((challengeHits / challengeAttempts) * 100) : 0;
      onChallengeComplete?.({
        score: challengeScore,
        streak: challengeBestStreak,
        accuracy: acc,
      });
    }
  }, [
    challengeFinished,
    challengeScore,
    challengeBestStreak,
    challengeAttempts,
    challengeHits,
    onSaveHighScore,
    onChallengeComplete,
  ]);

  const getPointerPos = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pos = getPointerPos(e);
    isDrawingRef.current = true;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const pos = getPointerPos(e);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    isDrawingRef.current = false;
  };

  const handleSaveSample = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { features, hasInk } = extractNormalizedFeatures(canvas);
    if (!hasInk) {
      setStatusMsg('Gambar sesuatu di kanvas terlebih dahulu sebelum menyimpan sampel!');
      return;
    }

    const thumbUrl = canvas.toDataURL('image/png');
    setSamples((prev) => [
      ...prev,
      {
        id: `smp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        classId: selectedClass,
        features,
        thumbUrl,
      },
    ]);
    setStatusMsg(`Sampel "${SYMBOLS[selectedClass].code}" ditambahkan ke dataset latih.`);
    clearCanvas();
  };

  const handleGenerateStarterSamples = () => {
    const generated: TrainingSample[] = [];
    for (const sym of SYMBOLS) {
      for (let v = 0; v < 5; v++) {
        const c = drawSyntheticSymbol(sym.id, v + 1);
        const { features } = extractNormalizedFeatures(c);
        generated.push({
          id: `auto_${sym.id}_${v}_${Date.now()}`,
          classId: sym.id,
          features,
          thumbUrl: c.toDataURL('image/png'),
        });
      }
    }
    setSamples((prev) => [...prev, ...generated]);
    setStatusMsg(
      '20 sampel starter (5 per simbol) ditambahkan! Sekarang klik "Latih Neural Network".'
    );
  };

  const handleClearSamples = () => {
    setSamples([]);
    setMetrics([]);
    setModelTrained(false);
    setChallengeActive(false);
    setStatusMsg('Dataset dibersihkan.');
  };

  const countsByClass = SYMBOLS.map((s) => samples.filter((item) => item.classId === s.id).length);
  const canTrain = countsByClass.every((c) => c >= 2) && tfReady && !training;

  const handleTrainModel = async () => {
    const tf = tfRef.current;
    if (!tf || !canTrain) return;

    setTraining(true);
    setMetrics([]);
    setPredictions(null);
    setStatusMsg('Melatih Neural Network di browser...');

    try {
      if (modelRef.current) {
        modelRef.current.dispose();
        modelRef.current = null;
      }

      const model = tf.sequential();
      model.add(
        tf.layers.dense({
          inputShape: [GRID_SIZE * GRID_SIZE],
          units: 48,
          activation: 'relu',
        })
      );
      model.add(tf.layers.dropout({ rate: 0.15 }));
      model.add(
        tf.layers.dense({
          units: SYMBOLS.length,
          activation: 'softmax',
        })
      );

      model.compile({
        optimizer: tf.train.adam(0.012),
        loss: 'categoricalCrossentropy',
        metrics: ['accuracy'],
      });

      const xsData = samples.map((s) => s.features);
      const ysIndices = samples.map((s) => s.classId);

      const xs = tf.tensor2d(xsData);
      const ys = tf.oneHot(tf.tensor1d(ysIndices, 'int32'), SYMBOLS.length);

      const collected: EpochMetric[] = [];

      await model.fit(xs, ys, {
        epochs: 22,
        shuffle: true,
        batchSize: Math.min(16, samples.length),
        callbacks: {
          onEpochEnd: (epoch, logs) => {
            const accVal = typeof logs?.acc === 'number' ? logs.acc : (logs?.accuracy as number) ?? 0;
            const lossVal = typeof logs?.loss === 'number' ? logs.loss : 0;
            collected.push({
              epoch: epoch + 1,
              loss: Number(lossVal.toFixed(3)),
              acc: Number((accVal * 100).toFixed(1)),
            });
            setMetrics([...collected]);
          },
        },
      });

      xs.dispose();
      ys.dispose();
      modelRef.current = model;
      setModelTrained(true);

      const lastAcc = collected.length > 0 ? Math.round(collected[collected.length - 1].acc) : 0;
      onTrainingComplete?.({
        samplesCount: samples.length,
        finalAccuracy: lastAcc,
      });

      setStatusMsg(
        'Model TensorFlow.js selesai dilatih! Coba gambar simbol di kanvas atau mulai Mode Tantangan AI.'
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Gagal melatih model TensorFlow.js.');
    } finally {
      setTraining(false);
    }
  };

  const predictCurrentCanvas = (): SymbolClassId | null => {
    const tf = tfRef.current;
    const model = modelRef.current;
    const canvas = canvasRef.current;
    if (!tf || !model || !canvas) return null;

    const { features, hasInk } = extractNormalizedFeatures(canvas);
    if (!hasInk) {
      setStatusMsg('Gambar simbol di kanvas dulu sebelum menebak!');
      return null;
    }

    const probs = tf.tidy(() => {
      const input = tf.tensor2d([features]);
      const output = model.predict(input) as TF.Tensor;
      return Array.from(output.dataSync());
    });

    setPredictions(probs);
    let bestIdx: SymbolClassId = 0;
    for (let i = 1; i < probs.length; i++) {
      if (probs[i] > probs[bestIdx]) bestIdx = i as SymbolClassId;
    }
    return bestIdx;
  };

  const handlePredictFree = () => {
    const guessed = predictCurrentCanvas();
    if (guessed !== null) {
      setStatusMsg(`AI menebak simbol "${SYMBOLS[guessed].code}"!`);
    }
  };

  const pickNextTarget = (prev?: SymbolClassId): SymbolClassId => {
    const choices = [0, 1, 2, 3].filter((c) => c !== prev) as SymbolClassId[];
    return choices[Math.floor(Math.random() * choices.length)];
  };

  const startChallengeMode = () => {
    if (!modelTrained) return;
    clearCanvas();
    reportedChallengeRef.current = false;
    setChallengeScore(0);
    setChallengeStreak(0);
    setChallengeBestStreak(0);
    setChallengeAttempts(0);
    setChallengeHits(0);
    setChallengeTime(45);
    setChallengeFinished(false);
    setChallengeTarget(pickNextTarget());
    setChallengeActive(true);
    setStatusMsg('Tantangan AI dimulai! Gambar simbol yang diminta lalu klik "Tebak AI!".');
  };

  const handleChallengeSubmit = () => {
    if (!challengeActive) return;
    const guessed = predictCurrentCanvas();
    if (guessed === null) return;

    setChallengeAttempts((prev) => prev + 1);

    if (guessed === challengeTarget) {
      const nextStreak = challengeStreak + 1;
      const earned = 100 + challengeStreak * 25;
      setChallengeHits((prev) => prev + 1);
      setChallengeScore((prev) => prev + earned);
      setChallengeStreak(nextStreak);
      setChallengeBestStreak((prev) => Math.max(prev, nextStreak));
      setStatusMsg(
        `TEPAT! AI mengenali "${SYMBOLS[challengeTarget].code}" (+${earned} pts). Lanjut simbol berikutnya!`
      );
      setChallengeTarget(pickNextTarget(challengeTarget));
      clearCanvas();
    } else {
      setChallengeStreak(0);
      setStatusMsg(
        `AI masih menebak "${SYMBOLS[guessed].code}", bukan "${SYMBOLS[challengeTarget].code}". Coba gambar lebih jelas!`
      );
    }
  };

  const chartPoints = (() => {
    if (metrics.length === 0) return { accPath: '', lossPath: '' };
    const W = 280;
    const H = 90;
    const maxEpoch = Math.max(1, metrics.length - 1);
    const maxLoss = Math.max(1.5, ...metrics.map((m) => m.loss));

    const accCoords = metrics.map((m, i) => {
      const x = (i / maxEpoch) * W;
      const y = H - (Math.min(100, m.acc) / 100) * (H - 10) - 5;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });

    const lossCoords = metrics.map((m, i) => {
      const x = (i / maxEpoch) * W;
      const y = H - (Math.min(maxLoss, m.loss) / maxLoss) * (H - 10) - 5;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });

    return {
      accPath: `M ${accCoords.join(' L ')}`,
      lossPath: `M ${lossCoords.join(' L ')}`,
    };
  })();

  const latestMetric = metrics[metrics.length - 1];

  return (
    <div className="space-y-5">
      <div className="tech-card overflow-hidden bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-[#0F172A] px-5 py-4 text-white">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#2563EB] to-[#06B6D4] text-white shadow-sm">
              <BrainCircuit className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-heading text-base font-bold text-white sm:text-lg">
                AI Neural Sketch &amp; Logic Gate Trainer
              </h2>
              <p className="text-xs text-slate-300">
                Latih Neural Network <code className="text-[#38BDF8]">tf.sequential()</code>{' '}
                langsung di browser tanpa beban server!
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {tfLoading ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 font-mono text-[11px] font-semibold text-amber-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Memuat TensorFlow.js...
              </span>
            ) : tfReady ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#10B981]/40 bg-[#10B981]/15 px-3 py-1 font-mono text-[11px] font-semibold text-[#34D399]">
                <span className="h-2 w-2 rounded-full bg-[#10B981]" />
                TF.js Aktif ({tfBackend.toUpperCase()})
              </span>
            ) : (
              <span className="rounded-full border border-rose-500/40 bg-rose-950 px-3 py-1 font-mono text-[11px] font-semibold text-rose-200">
                {tfError || 'TF.js gagal dimuat'}
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 p-5 lg:grid-cols-12">
          {/* Kolom Kiri */}
          <div className="space-y-4 lg:col-span-5">
            {challengeActive ? (
              <div className="rounded-2xl border border-[#06B6D4]/40 bg-[#ECFEFF] p-4 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#0891B2]">
                    MODE TANTANGAN AI
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-numeric inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2 py-0.5 text-xs font-bold text-[#0F172A]">
                      <Clock className="h-3 w-3" />
                      {challengeTime}s
                    </span>
                    <span className="font-numeric rounded-md bg-[#0F172A] px-2 py-0.5 text-xs font-bold text-[#38BDF8]">
                      {challengeScore} pts
                    </span>
                  </div>
                </div>
                <p className="mt-2 font-heading text-lg font-extrabold text-[#0F172A]">
                  Gambar simbol: {SYMBOLS[challengeTarget].code} ({SYMBOLS[challengeTarget].label})
                </p>
                <p className="text-xs font-medium text-[#475569]">
                  {SYMBOLS[challengeTarget].hint}
                </p>
              </div>
            ) : (
              <div>
                <label className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                  1. Pilih Label Simbol untuk Sampel Latih
                </label>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {SYMBOLS.map((sym, i) => {
                    const active = selectedClass === sym.id;
                    return (
                      <button
                        key={sym.id}
                        type="button"
                        onClick={() => setSelectedClass(sym.id)}
                        className={`rounded-xl border px-3 py-2 text-left transition ${
                          active
                            ? `${sym.bg} shadow-sm`
                            : 'border-[#E2E8F0] bg-white hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-heading text-sm font-extrabold text-[#0F172A]">
                            {sym.code}
                          </span>
                          <span className="font-numeric rounded border border-[#E2E8F0] bg-white px-1.5 py-0.5 text-[10px] font-bold text-[#475569]">
                            {countsByClass[i]} sampel
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#64748B]">{sym.label}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Canvas Container */}
            <div className="flex flex-col items-center rounded-2xl border border-[#E2E8F0] bg-[#F4F7FB] p-4">
              <canvas
                ref={canvasRef}
                width={CANVAS_SIZE}
                height={CANVAS_SIZE}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerUp}
                className="h-[220px] w-[220px] cursor-crosshair touch-none rounded-xl border border-[#CBD5E1] bg-white shadow-sm"
              />
              <p className="mt-2 text-center font-mono text-[11px] text-[#64748B]">
                {challengeActive
                  ? 'Gambar simbol di kotak putih, lalu klik Tebak AI!'
                  : `Tips: ${SYMBOLS[selectedClass].hint}`}
              </p>

              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={clearCanvas}
                  className="tech-btn-secondary px-3 py-2 text-xs"
                >
                  <Eraser className="h-3.5 w-3.5" />
                  Bersihkan
                </button>

                {challengeActive ? (
                  <button
                    type="button"
                    onClick={handleChallengeSubmit}
                    className="tech-btn-primary px-4 py-2 text-xs"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Tebak AI!
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleSaveSample}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#06B6D4]/40 bg-[#ECFEFF] px-3.5 py-2 text-xs font-semibold text-[#0E7490] shadow-sm transition hover:bg-[#CFFAFE]/70"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Simpan Sampel ({SYMBOLS[selectedClass].code})
                    </button>

                    {modelTrained && (
                      <button
                        type="button"
                        onClick={handlePredictFree}
                        className="tech-btn-primary px-3.5 py-2 text-xs"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        Uji Tebak AI
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {statusMsg && (
              <div className="rounded-xl border border-[#2563EB]/20 bg-[#EFF6FF] px-3.5 py-2.5 text-xs font-semibold text-[#1D4ED8]">
                {statusMsg}
              </div>
            )}
          </div>

          {/* Kolom Kanan */}
          <div className="space-y-4 lg:col-span-7">
            <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-heading text-sm font-bold text-[#0F172A]">
                    2. Dataset &amp; Training Neural Network
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    Minimal 2 sampel per kelas (atau isi otomatis 20 sampel starter untuk coba cepat).
                  </p>
                </div>
                <span className="font-numeric rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-bold text-[#0F172A]">
                  {samples.length} total sampel
                </span>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleGenerateStarterSamples}
                  disabled={training}
                  className="tech-btn-secondary px-3 py-2 text-xs"
                >
                  <Wand2 className="h-3.5 w-3.5 text-[#2563EB]" />
                  Isi 20 Sampel Starter
                </button>

                <button
                  type="button"
                  onClick={() => void handleTrainModel()}
                  disabled={!canTrain}
                  className="tech-btn-primary px-4 py-2 text-xs"
                >
                  {training ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <BrainCircuit className="h-3.5 w-3.5" />
                  )}
                  {training ? 'Melatih Model...' : 'Latih Neural Network'}
                </button>

                <button
                  type="button"
                  onClick={startChallengeMode}
                  disabled={!modelTrained || training}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#10B981] px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#059669] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" />
                  Mode Tantangan AI (45s)
                </button>

                {samples.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearSamples}
                    disabled={training}
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Reset
                  </button>
                )}
              </div>

              {samples.length > 0 && (
                <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
                  {samples.slice(-12).map((s) => (
                    <div
                      key={s.id}
                      className="flex shrink-0 flex-col items-center rounded-lg border border-[#E2E8F0] bg-white p-1"
                    >
                      <img src={s.thumbUrl} alt={SYMBOLS[s.classId].code} className="h-8 w-8" />
                      <span className="font-mono text-[9px] font-bold text-[#475569]">
                        {SYMBOLS[s.classId].code}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Live Training Loss & Accuracy Chart */}
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-heading text-xs font-bold uppercase tracking-wider text-[#0F172A]">
                    Grafik Loss &amp; Akurasi Training (Live)
                  </h4>
                  <p className="text-[11px] text-[#64748B]">
                    {latestMetric
                      ? `Epoch ${latestMetric.epoch}/22 • Akurasi: ${latestMetric.acc}% • Loss: ${latestMetric.loss}`
                      : 'Belum ada sesi training — klik "Latih Neural Network" untuk melihat kurva belajar AI.'}
                  </p>
                </div>
                <div className="flex items-center gap-3 font-mono text-[10px] font-bold">
                  <span className="inline-flex items-center gap-1 text-[#2563EB]">
                    <span className="h-2 w-2 rounded-full bg-[#2563EB]" />
                    Akurasi
                  </span>
                  <span className="inline-flex items-center gap-1 text-rose-500">
                    <span className="h-2 w-2 rounded-full bg-rose-500" />
                    Loss
                  </span>
                </div>
              </div>

              <div className="mt-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2">
                {metrics.length === 0 ? (
                  <div className="flex h-[90px] items-center justify-center font-mono text-[11px] text-[#94A3B8]">
                    Menunggu proses training...
                  </div>
                ) : (
                  <svg viewBox="0 0 280 90" className="h-[90px] w-full overflow-visible">
                    <line x1="0" y1="45" x2="280" y2="45" stroke="#E2E8F0" strokeDasharray="3 3" />
                    {metrics.length > 1 && (
                      <>
                        <path
                          d={chartPoints.lossPath}
                          fill="none"
                          stroke="#F43F5E"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                        />
                        <path
                          d={chartPoints.accPath}
                          fill="none"
                          stroke="#2563EB"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                        />
                      </>
                    )}
                  </svg>
                )}
              </div>
            </div>

            {/* Confidence Prediction Bars */}
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-heading text-xs font-bold uppercase tracking-wider text-[#0F172A]">
                  Probabilitas Tebakan Model TensorFlow.js
                </h4>
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 font-mono text-[10px] font-bold text-amber-800">
                  <Trophy className="h-3 w-3" />
                  Rekor Tantangan: {Math.max(highScore, challengeScore)} pts
                </span>
              </div>

              <div className="mt-3 space-y-2.5">
                {SYMBOLS.map((sym, idx) => {
                  const pct = predictions ? Math.round((predictions[idx] ?? 0) * 100) : 0;
                  const isTop =
                    predictions !== null && predictions[idx] === Math.max(...predictions);

                  return (
                    <div key={sym.id}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[#0F172A]">
                          {sym.code}{' '}
                          <span className="font-normal text-[#64748B]">({sym.label})</span>
                        </span>
                        <span className="font-numeric font-extrabold text-[#2563EB]">{pct}%</span>
                      </div>
                      <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
                        <div
                          style={{ width: `${pct}%` }}
                          className={`h-full transition-all duration-300 ${
                            isTop ? 'bg-[#2563EB]' : 'bg-slate-300'
                          }`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {challengeFinished && (
                <div className="mt-4 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-3 text-center">
                  <p className="font-heading text-sm font-bold text-[#0F172A]">
                    Waktu Tantangan Selesai! Skor Kamu: {challengeScore} pts
                  </p>
                  <button
                    type="button"
                    onClick={startChallengeMode}
                    className="tech-btn-primary mt-2 px-3 py-1.5 text-xs"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Main Tantangan Lagi
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
