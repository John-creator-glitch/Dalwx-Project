import { useEffect, useRef } from 'react';
import type { LiveProduct as Product } from '@/lib/types';
import { createShowroom, type Showroom } from './showroom';

type Props = { products: Product[]; active: boolean; reduced: boolean; progress: () => number; onFail: () => void };

// Thin React shell around the imperative three.js scene. This file (and everything it imports, including three) is only
// ever downloaded through React.lazy in ProductStage, never in the main bundle.
export default function Stage3D({ products, active, reduced, progress, onFail }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const showroom = useRef<Showroom | null>(null);
  const progressRef = useRef(progress); progressRef.current = progress;
  const failRef = useRef(onFail); failRef.current = onFail;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      showroom.current = createShowroom(canvas, { reduced, progress: () => progressRef.current(), onLost: () => failRef.current() });
    } catch {
      failRef.current(); // no WebGL, shader failure, anything: fall back to the normal page
      return;
    }
    return () => { showroom.current?.dispose(); showroom.current = null; };
  }, [reduced]);

  useEffect(() => { showroom.current?.setProducts(products); }, [products, reduced]);
  useEffect(() => { showroom.current?.setActive(active); }, [active, reduced]);

  return <canvas ref={canvasRef} className="stage-canvas" aria-hidden="true" />;
}
