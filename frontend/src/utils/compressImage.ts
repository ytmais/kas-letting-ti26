export interface CompressedImageResult {
  file: File;
  dataUrl: string;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
}

const MAX_WIDTH = 1000;
const TARGET_MAX_BYTES = 180 * 1024;
const INITIAL_QUALITY = 0.75;

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    img.src = src;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal mengonversi gambar ke base64.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Kompres gambar di sisi client menggunakan HTML5 Canvas:
 * - Lebar maksimal 1000px
 * - Format WebP/JPEG kualitas awal 0.75
 * - Target ukuran < 180KB agar hemat kuota dan penyimpanan
 */
export async function compressImageClientSide(inputFile: File): Promise<CompressedImageResult> {
  const objectUrl = URL.createObjectURL(inputFile);

  try {
    const img = await loadImageElement(objectUrl);

    const baseScale = img.width > MAX_WIDTH ? MAX_WIDTH / img.width : 1;
    let width = Math.max(1, Math.round(img.width * baseScale));
    let height = Math.max(1, Math.round(img.height * baseScale));

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser tidak mendukung Canvas 2D untuk kompresi gambar.');
    }

    const drawToCanvas = (w: number, h: number) => {
      canvas.width = w;
      canvas.height = h;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
    };

    drawToCanvas(width, height);

    // Prefer WebP when smaller/supported, fallback to JPEG
    let chosenMime: 'image/webp' | 'image/jpeg' = 'image/webp';
    let bestBlob = await canvasToBlob(canvas, 'image/webp', INITIAL_QUALITY);

    if (!bestBlob || bestBlob.type !== 'image/webp') {
      chosenMime = 'image/jpeg';
      bestBlob = await canvasToBlob(canvas, 'image/jpeg', INITIAL_QUALITY);
    }

    if (!bestBlob) {
      throw new Error('Gagal mengompresi gambar.');
    }

    // Iteratively reduce quality / dimensions if still above 180KB
    let quality = INITIAL_QUALITY;
    while (bestBlob.size > TARGET_MAX_BYTES && quality > 0.4) {
      quality = Math.max(0.4, quality - 0.1);
      const nextBlob = await canvasToBlob(canvas, chosenMime, quality);
      if (nextBlob) {
        bestBlob = nextBlob;
      } else {
        break;
      }
    }

    if (bestBlob.size > TARGET_MAX_BYTES && width > 720) {
      const shrinkRatio = 0.78;
      width = Math.max(480, Math.round(width * shrinkRatio));
      height = Math.max(320, Math.round(height * shrinkRatio));
      drawToCanvas(width, height);
      const smallerBlob = await canvasToBlob(canvas, chosenMime, 0.65);
      if (smallerBlob) {
        bestBlob = smallerBlob;
      }
    }

    const ext = chosenMime === 'image/webp' ? '.webp' : '.jpg';
    const baseName = inputFile.name.replace(/\.[^.]+$/, '') || 'bukti';
    const compressedFile = new File([bestBlob], `${baseName}${ext}`, {
      type: chosenMime,
      lastModified: Date.now(),
    });
    const dataUrl = await blobToDataUrl(bestBlob);

    return {
      file: compressedFile,
      dataUrl,
      originalBytes: inputFile.size,
      compressedBytes: compressedFile.size,
      width,
      height,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
