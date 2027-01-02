import { useEffect, useLayoutEffect, useState } from 'react';
import { Outlet, Link, useLocation } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { showThemeOn } from '../lib/themeStore';

const navLinks = [
  { to: '/diary', label: 'Diary' },
  { to: '/interests', label: 'Interests' },
  { to: '/fitness', label: 'Fitness' },
];

export function RootLayout() {
  const location = useLocation();
  const { can } = useAuth();
  const links = navLinks.filter(l => l.to !== '/fitness' || can('food') || can('gym'));
  const [isStandalone, setIsStandalone] = useState(false);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    setIsStandalone(mediaQuery.matches || (window.navigator as any).standalone === true);

    const handler = (e: MediaQueryListEvent) => {
      setIsStandalone(e.matches);
    };
    mediaQuery.addEventListener('change', handler);
    return () => mediaQuery.removeEventListener('change', handler);
  }, []);

  useLayoutEffect(() => showThemeOn(location.pathname), [location.pathname]);

  useEffect(() => {
    const isGym = location.pathname.startsWith('/gym');
    const isFitness = location.pathname.startsWith('/fitness');
    const isDiary = location.pathname.startsWith('/diary');
    const isTrackPage = location.pathname.startsWith('/app/time') || location.pathname.startsWith('/app/organizer') || location.pathname.startsWith('/track');
    const isFood = location.pathname.startsWith('/app/food');
    const isShopping = location.pathname.startsWith('/app/shopping');
    let manifest = document.querySelector("link[rel='manifest']") as HTMLLinkElement | null;

    const setDefaultFavicons = () => {
      // Remove any override favicon links
      document.querySelectorAll("link[rel*='icon']").forEach((el) => el.remove());

      const configs = [
        { rel: 'icon', href: '/favicon-black.svg', type: 'image/svg+xml', media: '(prefers-color-scheme: light)' },
        { rel: 'icon', href: '/favicon-white.svg', type: 'image/svg+xml', media: '(prefers-color-scheme: dark)' },
        { rel: 'icon', href: '/favicon-black-32.png', type: 'image/png', sizes: '32x32', media: '(prefers-color-scheme: light)' },
        { rel: 'icon', href: '/favicon-white-32.png', type: 'image/png', sizes: '32x32', media: '(prefers-color-scheme: dark)' },
        { rel: 'apple-touch-icon', href: '/favicon-black-180.png', media: '(prefers-color-scheme: light)' },
        { rel: 'apple-touch-icon', href: '/favicon-white-180.png', media: '(prefers-color-scheme: dark)' },
      ];

      configs.forEach((cfg) => {
        const link = document.createElement('link');
        link.rel = cfg.rel;
        link.href = cfg.href;
        if (cfg.type) link.type = cfg.type;
        if (cfg.sizes) link.setAttribute('sizes', cfg.sizes);
        if (cfg.media) link.media = cfg.media;
        document.head.appendChild(link);
      });
    };

    const setSingleFavicon = (iconPath: string, appleIconPath?: string) => {
      document.querySelectorAll("link[rel*='icon']").forEach((el) => el.remove());

      const link = document.createElement('link');
      link.rel = 'icon';
      link.href = iconPath;
      document.head.appendChild(link);

      if (appleIconPath) {
        const appleLink = document.createElement('link');
        appleLink.rel = 'apple-touch-icon';
        appleLink.href = appleIconPath;
        document.head.appendChild(appleLink);
      }
    };

    if (isGym) {
      setSingleFavicon('/dumbbell_icon.png', '/dumbbell_icon.png');
      if (!manifest) {
        manifest = document.createElement('link');
        manifest.rel = 'manifest';
        document.head.appendChild(manifest);
      }
      manifest.href = '/manifest.json';
    } else if (isFitness) {
      setSingleFavicon('/dumbbell_icon.png', '/dumbbell_icon.png');
      if (manifest) {
        manifest.remove();
      }
    } else if (isTrackPage) {
      setSingleFavicon('/track_icon_192.png', '/track_icon_192.png');
      if (!manifest) {
        manifest = document.createElement('link');
        manifest.rel = 'manifest';
        document.head.appendChild(manifest);
      }
      manifest.href = '/track_manifest.json';
    } else if (isFood) {
      setSingleFavicon('/food_icon_192.png', '/food_icon_180.png');
      if (!manifest) {
        manifest = document.createElement('link');
        manifest.rel = 'manifest';
        document.head.appendChild(manifest);
      }
      manifest.href = '/food_manifest.json';
    } else if (isShopping) {
      setSingleFavicon('/shopping_icon_192.png', '/shopping_icon_180.png');
      if (!manifest) {
        manifest = document.createElement('link');
        manifest.rel = 'manifest';
        document.head.appendChild(manifest);
      }
      manifest.href = '/shopping_manifest.json';
    } else if (isDiary) {
      setSingleFavicon('/favicon-black.svg', '/diary_icon.png');
      if (!manifest) {
        manifest = document.createElement('link');
        manifest.rel = 'manifest';
        document.head.appendChild(manifest);
      }
      manifest.href = '/diary_manifest.json';
    } else {
      // Check if we need to restore default favicons (e.g. if previous page had custom favicon)
      const hasMediaFavicon = document.querySelector("link[rel='icon'][media]");
      if (!hasMediaFavicon) {
        setDefaultFavicons();
      }
      if (manifest) {
        manifest.remove();
      }
    }

    // The name an iPhone suggests when adding the page to the Home Screen
    const appName = isFood ? 'Food' : isShopping ? 'Shopping' : isTrackPage ? 'Organizer' : isDiary ? 'Diary' : 'Fitness';
    document.querySelector("meta[name='apple-mobile-web-app-title']")?.setAttribute('content', appName);

    // Register PWA service worker with scoped path matching
    if ('serviceWorker' in navigator) {
      if (isGym) {
        navigator.serviceWorker.register('/sw.js', { scope: '/gym/' })
          .then((reg) => console.log('Fitness PWA SW registered:', reg.scope))
          .catch((err) => console.error('Fitness PWA SW registration failed:', err));
      } else if (isTrackPage || isFood || isShopping) {
        navigator.serviceWorker.register('/sw.js', { scope: '/app/' })
          .then((reg) => console.log('Track PWA SW registered:', reg.scope))
          .catch((err) => console.error('Track PWA SW registration failed:', err));
      } else if (isDiary) {
        navigator.serviceWorker.register('/sw.js', { scope: '/diary/' })
          .then((reg) => console.log('Diary PWA SW registered:', reg.scope))
          .catch((err) => console.error('Diary PWA SW registration failed:', err));
      }
    }
  }, [location.pathname]);

  const isHome = location.pathname === '/';
  const isGym = location.pathname.startsWith('/gym');
  const isTrack = location.pathname.startsWith('/app/time') || location.pathname.startsWith('/app/organizer') || location.pathname.startsWith('/track');
  const isApp = location.pathname === '/app' || location.pathname.startsWith('/app/');
  useEffect(() => {
    document.documentElement.classList.toggle('track-route', isTrack);
    return () => document.documentElement.classList.remove('track-route');
  }, [isTrack]);

  if (isHome) {
    return (
      <main>
        <Outlet />
      </main>
    );
  }

  if (isTrack) {
    // App shell: the window is exactly one viewport tall, the page never scrolls, panes scroll inside
    return (
      <div className="track-shell bg-background text-foreground flex flex-col">
        <main className="flex-1 min-h-0 flex flex-col">
          <Outlet />
        </main>
      </div>
    );
  }

  if (isGym || isApp || isStandalone) {
    return (
      <div className="min-h-screen bg-background text-foreground flex flex-col">
        <main className="flex-1 flex flex-col">
          <Outlet />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      <header className="shell-hide border-b border-[var(--line)] bg-[var(--bg)]/90 backdrop-blur sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-6 py-4 flex items-center justify-between text-[0.95rem]">
          <Link to="/" className="font-mono text-[var(--muted)] hover:text-[var(--ice)] transition-colors no-underline">
            sahan.gamage
          </Link>
          
          <nav className="flex items-center gap-6">
            {links.map(({ to, label }) => {
              const active = location.pathname.startsWith(to);
              return (
                <Link
                  key={to}
                  to={to}
                  className={[
                    'transition-colors no-underline',
                    active ? 'text-[var(--ice)]' : 'text-[var(--text)] hover:text-[var(--ice)]',
                  ].join(' ')}
                >
                  {label}
                </Link>
              );
            })}
          </nav>
        </div>
      </header>
      <main className="flex-1">
        <Outlet />
      </main>
    </div>
  );
}
