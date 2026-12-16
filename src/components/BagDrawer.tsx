import {useEffect, useRef, useState} from 'react';
import {formatPrice, products} from '../content';
import {bagCount, bagStore, MAX_BAG_QTY, useBag, useBagOpen, useFlash} from '../lib/bag';
import {lockScroll} from '../lib/scroll';

/** Slide-in bag on the right, plus the small toast that confirms each add. */
export function BagDrawer() {
  const bag = useBag();
  const open = useBagOpen();
  const flash = useFlash();
  const [toast, setToast] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!flash) return;
    const p = products.find((x) => x.id === flash.id);
    setToast(p ? p.name.join(' ') : 'The Gopuram set');
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [flash]);

  // Modal behaviour: lock page scroll, move focus in, keep Tab inside, give focus back on close.
  useEffect(() => {
    if (!open) return;
    opener.current = document.activeElement as HTMLElement | null;
    lockScroll(true);
    const t = window.setTimeout(() => closeBtn.current?.focus(), 60);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return bagStore.setOpen(false);
      if (e.key !== 'Tab' || !panel.current) return;
      const f = Array.from(
        panel.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"]):not([disabled])',
        ),
      );
      if (!f.length) return;
      const first = f[0];
      const last = f[f.length - 1];
      if (!panel.current.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKey);
      lockScroll(false);
      opener.current?.focus?.();
    };
  }, [open]);

  const lines = products.filter((p) => bag[p.id]);
  const subtotal = lines.reduce((a, p) => a + p.price * bag[p.id], 0);
  const count = bagCount(bag);

  return (
    <>
      {/* Toast */}
      <div
        role="status"
        className={`fixed bottom-6 left-1/2 z-50 -translate-x-1/2 transition-all duration-700 ease-silk ${
          toast ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-6 opacity-0'
        }`}
      >
        <div className="flex items-center gap-4 rounded-full bg-ink-2/90 py-2 pr-2 pl-5 text-bone shadow-[0_20px_60px_-15px_rgb(232_176_74/0.35)] ring-1 ring-gold/25 backdrop-blur-md">
          <span className="size-1.5 rounded-full bg-gold shadow-[0_0_12px_2px_rgb(232_176_74/0.8)]" />
          <span className="text-[13px] whitespace-nowrap">
            <span className="text-bone/72">Added</span> {toast}
          </span>
          <button type="button" onClick={() => bagStore.setOpen(true)} className="label min-h-11 rounded-full bg-bone px-4 py-2 text-ink">
            View bag
          </button>
        </div>
      </div>

      {/* Scrim */}
      <div
        aria-hidden
        onClick={() => bagStore.setOpen(false)}
        className={`fixed inset-0 z-50 bg-ink/60 backdrop-blur-[2px] transition-opacity duration-700 ${open ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
      />

      <aside
        ref={panel}
        id="shopping-bag"
        aria-labelledby="bag-title"
        role="dialog"
        aria-modal={open}
        aria-hidden={!open}
        inert={!open}
        data-lenis-prevent
        className={`fixed inset-y-0 right-0 z-50 flex w-full max-w-[460px] flex-col bg-ink-2 text-bone transition-transform duration-[900ms] ease-drawer ${
          open ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-bone/10 px-7 py-6">
          <h2 id="bag-title" className="display text-[34px]">
            Your <em className="text-gold">bag</em>
          </h2>
          <button type="button" ref={closeBtn} onClick={() => bagStore.setOpen(false)} className="label flex min-h-11 items-center px-2 text-bone/70 hover:text-bone">
            Close ✕
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-7 py-4">
          {lines.length === 0 ? (
            <div className="grid h-full place-items-center text-center">
              <div>
                <p className="display text-[40px] text-bone/80">
                  Still <em>water.</em>
                </p>
                <p className="mt-3 text-[13px] text-bone/68">Your bag is empty — scroll the film and add a piece.</p>
              </div>
            </div>
          ) : (
            <ul className="divide-y divide-bone/10">
              {lines.map((p) => (
                <li key={p.id} className="flex gap-4 py-5">
                  <div className="size-24 shrink-0 overflow-hidden rounded-2xl bg-[#d8c7a6]">
                    <img src={p.image} alt="" className="photo-grade h-full w-full scale-125 object-cover" />
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <p className="label text-bone/65">N°{p.index}</p>
                    <p className="display mt-1 text-[24px]">
                      {p.name[0]} <em>{p.name[1]}</em>
                    </p>
                    <p className="mt-1 text-[12px] text-bone/68">{p.material}</p>
                    <div className="mt-auto flex items-center justify-between pt-3">
                      <div className="label flex items-center rounded-full border border-bone/15 text-bone/70">
                        <button type="button" aria-label="Decrease" className="min-h-11 min-w-11" onClick={() => bagStore.set(p.id, bag[p.id] - 1)}>
                          −
                        </button>
                        <span className="w-4 text-center tabular-nums">{bag[p.id]}</span>
                        <button
                          type="button"
                          aria-label="Increase"
                          disabled={bag[p.id] >= MAX_BAG_QTY}
                          className="min-h-11 min-w-11 disabled:cursor-not-allowed disabled:opacity-35"
                          onClick={() => bagStore.set(p.id, bag[p.id] + 1)}
                        >
                          +
                        </button>
                      </div>
                      <p className="text-[14px] tabular-nums">{formatPrice(p.price * bag[p.id])}</p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="mobile-safe-bottom border-t border-bone/10 px-7 pt-5 pb-7">
          <div className="flex items-baseline justify-between">
            <p className="label text-bone/70">
              Subtotal · {count} item{count === 1 ? '' : 's'}
            </p>
            <p className="display text-[30px] tabular-nums">{formatPrice(subtotal)}</p>
          </div>
          <p className="mt-1 text-[11.5px] text-bone/62">Complimentary insured delivery and engraving.</p>
          {sent ? (
            <div role="status" className="mt-5 rounded-2xl border border-gold/30 bg-ink-3 p-4 text-[13px] leading-[1.5] text-bone/80">
              <span className="text-gold">Demo only.</span> Your email was not stored or sent, and no order was created.
              <button type="button" onClick={() => setSent(false)} className="label mt-3 block text-bone/65 hover:text-bone">
                Edit request
              </button>
            </div>
          ) : (
            <form
              className="mt-5 flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (lines.length) setSent(true);
              }}
            >
              <label htmlFor="bag-email" className="label text-bone/65">
                Your email
              </label>
              <input
                id="bag-email"
                type="email"
                autoComplete="email"
                required
                placeholder="you@example.com"
                aria-describedby="bag-request-note"
                disabled={!lines.length}
                className="h-12 rounded-full border border-bone/20 bg-transparent px-5 text-[14px] text-bone placeholder:text-bone/68 focus:border-gold focus:outline-none disabled:opacity-40"
              />
              <button type="submit" disabled={!lines.length} className="glint label h-13 w-full rounded-full bg-gold py-4 text-ink transition-opacity disabled:opacity-30">
                <span className="relative z-10">Preview request</span>
              </button>
            </form>
          )}
          <p id="bag-request-note" className="mt-3 text-center text-[10.5px] text-bone/65">Demo only — your email is not stored or sent; no payment or order is created.</p>
        </div>
      </aside>
    </>
  );
}
