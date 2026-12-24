import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Check, ChevronLeft, Copy, HeartPulse } from 'lucide-react';
import { toast } from 'sonner';
import { apiService } from '../../apiService';
import { Glass, ACC } from '../components/appkit';
import { btnPrimary, btnGhost, field, h2Style } from './food/ui';

// /app/activity: connect an iPhone, so Apple Health's active calories reach the Food app. A website can't read Apple Health
// or build a Shortcut, so the person builds one that sends them to their own address (POST /activity in my-aws-environment).
// The page does what it can: one thing to paste, buttons that open Shortcuts and run it, and what went wrong with the last try.

// The iCloud link of the finished Shortcut, which asks for the address when it is added. Empty = show how to build it by hand.
// To fill it in: build it on an iPhone, make the URL an import question, then Share, Copy iCloud Link.
const SHORTCUT_LINK = '';
const SHORTCUT_NAME = 'Sync activity';   // the run button finds it by this name
const RUN_LINK = `shortcuts://run-shortcut?name=${encodeURIComponent(SHORTCUT_NAME)}`;
const CHECK_MS = 4000;

interface Status { createdAt: number | null; syncedAt: number | null; saved: { date: string; activeKcal: number }[]; problem: { at: number; text: string } | null }

// The server keeps only a hash of the key. The address stays on this device until the first sync, because an iPhone may reload
// the page while they are in Shortcuts. (Signing in as someone else clears it: lib/deviceData.ts.)
const KEPT = 'activity_address_v1';
const keepAddress = (address: string, createdAt: number | null) => { try { localStorage.setItem(KEPT, JSON.stringify({ address, createdAt })); } catch { /* storage blocked */ } };
const keptAddress = (createdAt: number | null): string => {
  try { const kept = JSON.parse(localStorage.getItem(KEPT) || 'null'); return createdAt && kept?.createdAt === createdAt ? kept.address : ''; } catch { return ''; }
};
const dropAddress = () => { try { localStorage.removeItem(KEPT); } catch { /* storage blocked */ } };

const when = (at: number) => {
  const d = new Date(at), time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? `today at ${time}` : `${d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })} at ${time}`;
};
const dayName = (date: string) => new Date(`${date}T12:00`).toLocaleDateString([], { weekday: 'long' });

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

function Step({ n, title, done, children }: { n: number; title: string; done?: boolean; children: ReactNode }) {
  return (
    <Glass className="p-4">
      <div className="flex gap-3">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-[12.5px] font-semibold text-zinc-200" style={done ? { color: ACC.good } : undefined} aria-hidden>{done ? <Check size={14} strokeWidth={3} /> : n}</span>
        <div className="flex min-w-0 flex-1 flex-col gap-3 text-[13.5px] leading-relaxed text-zinc-400">
          <h2 className="font-semibold text-white" style={{ ...h2Style, fontSize: 15 }}>{title}</h2>
          {children}
        </div>
      </div>
    </Glass>
  );
}

const B = ({ children }: { children: ReactNode }) => <span className="font-medium text-zinc-100">{children}</span>;
const Taps = ({ start, children }: { start?: number; children: ReactNode }) => <ol start={start} className="flex flex-col gap-2.5 pl-5 list-decimal marker:text-zinc-500" style={{ margin: 0 }}>{children}</ol>;
// How a finished action should read in Shortcuts, to compare with
const Action = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className="rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2.5 text-[13px] leading-relaxed text-zinc-300"><div className="text-[11.5px] text-zinc-500">{name}</div>{children}</div>
);
const V = ({ children }: { children: ReactNode }) => <span className="rounded bg-sky-300/15 px-1 text-sky-200">{children}</span>;
const linkBtn = `${btnPrimary} self-start no-underline`;

export function ActivityPage() {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const onIphone = /iPhone/.test(navigator.userAgent);

  const connected = !!status?.createdAt, synced = !!status?.syncedAt;
  const address = keptAddress(status?.createdAt ?? null);

  const show = (next: Status) => { if (next.syncedAt) dropAddress(); setStatus(next); setError(''); };
  const load = () => { apiService.fetchActivityKey().then(show).catch((e: Error) => setError(e.message)); };
  // While they set it up, look for the first sync by itself; also whenever they come back from Shortcuts
  const waiting = connected && (!synced || !!status?.problem);
  useEffect(() => {
    const look = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', look);
    const timer = waiting ? setInterval(look, CHECK_MS) : undefined;
    return () => { document.removeEventListener('visibilitychange', look); clearInterval(timer); };
  }, [waiting]);
  useEffect(load, []);

  const act = async (job: () => Promise<void>) => {
    setBusy(true);
    try { await job(); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  };
  const make = () => {
    if (connected && !window.confirm('Make a new address? The old one stops working, so you will need to paste the new one into your Shortcut.')) return;
    void act(async () => {
      const { key, ...next } = await apiService.createActivityKey();
      keepAddress(`${import.meta.env.VITE_API_URL}/activity?key=${key}`, next.createdAt);
      show(next);
    });
  };
  const disconnect = () => {
    if (!window.confirm('Disconnect? Your phone can no longer send activity. What is already saved stays.')) return;
    void act(async () => { show(await apiService.removeActivityKey()); dropAddress(); });
  };

  const days = [...(status?.saved ?? [])].sort((a, b) => b.date.localeCompare(a.date)).map(d => `${dayName(d.date)} ${d.activeKcal.toLocaleString()} kcal`).join(', ');
  const headline = error || (!status ? 'Loading...' : status.problem ? 'The last try didn\'t work' : synced ? `Last synced ${when(status.syncedAt!)}` : connected ? 'Waiting for the first sync' : 'Not connected yet');
  const detail = error ? '' : status?.problem ? `${status.problem.text} (${when(status.problem.at)})` : days;

  return (
    <div className="w-full max-w-xl mx-auto px-4 py-6 sm:py-10 flex flex-col gap-4 text-zinc-200" style={{ paddingTop: 'max(1.5rem, env(safe-area-inset-top))' }}>
      <header className="flex flex-col gap-1.5">
        <Link to="/app/food" className="self-start inline-flex items-center gap-0.5 -ml-1 text-[12px] uppercase tracking-[0.12em] font-medium text-zinc-500! hover:text-white! no-underline"><ChevronLeft size={16} aria-hidden />Food</Link>
        <h1 className="font-semibold text-white flex items-center gap-2.5" style={{ margin: 0, fontSize: 26, lineHeight: 1.15, letterSpacing: '-0.01em', maxWidth: 'none' }}>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.07] text-zinc-200"><HeartPulse size={18} aria-hidden /></span>Connect iPhone
        </h1>
        <p className="text-[13.5px] text-zinc-400" style={{ margin: 0 }}>Adds the active calories from Apple Health, Apple Watch included, to your food day. You set it up once, then it runs by itself. Nothing to install: it uses Apple's Shortcuts app.</p>
      </header>

      {!onIphone && !synced && <Glass className="p-4"><span className="text-[13.5px] text-zinc-300">Open this page on the iPhone you want to connect, signed in to your own account. The buttons below only work there.</span></Glass>}

      <div className="sticky top-2 z-10 rounded-2xl bg-[var(--raise,#141518)]">
        <Glass className="p-4">
          <div className="flex items-center gap-3">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: error || status?.problem ? ACC.late : synced ? ACC.good : connected ? ACC.food : 'var(--color-zinc-600,#52525b)' }} aria-hidden />
            <div className="min-w-0 flex-1" role="status">
              <div className="text-[14px] text-zinc-100">{headline}</div>
              {detail && <div className="text-[12.5px] leading-snug text-zinc-400">{detail}</div>}
            </div>
            {error ? <button type="button" className={btnGhost} onClick={load}>Try again</button>
              : connected && <button type="button" className={btnGhost} disabled={busy} onClick={disconnect}>Disconnect</button>}
          </div>
        </Glass>
      </div>

      {!synced && <Glass className="p-4">
        <div className="flex flex-col gap-3 text-[13.5px] leading-relaxed text-zinc-400">
          <h2 className="font-semibold text-white" style={{ ...h2Style, fontSize: 15 }}>First, check that Health has your calories</h2>
          <span>Open the <B>Health</B> app, tap <B>Browse</B>, then <B>Activity</B>, then <B>Active Energy</B>. If you see numbers for today or yesterday, go on to step 1.</span>
          <details>
            <summary className="cursor-pointer font-medium text-zinc-100">No numbers there?</summary>
            <ul className="mt-2.5 flex flex-col gap-2.5 pl-5 list-disc marker:text-zinc-500" style={{ marginBottom: 0 }}>
              <li>In Health, tap your picture, then <B>Devices</B>, then your Apple Watch, then <B>Privacy Settings</B>. Turn on <B>Fitness Tracking</B>.</li>
              <li>In the <B>Watch</B> app, under <B>My Watch</B>: check that <B>Passcode</B> has <B>Wrist Detection</B> on, and that <B>Health</B>, <B>Health Details</B> has your height, weight and age.</li>
              <li>Wear the watch, walk for a few minutes, and look again.</li>
            </ul>
          </details>
          <span>Until there are numbers in Health, there is nothing for the Shortcut to send.</span>
        </div>
      </Glass>}

      <Step n={1} title="Get your address" done={connected}>
        {address ? <>
          <CopyField value={address} name="address" />
          <span>You'll paste this in step 2. It's only for you, and it can only add your activity, not read anything.</span>
        </> : <>
          <span>{connected ? 'Your address is already in your Shortcut. Make a new one only if you need to set it up again.' : 'Your phone sends your activity to this address. It can\'t be used for anything else.'}</span>
          <button type="button" className={`${connected ? btnGhost : btnPrimary} self-start`} disabled={busy || !status} onClick={make}>{connected ? 'Make a new address' : 'Make my address'}</button>
        </>}
      </Step>

      {SHORTCUT_LINK ? (
        <Step n={2} title="Add the Shortcut" done={synced}>
          <span>Tap <B>Add Shortcut</B>, and paste your address when it asks.</span>
          <a href={SHORTCUT_LINK} className={linkBtn}>Get the Shortcut</a>
        </Step>
      ) : (
        <Step n={2} title="Build the Shortcut" done={synced}>
          <span>You do this once. Copy your address first, then come back to this page whenever you need the next line.</span>
          <a href="shortcuts://create-shortcut" className={linkBtn}>Open a new Shortcut</a>
          <Taps>
            <li>Tap the name at the top, choose <B>Rename</B>, and call it exactly <B>{SHORTCUT_NAME}</B>.</li>
            <li>Search for <B>Find Health Samples</B> and add it.</li>
            <li>It starts out looking for <B>Steps</B>. Tap the word <B>Steps</B> itself: it's a button that opens the list of everything in Health. Search that list for <B>Active</B> and choose <B>Active Energy</B> (it may be called Active Calories). Don't choose Resting Energy.</li>
            <li>Set <B>Start Date</B> to <B>is in the last</B> <B>2 days</B>. If there is no Start Date line, tap <B>Add Filter</B>.</li>
            <li>Tap the arrow to show more. Set <B>Group By</B> to <B>Day</B> and <B>Unit</B> to <B>kcal</B>. Leave <B>Limit</B> off.</li>
          </Taps>
          <Action name="It should now read">Find <V>All Health Samples</V> where Type is <V>Active Energy</V>, Start Date is in the last <V>2 days</V>. Group by <V>Day</V>, unit <V>kcal</V></Action>
          <Taps start={6}>
            <li>Below it, search for <B>Get Contents of URL</B> and add it.</li>
            <li>Tap <B>URL</B> and paste your address.</li>
            <li>Tap the arrow to show more. Set <B>Method</B> to <B>POST</B> and <B>Request Body</B> to <B>JSON</B>.</li>
            <li>Tap <B>Add new field</B>, then <B>Text</B>. Type <B>dates</B> on the left. On the right, choose <B>Health Samples</B> from the bar above the keyboard, tap it, and pick <B>Start Date</B>. Set <B>Date Format</B> to <B>ISO 8601</B> and turn on <B>Include ISO 8601 Time</B>.</li>
            <li>Add another <B>Text</B> field. Type <B>kcal</B> on the left. On the right, choose <B>Health Samples</B>, tap it, and pick <B>Value</B>.</li>
          </Taps>
          <Action name="It should now read">Get contents of <V>your address</V><br />Method POST, Request Body JSON<br />dates: <V>Start Date</V><br />kcal: <V>Value</V></Action>
          <span>Tap <B>Done</B>.</span>
        </Step>
      )}

      <Step n={3} title="Try it" done={synced}>
        <span>Tap this, and allow everything it asks for: Health, and sending to this site.</span>
        <a href={RUN_LINK} className={linkBtn}>Run it now</a>
        <span>Then come back here. The top of the page shows the calories that arrived, or what to fix. Compare them with <B>Active Energy</B> in the Health app: they should be about the same.</span>
      </Step>

      <Step n={4} title="Make it run by itself">
        <a href="shortcuts://" className={linkBtn}>Open Shortcuts</a>
        <Taps>
          <li>Tap <B>Automation</B> at the bottom, then <B>+</B>, then <B>App</B>.</li>
          <li>Choose a few apps you open every day, such as Messages, Instagram or ChatGPT. More apps means fresher numbers. Food itself can't be chosen, because it's a website.</li>
          <li>Keep <B>Is Opened</B> on, choose <B>Run Immediately</B>, and tap <B>Next</B>.</li>
          <li>Choose <B>{SHORTCUT_NAME}</B>.</li>
        </Taps>
        <span>Don't pick a time of day instead. Health data is locked while the iPhone is locked, so it would often fail.</span>
      </Step>

      <p className="text-[12.5px] text-zinc-500" style={{ margin: 0 }}>Each time, it sends today and yesterday, so the end of a day is filled in the next day. On Android, use the Android app instead: More, then Connect Health Connect.</p>
    </div>
  );
}
