import React, { useState } from 'react';
import { Download, Smartphone, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWA';
import { BottomSheet } from './BottomSheet';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--v-surface-2)] border border-[var(--v-border)] text-xs font-semibold text-[var(--v-text)] hover:bg-[var(--v-border)] transition-colors cursor-pointer ${
          compact ? 'min-h-[38px] px-3' : 'w-full min-h-[44px] px-4'
        }`}
      >
        <Download size={14} />
        Install VAULT App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--v-surface-2)] border border-[var(--v-border)] text-xs font-semibold text-[var(--v-text)] cursor-pointer ${
            compact ? 'min-h-[38px] px-3' : 'w-full min-h-[44px] px-4'
          }`}
        >
          <Smartphone size={14} />
          Add to Home Screen
        </button>

        <BottomSheet open={showIOSGuide} onClose={() => setShowIOSGuide(false)} title="Install VAULT on iOS">
          <div className="space-y-3 text-sm text-[var(--v-text-muted)]">
            <p>1. Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.</p>
            <p>2. Scroll down and select <strong>Add to Home Screen</strong>.</p>
            <p>3. Tap <strong>Add</strong> to launch VAULT in standalone full-screen mode with offline support.</p>
          </div>
        </BottomSheet>
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;
  return (
    <div
      role="status"
      className="fixed top-3 left-1/2 -translate-x-1/2 z-50 px-3.5 py-2 rounded-2xl bg-[var(--v-action)] text-[var(--v-action-fg)] text-xs font-medium shadow-lg flex items-center gap-2"
    >
      <WifiOff size={14} />
      <span>Offline mode — local IndexedDB ledger active</span>
    </div>
  );
};
