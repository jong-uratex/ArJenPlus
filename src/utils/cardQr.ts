import QRCode from 'qrcode';

export async function drawBrandedCardQrToCanvas(
  canvas: HTMLCanvasElement,
  payload: string,
  foregroundColor: string,
  size: number
): Promise<void> {
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const darkColor = foregroundColor || '#0054A6';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, size, size);

  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, payload, {
    width: size,
    margin: 2,
    errorCorrectionLevel: 'H',
    color: {
      dark: darkColor,
      light: '#FFFFFF',
    },
  });
  ctx.drawImage(qrCanvas, 0, 0, size, size);

  // Subtle centered ArJen Plus geometric badge
  const badgeSize = Math.round(size * 0.18);
  const cx = size / 2;
  const cy = size / 2;
  const pad = Math.max(4, Math.round(size * 0.018));

  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(
    cx - badgeSize / 2 - pad,
    cy - badgeSize / 2 - pad,
    badgeSize + pad * 2,
    badgeSize + pad * 2,
    Math.round(badgeSize * 0.24)
  );
  ctx.fill();

  ctx.fillStyle = darkColor;
  ctx.beginPath();
  ctx.roundRect(
    cx - badgeSize / 2,
    cy - badgeSize / 2,
    badgeSize,
    badgeSize,
    Math.round(badgeSize * 0.22)
  );
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 ${Math.round(badgeSize * 0.48)}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('A+', cx, cy + Math.round(badgeSize * 0.03));
  ctx.restore();
}

export async function buildBrandedCardQrSvg(
  payload: string,
  foregroundColor: string
): Promise<string> {
  const darkColor = foregroundColor || '#0054A6';
  let svgString = await QRCode.toString(payload, {
    type: 'svg',
    margin: 2,
    errorCorrectionLevel: 'H',
    color: {
      dark: darkColor,
      light: '#FFFFFF',
    },
  });

  const viewBoxMatch = svgString.match(/viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/);
  if (viewBoxMatch) {
    const vbSize = Number(viewBoxMatch[1]);
    const badgeSize = vbSize * 0.18;
    const cx = vbSize / 2;
    const cy = vbSize / 2;
    const pad = vbSize * 0.02;
    const outerSize = badgeSize + pad * 2;
    const radius = badgeSize * 0.22;
    const badgeOverlay = `
      <rect x="${cx - outerSize / 2}" y="${cy - outerSize / 2}" width="${outerSize}" height="${outerSize}" rx="${radius * 1.15}" fill="#FFFFFF" />
      <rect x="${cx - badgeSize / 2}" y="${cy - badgeSize / 2}" width="${badgeSize}" height="${badgeSize}" rx="${radius}" fill="${darkColor}" />
      <text x="${cx}" y="${cy + badgeSize * 0.16}" text-anchor="middle" fill="#FFFFFF" font-family="Plus Jakarta Sans, sans-serif" font-weight="700" font-size="${badgeSize * 0.48}">A+</text>
    `;
    svgString = svgString.replace('</svg>', `${badgeOverlay}</svg>`);
  }

  return svgString;
}
