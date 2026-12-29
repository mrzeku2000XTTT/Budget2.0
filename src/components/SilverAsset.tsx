import React, { useState } from 'react';
import * as Icons from 'lucide-react';
import type { AssetId } from '../types/vault';
import { ASSET_REGISTRY, resolveAssetPath } from '../assets/registry';

interface SilverAssetProps {
  id: AssetId;
  customUrl?: string;
  size?: number;
  className?: string;
  alt?: string;
  tilt?: boolean;
  shadow?: boolean;
}

export const SilverAsset: React.FC<SilverAssetProps> = ({
  id,
  customUrl,
  size = 52,
  className = '',
  alt,
  tilt = false,
  shadow = true,
}) => {
  const [errored, setErrored] = useState(false);
  const [transform, setTransform] = useState<string>('perspective(400px) rotateX(0deg) rotateY(0deg)');
  const descriptor = ASSET_REGISTRY[id];
  const src = customUrl || resolveAssetPath(id);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!tilt) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    setTransform(`perspective(400px) rotateX(${(-y * 12).toFixed(1)}deg) rotateY(${(x * 12).toFixed(1)}deg)`);
  };

  const handleMouseLeave = () => {
    if (!tilt) return;
    setTransform('perspective(400px) rotateX(0deg) rotateY(0deg)');
  };

  if (errored) {
    const FallbackIcon =
      (Icons as unknown as Record<string, React.ComponentType<{ size?: number; className?: string }>>)[
        descriptor?.fallbackIcon || 'Circle'
      ] || Icons.Circle;
    return (
      <div
        className={`inline-flex items-center justify-center shrink-0 text-[var(--v-graphite)] ${className}`}
        style={{ width: size, height: size }}
        aria-label={alt || descriptor?.label || id}
      >
        <FallbackIcon size={Math.round(size * 0.58)} />
      </div>
    );
  }

  return (
    <div
      className={`inline-flex items-center justify-center shrink-0 select-none transition-transform duration-200 ease-out ${className}`}
      style={{ width: size, height: size, transform: tilt ? transform : undefined }}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      <img
        src={src}
        alt={alt ?? descriptor?.label ?? id}
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        draggable={false}
        onError={() => setErrored(true)}
        className={`w-full h-full object-contain ${shadow ? 'silver-asset-shadow' : ''}`}
      />
    </div>
  );
};
