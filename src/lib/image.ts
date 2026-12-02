/**
 * Downscales a phone photo to a JPEG (max 2000px) before upload. Modern phone photos can be
 * 5–15 MB; this keeps uploads fast on mobile data. Falls back to the original file if the
 * browser cannot decode it (the server also validates and re-encodes).
 */
export async function compressImage(file: File, maxSide = 2000, quality = 0.86): Promise<File> {
  if (!file.type.startsWith('image/')) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) return file;
    // Keep the original only when it is already smaller than the re-encoded version.
    if (blob.size >= file.size && file.size <= 7 * 1024 * 1024) return file;
    return new File([blob], `${file.name.replace(/\.\w+$/, '')}.jpg`, { type: 'image/jpeg' });
  } catch {
    return file;
  }
}
