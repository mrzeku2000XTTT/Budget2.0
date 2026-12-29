import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { VaultState } from '../types/vault';
import { createEmptyVaultState } from '../engine/actions';
import { clearVaultState, loadVaultState, saveVaultState } from '../persistence/db';

export interface ToastNotice {
  id: string;
  message: string;
  canUndo?: boolean;
  tone?: 'default' | 'positive' | 'warning' | 'negative';
}

interface VaultContextValue {
  state: VaultState;
  ready: boolean;
  commit: (updater: (prev: VaultState) => VaultState, toastMessage?: string, allowUndo?: boolean) => void;
  replaceAllState: (next: VaultState, toastMessage?: string) => void;
  resetAllData: () => Promise<void>;
  undo: () => void;
  canUndo: boolean;
  toast: ToastNotice | null;
  dismissToast: () => void;
  notify: (message: string, tone?: ToastNotice['tone']) => void;
  triggerHaptic: (pattern?: number | number[]) => void;
}

const VaultContext = createContext<VaultContextValue | null>(null);

export const VaultProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<VaultState>(() => createEmptyVaultState());
  const [ready, setReady] = useState(false);
  const [undoStack, setUndoStack] = useState<VaultState[]>([]);
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const toastTimer = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    loadVaultState().then((loaded) => {
      if (!active) return;
      // Support ?autostart=1 for automated UI testing without injecting fake transactions
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1' && !loaded.user.onboardingComplete) {
        const quickStart: VaultState = {
          ...loaded,
          user: {
            ...loaded.user,
            firstName: loaded.user.firstName || 'Alex',
            onboardingComplete: true,
          },
          accounts:
            loaded.accounts.length > 0
              ? loaded.accounts
              : [
                  {
                    id: 'acc_checking_init',
                    workspaceId: loaded.activeWorkspaceId,
                    name: 'Checking',
                    type: 'checking',
                    openingBalanceCents: 0,
                    createdAt: new Date().toISOString(),
                  },
                ],
        };
        setState(quickStart);
        saveVaultState(quickStart);
      } else {
        setState(loaded);
      }
      setReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // Apply theme, light/dark mode, reduced motion, and meta theme-color
  useEffect(() => {
    const root = document.documentElement;
    const { appearance, themeId, reducedMotion } = state.theme;

    const applyDark = (isDark: boolean) => {
      root.classList.toggle('dark', isDark);
      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme) {
        metaTheme.setAttribute('content', isDark ? '#0D0F12' : '#F4F5F7');
      }
    };

    root.setAttribute('data-theme', themeId);
    root.classList.toggle('reduced-motion', reducedMotion);

    if (appearance === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      applyDark(mq.matches);
      const listener = (e: MediaQueryListEvent) => applyDark(e.matches);
      mq.addEventListener('change', listener);
      return () => mq.removeEventListener('change', listener);
    } else {
      applyDark(appearance === 'dark');
    }
  }, [state.theme]);

  const showToast = useCallback((message: string, canUndo = false, tone: ToastNotice['tone'] = 'default') => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast({ id: String(Date.now()), message, canUndo, tone });
    toastTimer.current = window.setTimeout(() => {
      setToast(null);
    }, 5000);
  }, []);

  const triggerHaptic = useCallback(
    (pattern: number | number[] = 12) => {
      if (!state.theme.hapticsEnabled) return;
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(pattern);
        } catch {
          // ignore
        }
      }
    },
    [state.theme.hapticsEnabled]
  );

  const commit = useCallback(
    (updater: (prev: VaultState) => VaultState, toastMessage?: string, allowUndo = false) => {
      setState((prev) => {
        const next = updater(prev);
        if (next === prev) return prev;
        if (allowUndo) {
          setUndoStack((stack) => [prev, ...stack].slice(0, 10));
        }
        void saveVaultState(next);
        return next;
      });
      if (toastMessage) {
        triggerHaptic(10);
        showToast(toastMessage, allowUndo);
      }
    },
    [showToast, triggerHaptic]
  );

  const replaceAllState = useCallback(
    (next: VaultState, toastMessage?: string) => {
      setUndoStack([]);
      setState(next);
      void saveVaultState(next);
      if (toastMessage) showToast(toastMessage, false, 'positive');
    },
    [showToast]
  );

  const undo = useCallback(() => {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const [previous, ...rest] = stack;
      setState(previous);
      void saveVaultState(previous);
      showToast('Last action undone', false, 'neutral' as ToastNotice['tone']);
      return rest;
    });
  }, [showToast]);

  const resetAllData = useCallback(async () => {
    await clearVaultState();
    setUndoStack([]);
    const fresh = createEmptyVaultState('');
    setState(fresh);
    showToast('All local vault data cleared', false);
  }, [showToast]);

  const dismissToast = useCallback(() => setToast(null), []);
  const notify = useCallback(
    (message: string, tone: ToastNotice['tone'] = 'default') => showToast(message, false, tone),
    [showToast]
  );

  return (
    <VaultContext.Provider
      value={{
        state,
        ready,
        commit,
        replaceAllState,
        resetAllData,
        undo,
        canUndo: undoStack.length > 0,
        toast,
        dismissToast,
        notify,
        triggerHaptic,
      }}
    >
      {children}
    </VaultContext.Provider>
  );
};

export function useVault(): VaultContextValue {
  const ctx = useContext(VaultContext);
  if (!ctx) throw new Error('useVault must be used within VaultProvider');
  return ctx;
}
