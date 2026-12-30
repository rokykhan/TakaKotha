/** Draws short text lines as a picture, then opens the share sheet or downloads it. */
export async function shareImage(title: string, lines: string[], fileName: string): Promise<void> {
  const width = 900;
  const lineHeight = 56;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = 220 + lines.length * lineHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no canvas');

  // The Bangla font must be ready before drawing, or the text comes out in a fallback face.
  await document.fonts.ready;
  const family = getComputedStyle(document.body).fontFamily;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, canvas.height);
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 44px ${family}`;
  ctx.fillText(title, 50, 90, width - 100);
  ctx.fillRect(50, 115, width - 100, 3);
  ctx.font = `400 32px ${family}`;
  lines.forEach((line, i) => ctx.fillText(line, 50, 180 + i * lineHeight, width - 100));

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('no image');
  const file = new File([blob], `${fileName}.png`, { type: 'image/png' });

  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      // Closing the share sheet is not an error.
      if ((e as DOMException).name !== 'AbortError') throw e;
    }
    return;
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
