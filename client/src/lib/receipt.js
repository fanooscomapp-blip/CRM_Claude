// Turns the chosen receipt (a phone photo, a screenshot or a PDF) into what the server takes: base64, small.
// Photos are scaled down in the browser first, so a 5 MB camera picture still goes through.
const MAX = 1.3 * 1024 * 1024;
const base64 = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(',')[1]); r.onerror = () => reject(new Error('read'));
  r.readAsDataURL(blob);
});

export async function receiptOf(file) {
  if (file.type === 'application/pdf') {
    if (file.size > MAX) throw new Error('big');
    return { data: await base64(file) };
  }
  const img = await createImageBitmap(file).catch(() => { throw new Error('type'); });
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
  if (!blob || blob.size > MAX) throw new Error('big');
  return { data: await base64(blob) };
}
