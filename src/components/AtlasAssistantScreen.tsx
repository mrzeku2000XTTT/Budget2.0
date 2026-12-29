import React, { useState } from 'react';
import { ArrowLeft, Send } from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { askAtlas, type AtlasResponse } from '../services/atlas';
import { SilverAsset } from './SilverAsset';

interface MessageItem {
  id: string;
  role: 'user' | 'atlas';
  text: string;
  meta?: AtlasResponse;
}

const SAMPLE_PROMPTS = [
  'How much can I spend today?',
  'Can I afford a $350 purchase?',
  'Where did my money go this month?',
  'How much should I allocate on payday?',
  'Which subscriptions am I paying for?',
  'What happens if my income drops by 20%?',
];

interface AtlasAssistantScreenProps {
  onBack: () => void;
  onAction: (action: 'open_allocate' | 'open_transfer' | 'open_forecast' | 'open_subscriptions' | 'open_goals') => void;
}

export const AtlasAssistantScreen: React.FC<AtlasAssistantScreenProps> = ({ onBack, onAction }) => {
  const { state } = useVault();
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<MessageItem[]>([
    {
      id: 'welcome',
      role: 'atlas',
      text: `Hello ${state.user.firstName || 'there'}. I am ATLAS — your VAULT budgeting assistant. Ask about affordability, safe daily spending, payday allocation, or cash flow scenarios. I never move funds without your explicit confirmation.`,
    },
  ]);

  const sendQuestion = async (question: string) => {
    const clean = question.trim();
    if (!clean || loading) return;

    const userMsg: MessageItem = { id: `u_${Date.now()}`, role: 'user', text: clean };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    const response = await askAtlas(clean, state);
    setMessages((prev) => [
      ...prev,
      {
        id: `a_${Date.now()}`,
        role: 'atlas',
        text: response.answer,
        meta: response,
      },
    ]);
    setLoading(false);
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-140px)] lg:h-[calc(100dvh-64px)] pb-4">
      <div className="flex items-center justify-between py-2 shrink-0">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-2 -ml-2 inline-flex items-center gap-1.5 text-sm font-medium cursor-pointer"
        >
          <ArrowLeft size={18} /> Back
        </button>
        <div className="flex items-center gap-2">
          <SilverAsset id="assistant" size={32} shadow={false} />
          <span className="text-sm font-semibold tracking-tight">ATLAS Assistant</span>
        </div>
        <div className="w-12" />
      </div>

      {/* Prompt Starters */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-3 shrink-0">
        {SAMPLE_PROMPTS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => sendQuestion(q)}
            className="shrink-0 min-h-[38px] px-3.5 rounded-2xl bg-[var(--v-surface)] border border-[var(--v-border)] text-xs font-medium hover:bg-[var(--v-surface-2)] cursor-pointer whitespace-nowrap"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto space-y-4 pr-1">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[88%] sm:max-w-[78%] rounded-[20px] p-4 space-y-3 ${
                msg.role === 'user'
                  ? 'bg-[var(--v-action)] text-[var(--v-action-fg)]'
                  : 'vault-card text-[var(--v-text)]'
              }`}
            >
              <div className="text-sm leading-relaxed whitespace-pre-line">{msg.text}</div>

              {msg.meta && (
                <div className="space-y-2.5 pt-2 border-t border-[var(--v-border)]">
                  {msg.meta.assumptions.length > 0 && (
                    <div className="text-[11px] text-[var(--v-text-muted)] space-y-0.5">
                      <div className="font-semibold">Assumptions</div>
                      {msg.meta.assumptions.map((a) => (
                        <div key={a}>· {a}</div>
                      ))}
                    </div>
                  )}

                  {msg.meta.suggestedActions.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {msg.meta.suggestedActions.map((act) => (
                        <button
                          key={act.label}
                          type="button"
                          onClick={() => onAction(act.actionType)}
                          className="min-h-[36px] px-3 rounded-xl bg-[var(--v-surface-2)] text-xs font-semibold hover:bg-[var(--v-border)] cursor-pointer"
                        >
                          {act.label}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="text-[10px] text-[var(--v-text-muted)]">
                    {msg.meta.source === 'gemini'
                      ? 'Explained via Gemini · Calculated deterministically by VAULT'
                      : msg.meta.notice || 'Calculated locally by VAULT engine'}
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex justify-start">
            <div className="vault-card rounded-[20px] px-4 py-3 text-xs text-[var(--v-text-muted)]">
              ATLAS is analyzing your ledger...
            </div>
          </div>
        )}
      </div>

      {/* Input Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendQuestion(input);
        }}
        className="mt-3 flex items-center gap-2 shrink-0"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask ATLAS about affordability, bills, or savings..."
          aria-label="Ask ATLAS"
          className="flex-1 min-h-[48px] px-4 rounded-2xl bg-[var(--v-surface)] border border-[var(--v-border)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--v-action)]"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          aria-label="Send message to ATLAS"
          className="min-h-[48px] min-w-[48px] rounded-2xl bg-[var(--v-action)] text-[var(--v-action-fg)] inline-flex items-center justify-center disabled:opacity-40 cursor-pointer"
        >
          <Send size={17} />
        </button>
      </form>
    </div>
  );
};
