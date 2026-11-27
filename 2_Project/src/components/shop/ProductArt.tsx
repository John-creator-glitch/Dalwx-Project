import GarmentArt from '@/components/site/GarmentArt';
import { artKind, colorOf, swatchOf, type LiveProduct } from '@/lib/types';

/** Product picture: the uploaded photo when there is one, otherwise the flat illustration in the product's colour. */
export default function ProductArt({ p, eager = false, src }: { p: LiveProduct; eager?: boolean; src?: string }) {
  if (p.images[0]) return (
    <>
      <img src={src ?? p.images[0]} alt={p.name} loading={eager ? 'eager' : 'lazy'} className="pa-img" />
      {!src && p.images[1] && <img src={p.images[1]} alt="" aria-hidden="true" loading="lazy" className="pa-img pa-alt" />}
    </>
  );
  const kind = artKind(p.category);
  const fill = kind === 'jacket' || kind === 'accessory' ? swatchOf(p) : colorOf(p);
  return <GarmentArt kind={kind} fill={fill} stitch="rgba(255,255,255,.7)" className="pa-art" />;
}
