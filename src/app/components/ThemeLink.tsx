import { Link } from 'react-router';
import { Palette } from 'lucide-react';

// Opens /app/theme from an app's header. Hidden inside the Android app, where themes don't apply.
export function ThemeLink({ className = 'h-9 w-9', size = 16 }: { className?: string; size?: number }) {
  return (
    <Link to="/app/theme" title="Theme" aria-label="Theme"
      className={`shell-hide flex shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-zinc-300! hover:text-white! hover:bg-white/10 ${className}`}>
      <Palette size={size} aria-hidden />
    </Link>
  );
}
