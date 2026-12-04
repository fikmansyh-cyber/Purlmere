import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { contactShadow } from './garment-shadow.ts';

const asset = name => fileURLToPath(new URL('../public/assets/' + name, import.meta.url));
for (const side of ['front', 'back']) {
  const photo = side === 'front' ? 'pullover-studio.webp' : 'pullover-back.webp';
  const { data, info } = await sharp(asset(photo)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const mask = await sharp(asset('pullover-' + side + '-mask.png')).extractChannel('red').raw().toBuffer();
  if (info.width !== info.height || mask.length !== info.width * info.height) {
    throw new Error('The shadow plate and its mask must share square dimensions.');
  }
  const shadow = contactShadow({ pixels: { data }, mask });
  await sharp(shadow.pixels, { raw: { width: shadow.size, height: shadow.size, channels: 4 } })
    .blur(.75).webp({ lossless: true }).toFile(asset('pullover-' + side + '-shadow.webp'));
}
