import { garmentPlacement, ribbingYarn, type Project } from './model.ts';

export type GarmentPhoto = NonNullable<Project['finishedPhoto']>;
const maxSide = 1100;
export const maxPhotoBytes = 460 * 1024;
export const maxCaption = 180;
const jpegPrefix = 'data:image/jpeg;base64,';

/** Compare the visible motif and its garment settings, independent of project names or reading position. */
export function garmentSignature(project: Project): string {
  let primary = 2166136261,
    secondary = 5381;
  function mix(n: number) {
    primary = Math.imul(primary ^ n, 16777619);
    secondary = (Math.imul(secondary, 33) ^ n) >>> 0;
  }
  const g = project.garment;
  const placement = garmentPlacement(project);
  const allOver = placement === 'all-over';
  const settings = [
    project.width,
    project.height,
    allOver ? 'flat' : project.shape,
    project.gaugeStitches,
    project.gaugeRows,
    allOver ? 1 : project.repeatY,
    g.bodyStitches,
    g.phase,
    placement,
    placement === 'body' || placement === 'body-sleeves' ? g.bandRow : 0,
    placement === 'yoke' && !!g.echoTrim,
    project.yarns[0].color.toUpperCase(),
  ];
  if (allOver) {
    settings.push(project.direction);
    const rib = ribbingYarn(project);
    if (rib) settings.push(rib.color.toUpperCase());
  }
  for (const ch of JSON.stringify(settings)) mix(ch.charCodeAt(0));
  const colors = new Map(project.yarns.map((y) => [y.id, parseInt(y.color.slice(1), 16) + 1]));
  const empty = allOver ? colors.get(project.yarns[0].id)! : 0;
  for (const id of project.cells) mix(colors.get(id) ?? empty);
  return 'g1-' + [primary, secondary].map((n) => (n >>> 0).toString(16).padStart(8, '0')).join('');
}

/** Accept only bounded JPEG streams with a frame header and scan, never arbitrary image URLs. */
function validPhotoData(url: unknown): url is string {
  if (
    typeof url !== 'string' ||
    !url.startsWith(jpegPrefix) ||
    url.length > jpegPrefix.length + 4 * Math.ceil(maxPhotoBytes / 3)
  )
    return false;
  const encoded = url.slice(jpegPrefix.length);
  if (!encoded.length || encoded.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))
    return false;
  const bytes = atob(encoded);
  const at = (i: number) => bytes.charCodeAt(i);
  const word = (i: number) => at(i) * 256 + at(i + 1);
  if (
    bytes.length < 16 ||
    bytes.length > maxPhotoBytes ||
    word(0) !== 0xffd8 ||
    word(bytes.length - 2) !== 0xffd9
  )
    return false;
  let framed = false;
  for (let i = 2; i + 3 < bytes.length; ) {
    if (at(i++) !== 0xff) return false;
    while (at(i) === 0xff) i++;
    const marker = at(i++),
      length = word(i);
    if (length < 2 || i + length > bytes.length - 2) return false;
    if (
      !(marker >= 0xe0 && marker <= 0xef) &&
      ![0xc0, 0xc1, 0xc2, 0xc4, 0xda, 0xdb, 0xdd, 0xfe].includes(marker)
    )
      return false;
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      if (framed || length < 11 || at(i + 2) !== 8) return false;
      const h = word(i + 3),
        w = word(i + 5),
        components = at(i + 7);
      if (
        !h ||
        h > maxSide ||
        !w ||
        w > maxSide ||
        ![1, 3].includes(components) ||
        length !== 8 + 3 * components
      )
        return false;
      framed = true;
    }
    if (marker === 0xda) return framed && length >= 8 && i + length < bytes.length - 2;
    i += length;
  }
  return false;
}

export function validateFinishedPhoto(value: unknown): GarmentPhoto {
  if (!value || typeof value !== 'object')
    throw new Error('The project contains an invalid finished sweater photo.');
  const photo = value as Record<string, unknown>;
  if (
    !validPhotoData(photo.dataUrl) ||
    typeof photo.caption !== 'string' ||
    !photo.caption.trim() ||
    photo.caption.length > maxCaption ||
    /[\u0000-\u001f]/.test(photo.caption) ||
    typeof photo.signature !== 'string' ||
    !/^g1-[0-9a-f]{16}$/.test(photo.signature)
  ) {
    throw new Error('The project contains an invalid finished sweater photo.');
  }
  return { dataUrl: photo.dataUrl, caption: photo.caption, signature: photo.signature };
}

export async function compressFinishedPhoto(file: File): Promise<string> {
  if (!file.size || file.size > 20 * 1024 * 1024)
    throw new Error('Choose a photograph under 20 MB.');
  const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const tag = (a: number, b: number) => String.fromCharCode(...header.slice(a, b));
  const recognized =
    (header[0] === 255 && header[1] === 216 && header[2] === 255) ||
    (header[0] === 137 && tag(1, 4) === 'PNG' && tag(4, 8) === '\r\n\x1a\n') ||
    (tag(0, 4) === 'RIFF' && tag(8, 12) === 'WEBP');
  if (!recognized) throw new Error('Choose a JPEG, PNG or WebP photograph.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    // Read the intrinsic size before requesting decoded pixels.
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () =>
        reject(new Error('This photograph could not be opened. Try another image.'));
      image.src = url;
    });
    if (
      !image.naturalWidth ||
      !image.naturalHeight ||
      image.naturalWidth * image.naturalHeight > 64_000_000
    ) {
      throw new Error('Choose a photograph of 64 megapixels or less.');
    }
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('This browser could not prepare the photograph.');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.86, 0.74, 0.6, 0.44, 0.3]) {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', quality),
      );
      if (!blob || blob.size > maxPhotoBytes) continue;
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('This photograph could not be read.'));
        reader.readAsDataURL(blob);
      });
      if (validPhotoData(data)) return data;
    }
    throw new Error('The photograph is too detailed to fit. Try a smaller version.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
