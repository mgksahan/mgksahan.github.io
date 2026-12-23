import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Check, ChevronLeft, Copy, HeartPulse } from 'lucide-react';
import { toast } from 'sonner';
import { apiService } from '../../apiService';
import { Glass, ACC } from '../components/appkit';
import { btnPrimary, btnGhost, field, h2Style } from './food/ui';

// /app/activity: connect an iPhone, so Apple Health's active calories reach the Food app. A website can't read Apple Health,
// so a Shortcut on the phone sends them, with a key that can only do that (POST /activity in my-aws-environment).

// The iCloud link of the finished Shortcut, which asks for the key when it is added. Empty = show how to build it by hand.
// To fill it in: build it on an iPhone, mark the key as an import question, then Share, Copy iCloud Link.
const SHORTCUT_LINK = '';
const SHORTCUT_NAME = 'Sync activity';
const SEND_TO = `${import.meta.env.VITE_API_URL || ''}/activity`;

interface KeyStatus { createdAt: number | null; usedAt: number | null }

const when = (at: number) => {
  const d = new Date(at), time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? `today at ${time}` : `${d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })} at ${time}`;
};

function CopyField({ value, name }: { value: string; name: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 2000); } catch { input.current?.select(); toast('Press Copy on the selected text.'); }
  };
  return (
    <span className="flex gap-2">
      <input ref={input} readOnly value={value} aria-label={name} onFocus={e => e.target.select()} className={`${field} font-mono`} />
      <button type="button" onClick={() => void copy()} aria-label={`Copy ${name}`} className={`${btnGhost} shrink-0 inline-flex items-center gap-1.5`}>{done ? <Check size={14} /> : <Copy size={14} />}{done ? 'Copied' : 'Copy'}</button>
    </span>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <Glass className="p-4">
      <div className="flex gap-3">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-[12.5px] font-semibold text-zinc-200" aria-hidden>{n}</span>
        <div className="flex min-w-0 flex-1 flex-col gap-3 text-[13.5px] leading-relaxed text-zinc-400">
          <h2 className="font-semibold text-white" style={{ ...h2Style, fontSize: 15 }}>{title}</h2>
          {children}
        </div>
      </div>
    </Glass>
  );
}

const B = ({ children }: { children: ReactNode }) => <span className="font-medium text-zinc-100">{children}</span>;
const list = 'flex flex-col gap-2 pl-4 list-disc';

export function ActivityPage() {
  const [status, setStatus] = useState<KeyStatus | null>(null);
  const [error, setError] = useState('');
  const [key, setKey] = useState('');   // only right after making it: the server keeps a hash
  const [busy, setBusy] = useState(false);

  const load = () => {
    apiService.fetchActivityKey().then((s: KeyStatus) => { setStatus(s); setError(''); }).catch((e: Error) => setError(e.message));
  };
  // They leave for the Shortcuts app and come back: show at once that the first sync arrived
  useEffect(() => {
    const onShow = () => { if (document.visibilityState === 'visible') load(); };
    load();
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
  }, []);

  const act = async (job: () => Promise<void>) => {
    setBusy(true);
    try { await job(); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  };
  const make = () => {
    if (status?.createdAt && !window.confirm('Make a new key? The old one stops working, so you will need to paste the new one into your Shortcut.')) return;
    void act(async () => { const { key: made, ...s } = await apiService.createActivityKey(); setKey(made); setStatus(s); });
  };
  const cancel = () => {
    if (!window.confirm('Disconnect? Your phone can no longer send activity. What is already saved stays.')) return;
    void act(async () => { setStatus(await apiService.removeActivityKey()); setKey(''); });
  };

  const connected = !!status?.createdAt, synced = status?.usedAt;
  return (
    <div className="w-full max-w-xl mx-auto px-4 py-6 sm:py-10 flex flex-col gap-4 text-zinc-200" style={{ paddingTop: 'max(1.5rem, env(safe-area-inset-top))' }}>
      <header className="flex flex-col gap-1.5">
        <Link to="/app/food" className="self-start inline-flex items-center gap-0.5 -ml-1 text-[12px] uppercase tracking-[0.12em] font-medium text-zinc-500! hover:text-white! no-underline"><ChevronLeft size={16} aria-hidden />Food</Link>
        <h1 className="font-semibold text-white flex items-center gap-2.5" style={{ margin: 0, fontSize: 26, lineHeight: 1.15, letterSpacing: '-0.01em', maxWidth: 'none' }}>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.07] text-zinc-200"><HeartPulse size={18} aria-hidden /></span>Connect iPhone
        </h1>
        <p className="text-[13.5px] text-zinc-400" style={{ margin: 0 }}>Adds the active calories from Apple Health to your food day. You set it up once, then it runs by itself when you open an app you use every day.</p>
      </header>

      <Glass className="p-4">
        <div className="flex items-center gap-3" role="status">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: synced ? ACC.good : connected ? ACC.food : 'var(--color-zinc-600,#52525b)' }} aria-hidden />
          <span className="min-w-0 flex-1 text-[14px] text-zinc-100">
            {error || (!status ? 'Loading...' : synced ? `Last synced ${when(synced)}` : connected ? 'Waiting for the first sync' : 'Not connected yet')}
          </span>
          {error ? <button type="button" className={btnGhost} onClick={load}>Try again</button>
            : connected && <button type="button" className={btnGhost} disabled={busy} onClick={cancel}>Disconnect</button>}
        </div>
      </Glass>

      <Step n={1} title="Get your key">
        {key ? <>
          <CopyField value={key} name="key" />
          <span>Copy it now, because it won't be shown again. It can only send your activity, and can't read anything.</span>
        </> : <>
          <span>{connected ? 'You already have a key. Make a new one only if you lost it.' : 'The key lets your phone send your activity, and nothing else.'}</span>
          <button type="button" className={`${connected ? btnGhost : btnPrimary} self-start`} disabled={busy || !status} onClick={make}>{connected ? 'Make a new key' : 'Make my key'}</button>
        </>}
      </Step>

      {SHORTCUT_LINK ? (
        <Step n={2} title="Add the Shortcut">
          <span>Open this on your iPhone, tap <B>Add Shortcut</B>, and paste your key when it asks.</span>
          <a href={SHORTCUT_LINK} className={`${btnPrimary} self-start no-underline`}>Get the Shortcut</a>
        </Step>
      ) : (
        <Step n={2} title="Make the Shortcut">
          <span>In the <B>Shortcuts</B> app on your iPhone, tap <B>+</B>, name it <B>{SHORTCUT_NAME}</B> and add these two actions.</span>
          <span><B>Find Health Samples</B></span>
          <ul className={list} style={{ margin: 0 }}>
            <li>Type: <B>Active Energy</B> (some versions say Active Calories)</li>
            <li>Start Date <B>is in the last 2 days</B></li>
            <li>Group by <B>Day</B>, unit <B>kcal</B></li>
          </ul>
          <span><B>Get Contents of URL</B>, with this address:</span>
          <CopyField value={SEND_TO} name="address" />
          <ul className={list} style={{ margin: 0 }}>
            <li>Method <B>POST</B>, Request Body <B>JSON</B>, then add three Text fields:</li>
            <li><B>key</B>: paste your key</li>
            <li><B>dates</B>: choose Health Samples, tap it, pick <B>Start Date</B>, and set the date format to <B>ISO 8601</B> with the time included</li>
            <li><B>kcal</B>: choose Health Samples, tap it, pick <B>Value</B></li>
          </ul>
        </Step>
      )}

      <Step n={3} title="Run it once">
        <span>Tap the Shortcut and allow what it asks for. Then come back here: the top of this page should say when it last synced.</span>
      </Step>

      <Step n={4} title="Make it run by itself">
        <span>In Shortcuts, open <B>Automation</B>, tap <B>+</B> and choose <B>App</B>. Pick an app you open every day, such as ChatGPT, with <B>Is Opened</B> and <B>Run Immediately</B>. Then choose <B>{SHORTCUT_NAME}</B>.</span>
        <span>Don't use a time of day instead: an iPhone keeps Health data locked while the phone is locked, so it would often fail.</span>
      </Step>

      <p className="text-[12.5px] text-zinc-500" style={{ margin: 0 }}>Each time, it sends today and yesterday, so the end of a day is filled in the next day. On Android, use the Android app instead: More, then Connect Health Connect.</p>
    </div>
  );
}
