import {useEffect, useState} from 'react';
import {brand, nav} from '../content';
import {bagCount, bagStore, useBag, useBagOpen, useFlash} from '../lib/bag';
import {navigateTo} from '../lib/scroll';

/**
 * Thin top bar, white in `mix-blend-difference` so it reads over both the
 * night film and the ivory cards.
 */
export function Nav() {
  const bag = useBag();
  const open = useBagOpen();
  const flash = useFlash();
  const count = bagCount(bag);
  const [bump, setBump] = useState(0);

  useEffect(() => {
    if (flash) setBump(flash.at);
  }, [flash]);

  return (
    <header className="fixed inset-x-0 top-0 z-40 text-white mix-blend-difference">
      <div className="mx-auto flex h-16 max-w-[1680px] items-center justify-between px-5 md:h-20 md:px-10">
        <a href="#top" className="flex items-baseline gap-3" aria-label={`${brand.name} home`}>
          <span className="display text-[22px] tracking-[0.18em] md:text-[24px]">{brand.name}</span>
        </a>

        <nav className="flex items-center gap-8 max-md:hidden" aria-label="Primary">
          {nav.map((n) => (
            <a
              key={n.label}
              href={n.to.startsWith('#') ? n.to : '#film'}
              onClick={(e) => {
                e.preventDefault();
                navigateTo(n.to);
              }}
              className="group relative text-[12.5px] tracking-[0.02em] text-white/80 transition-colors hover:text-white"
            >
              {n.label}
              <span className="absolute -bottom-1 left-0 h-px w-full origin-right scale-x-0 bg-white transition-transform duration-500 ease-silk group-hover:origin-left group-hover:scale-x-100" />
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-5">
          <a
            href="#set"
            onClick={(e) => {
              e.preventDefault();
              navigateTo('#set');
            }}
            className="label flex min-h-11 items-center px-2 text-white/85 hover:text-white md:hidden"
          >
            Shop the set
          </a>
          <button
            type="button"
            onClick={() => bagStore.setOpen(true)}
            className="label flex min-h-11 items-center gap-2 px-2 text-white/85 hover:text-white"
            aria-label={`Open shopping bag, ${count} item${count === 1 ? '' : 's'}`}
            aria-expanded={open}
            aria-controls="shopping-bag"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.2">
              <path d="M3 5.5h10l-.8 8.5H3.8L3 5.5Z" />
              <path d="M5.6 5.5V4.4a2.4 2.4 0 0 1 4.8 0v1.1" />
            </svg>
            <span>Bag</span>
            <span key={bump} className={`inline-block tabular-nums ${bump ? 'bump' : ''}`}>
              ({count})
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
