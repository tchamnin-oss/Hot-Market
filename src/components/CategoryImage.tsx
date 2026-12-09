import { useEffect, useState } from 'react';
import { UtensilsCrossed } from 'lucide-react';
import { COLOR_TONE_OPTIONS } from '../data/defaults';
import type { ColorTone } from '../types';

interface CategoryImageProps {
  src: string;
  alt: string;
  tone: ColorTone;
  className?: string;
}

export function CategoryImage({ src, alt, tone, className = '' }: CategoryImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const toneGradient =
    COLOR_TONE_OPTIONS.find((t) => t.value === tone)?.gradient ??
    'from-zinc-800 via-slate-800 to-zinc-900';

  if (!src || failed) {
    return (
      <div
        className={`bg-gradient-to-br ${toneGradient} flex items-center justify-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <UtensilsCrossed className="w-8 h-8 text-white/35" strokeWidth={1.5} />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
      loading="lazy"
    />
  );
}
