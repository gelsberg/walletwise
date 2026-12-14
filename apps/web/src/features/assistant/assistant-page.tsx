import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, History, Info, Plus, Send, Settings2, User } from 'lucide-react';
import * as React from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { ErrorState } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Textarea } from '@/components/ui/input';
import { Alert, Skeleton } from '@/components/ui/misc';
import { useAuth } from '@/features/auth/auth-context';
import { currencySymbol } from '@/lib/currencies';
import { api, ApiError, errorMessage } from '@/lib/api';
import { formatRelative } from '@/lib/format';
import type { AssistantMessage } from '@/lib/types';
import { cn } from '@/lib/utils';

/** Starter questions, with amounts in the user's own currency symbol. */
const suggestionsFor = (symbol: string) => [
  'How much money do I have left?',
  `Can I afford to spend ${symbol}3,000 on shopping this month?`,
  'Which category am I overspending on?',
  'How much did I spend on food this month?',
  'Compare this month with last month',
  `How can I save ${symbol}5,000 every month?`,
  'How much should I keep aside for emergencies?',
  'Am I following my approved budget?',
];

interface Status {
  enabled: boolean;
  mode: 'ai' | 'basic';
  model: string | null;
  storesConversations: boolean;
}

/** Renders assistant text safely: plain text with **bold**, _italic_ and bullet lines. No HTML is injected. */
function MessageText({ text }: { text: string }) {
  return (
    <div className="grid gap-1.5">
      {text.split('\n').map((line, i) => {
        const bullet = /^\s*[-•*]\s+/.test(line);
        const content = line.replace(/^\s*[-•*]\s+/, '');
        const parts = content.split(/(\*\*[^*]+\*\*|_[^_]+_)/g).map((p, j) =>
          p.startsWith('**') && p.endsWith('**') ? <strong key={j}>{p.slice(2, -2)}</strong> : p.startsWith('_') && p.endsWith('_') && p.length > 2 ? <em key={j} className="text-muted-foreground">{p.slice(1, -1)}</em> : p,
        );
        if (!line.trim()) return null;
        return bullet ? (
          <p key={i} className="flex gap-2 pl-1"><span aria-hidden>•</span><span>{parts}</span></p>
        ) : (
          <p key={i}>{parts}</p>
        );
      })}
    </div>
  );
}

/** One chat. `/assistant` starts a new one; `/assistant/:id` reopens a saved conversation. */
export function AssistantPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { id: routeId } = useParams<{ id: string }>();
  const status = useQuery({ queryKey: ['assistant', 'status'], queryFn: () => api<Status>('/assistant/status') });
  const [conversationId, setConversationId] = React.useState<string | null>(null);
  const [messages, setMessages] = React.useState<AssistantMessage[]>([]);
  const [input, setInput] = React.useState('');
  const endRef = React.useRef<HTMLDivElement>(null);

  // Load the conversation named in the URL — unless it is the one already on screen (e.g. just created here).
  const needsLoad = !!routeId && routeId !== conversationId;
  const saved = useQuery({
    queryKey: ['assistant', 'conversation', routeId],
    queryFn: () => api<{ id: string; messages: AssistantMessage[] }>(`/assistant/conversations/${routeId}`),
    enabled: needsLoad,
    gcTime: 0,
  });
  React.useEffect(() => {
    if (!routeId) {
      setConversationId(null);
      setMessages([]);
    } else if (needsLoad && saved.data?.id === routeId) {
      setConversationId(saved.data.id);
      setMessages(saved.data.messages);
    }
  }, [routeId, needsLoad, saved.data]);

  React.useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  const send = useMutation({
    mutationFn: (message: string) => api<{ conversationId: string | null; message: AssistantMessage }>('/assistant/chat', { method: 'POST', body: { message, conversationId: conversationId ?? undefined } }),
    onMutate: (message) => {
      setMessages((m) => [...m, { role: 'USER', content: message, toolsUsed: [], createdAt: new Date().toISOString() }]);
      setInput('');
    },
    onSuccess: (r) => {
      setConversationId(r.conversationId);
      setMessages((m) => [...m, r.message]);
      void queryClient.invalidateQueries({ queryKey: ['assistant', 'conversations'] });
      // Give a newly saved chat its own address, so it can be reopened from History.
      if (r.conversationId && r.conversationId !== routeId) navigate(`/assistant/${r.conversationId}`, { replace: true });
    },
    onError: (e, message) => {
      setMessages((m) => m.slice(0, -1));
      setInput(message);
      toast.error(e instanceof ApiError && e.status === 429 ? 'You’re sending messages too quickly. Wait a moment.' : errorMessage(e));
    },
  });
  const submit = (text: string) => {
    const message = text.trim();
    if (message && !send.isPending) send.mutate(message);
  };

  const newChat = () => {
    if (routeId) navigate('/assistant');
    else {
      setConversationId(null);
      setMessages([]);
    }
  };

  if (status.isPending) return <Skeleton className="h-[70vh] rounded-xl" />;
  if (status.isError) return <ErrorState error={status.error} onRetry={() => status.refetch()} />;
  if (needsLoad && saved.isError) {
    return (
      <div className="mx-auto max-w-lg pt-10">
        <ErrorState error={saved.error} onRetry={() => saved.refetch()} />
        <div className="mt-4 flex justify-center gap-2">
          <Button asChild variant="outline"><Link to="/assistant/history"><History /> Chat history</Link></Button>
          <Button asChild><Link to="/assistant"><Plus /> New chat</Link></Button>
        </div>
      </div>
    );
  }
  if (!status.data.enabled) {
    return (
      <div className="mx-auto max-w-lg pt-10">
        <Alert tone="info" title="Walletwise AI is turned off" action={<Button asChild size="sm"><Link to="/settings?tab=privacy">Settings</Link></Button>}>
          You turned off the assistant in your privacy settings. Budgeting and tracking work as normal.
        </Alert>
      </div>
    );
  }

  return (
    <Card className="flex h-[calc(100dvh-11rem)] min-h-[28rem] flex-col overflow-hidden md:h-[calc(100dvh-9rem)]">
        <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground"><Bot className="size-4" /></span>
            <div>
              <h1 className="text-sm font-semibold">Walletwise AI</h1>
              <p className="text-xs text-muted-foreground">Answers from your own records</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {status.data.mode === 'basic' ? <Badge variant="warning">Basic mode</Badge> : <Badge variant="good">AI</Badge>}
            <Button asChild variant="ghost" size="icon-sm" aria-label="AI privacy settings"><Link to="/settings?tab=privacy"><Settings2 /></Link></Button>
            <Button asChild variant="outline" size="sm" aria-label="Chat history">
              <Link to="/assistant/history"><History /><span className="hidden sm:inline">History</span></Link>
            </Button>
            <Button size="sm" aria-label="New chat" onClick={newChat} disabled={messages.length === 0 && !routeId}>
              <Plus /><span className="hidden sm:inline">New chat</span>
            </Button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-5" aria-live="polite">
          {status.data.mode === 'basic' && (
            <Alert tone="info" className="mb-4">
              The AI service isn’t configured, so Walletwise AI runs in <strong>basic mode</strong>: it recognises common questions and answers them directly from your real records using the same tools. Ask one of the questions below.
            </Alert>
          )}
          {needsLoad ? (
            <div className="mx-auto grid max-w-2xl gap-4" role="status" aria-label="Loading conversation">
              <Skeleton className="ml-auto h-10 w-2/3 rounded-2xl" />
              <Skeleton className="h-24 w-4/5 rounded-2xl" />
            </div>
          ) : messages.length === 0 ? (
            <div className="mx-auto max-w-xl pt-4 text-center">
              <Bot className="mx-auto size-8 text-primary" />
              <h2 className="mt-3 text-lg font-semibold">Ask about your money</h2>
              <p className="mt-1 text-sm text-muted-foreground">I look up your salary, budget, expenses and goals before answering — I never guess numbers.</p>
              <div className="mt-6 grid gap-2 sm:grid-cols-2">
                {suggestionsFor(currencySymbol(user?.preferences.currency ?? 'INR')).map((s) => (
                  <button key={s} onClick={() => submit(s)} className="rounded-lg border bg-card px-3 py-2.5 text-left text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <ol className="mx-auto grid max-w-2xl gap-5">
              {messages.map((m, i) => (
                <li key={i} className={cn('flex gap-3', m.role === 'USER' && 'flex-row-reverse')}>
                  <span className={cn('flex size-7 shrink-0 items-center justify-center rounded-full', m.role === 'USER' ? 'bg-slate-200 text-slate-700' : 'bg-primary text-primary-foreground')}>
                    {m.role === 'USER' ? <User className="size-3.5" /> : <Bot className="size-3.5" />}
                  </span>
                  <div className={cn('max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed', m.role === 'USER' ? 'rounded-tr-sm bg-primary text-primary-foreground' : 'rounded-tl-sm bg-muted')}>
                    {m.role === 'USER' ? m.content : <MessageText text={m.content} />}
                    {m.role === 'ASSISTANT' && (m.toolsUsed.length > 0 || m.mode === 'basic') && (
                      <p className="mt-2 flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
                        <Info className="size-3" />
                        {m.toolsUsed.length ? `Checked: ${[...new Set(m.toolsUsed)].map((t) => t.replace(/^get_|_/g, ' ').trim()).join(', ')}` : 'General answer'}
                        {m.mode === 'basic' && ' · basic mode'}
                        {m.createdAt && ` · ${formatRelative(m.createdAt)}`}
                      </p>
                    )}
                  </div>
                </li>
              ))}
              {send.isPending && (
                <li className="flex gap-3">
                  <span className="flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground"><Bot className="size-3.5" /></span>
                  <div className="flex items-center gap-1 rounded-2xl rounded-tl-sm bg-muted px-4 py-3" aria-label="Walletwise AI is thinking">
                    {[0, 1, 2].map((d) => <span key={d} className="size-1.5 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: `${d * 120}ms` }} />)}
                  </div>
                </li>
              )}
              <div ref={endRef} />
            </ol>
          )}
        </div>

        <form className="border-t p-3" onSubmit={(e) => { e.preventDefault(); submit(input); }}>
          <div className="flex items-end gap-2">
            <Textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  submit(input);
                }
              }}
              rows={1}
              maxLength={1000}
              placeholder="Ask about your budget, spending or goals…"
              className="max-h-32 min-h-10 resize-none"
              aria-label="Message"
            />
            <Button type="submit" size="icon" disabled={!input.trim()} loading={send.isPending} aria-label="Send">
              {!send.isPending && <Send />}
            </Button>
          </div>
          <p className="mt-2 text-center text-[11px] text-muted-foreground">General budgeting guidance — not investment, tax or legal advice. Walletwise AI can’t move money or change records.</p>
        </form>
    </Card>
  );
}
