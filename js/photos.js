// Photo handling: decode, downscale and compress on-device before saving.

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('photo-unreadable')); };
    img.src = url;
  });
}

function toBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('photo-encode-failed'))), type, quality);
  });
}

async function scaled(img, maxSide, quality) {
  const w = img.naturalWidth, h = img.naturalHeight;
  const k = Math.min(1, maxSide / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return toBlob(c, 'image/jpeg', quality);
}

/** Returns {full, thumb} JPEG blobs. Browsers apply EXIF orientation when decoding <img>. */
export async function processPhoto(file) {
  if (!file || !/^image\//.test(file.type || 'image/')) throw new Error('photo-not-image');
  const { img, url } = await loadImage(file);
  try {
    const full = await scaled(img, 1600, 0.85);
    const thumb = await scaled(img, 480, 0.8);
    return { full, thumb };
  } finally {
    URL.revokeObjectURL(url);
  }
}
