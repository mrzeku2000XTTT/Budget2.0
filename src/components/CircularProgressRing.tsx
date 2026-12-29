import React from 'react';

interface CircularProgressRingProps {
  percent: number;
  size?: number;
  strokeWidth?: number;
  overspent?: boolean;
  children?: React.ReactNode;
}

export const CircularProgressRing: React.FC<CircularProgressRingProps> = ({
  percent,
  size = 148,
  strokeWidth = 9,
  overspent = false,
  children,
}) => {
  const clamped = Math.max(0, Math.min(100, percent));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;
  const gradId = `silver-ring-${size}-${overspent ? 'err' : 'ok'}`;

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            {overspent ? (
              <>
                <stop offset="0%" stopColor="#D65B63" />
                <stop offset="100%" stopColor="#BB3E46" />
              </>
            ) : (
              <>
                <stop offset="0%" stopColor="#8E96A3" />
                <stop offset="50%" stopColor="#383C43" />
                <stop offset="100%" stopColor="#B9BEC6" />
              </>
            )}
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--v-surface-2)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 550ms cubic-bezier(0.16, 1, 0.3, 1)' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
        {children}
      </div>
    </div>
  );
};
