import type {CSSProperties} from 'react';
import {brand, footer} from '../content';
import {useFitText} from '../hooks/useFitText';
import {useReveals} from '../hooks/useReveals';
import {navigateTo} from '../lib/scroll';
import {useState} from 'react';

export function Footer() {
  const ref = useReveals<HTMLElement>();
  const word = useFitText<HTMLSpanElement>();
  const [done, setDone] = useState(false);

  return (
    <footer ref={ref} className="relative overflow-hidden bg-ink px-5 pt-[clamp(64px,10vh,120px)] pb-8 text-bone md:px-10">
      <div className="mx-auto max-w-[1680px]">
        <div className="grid gap-10 md:grid-cols-12">
          <div data-reveal id="viewing" className="scroll-mt-24 md:col-span-5">
            <p className="display text-[clamp(34px,3.6vw,56px)]">
              Book a private <em className="text-gold">viewing</em>
            </p>
            {done ? (
              <p role="status" className="mt-6 max-w-[440px] text-[14px] leading-[1.5] text-bone/80">
                <span className="text-gold">Demo only.</span> Your email was not stored or sent, and no viewing request was submitted.
              </p>
            ) : (
              <form
                className="mt-6 flex max-w-[440px] items-center border-b border-bone/25 pb-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  setDone(true);
                }}
              >
                <input
                  id="viewing-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="Your email"
                  aria-label="Email for a private viewing request"
                  aria-describedby="viewing-form-note"
                  className="flex-1 bg-transparent py-2 text-[14px] text-bone placeholder:text-bone/72 focus:outline-none"
                />
                <button type="submit" className="label flex min-h-11 items-center px-2 text-bone/80 hover:text-gold">
                  Preview request →
                </button>
              </form>
            )}
            {!done && (
              <p id="viewing-form-note" className="mt-3 text-[11.5px] text-bone/65">
                Demo only — your email is not stored or sent.
              </p>
            )}
          </div>
          {footer.columns.map(([title, links], i) => (
            <div key={title} data-reveal style={{'--d': `${(i + 1) * 90}ms`} as CSSProperties} className="md:col-span-2 md:col-start-auto">
              <p className="label text-bone/65">{title}</p>
              <ul className="mt-4 space-y-2.5">
                {links.map((l) => (
                  <li key={l.label}>
                    <a
                      href={l.to.startsWith('#') ? l.to : '#film'}
                      onClick={(e) => {
                        e.preventDefault();
                        navigateTo(l.to);
                      }}
                      className="text-[13.5px] text-bone/75 transition-colors hover:text-gold"
                    >
                      {l.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-[clamp(56px,10vh,120px)]" aria-hidden>
          <span ref={word} className="display inline-block leading-[0.8] whitespace-nowrap text-bone">
            SVAR<em className="text-gold">N</em>A
          </span>
        </div>

        <div className="mt-8 flex flex-col gap-3 border-t border-bone/10 pt-6 text-[11.5px] text-bone/62 md:flex-row md:justify-between">
          <p>
            © 2026 {brand.name} · {brand.collection}
          </p>
          <p className="max-w-[60ch]">{footer.concept}</p>
        </div>
      </div>
    </footer>
  );
}
