import {type Ref} from 'react';
import {products} from '../content';
import {scrollToProgress} from '../lib/scroll';
import {PIECE_HOLDS} from '../lib/timeline';

/**
 * A thin vertical rail on the right edge: one button per piece (jumps to its
 * card), the current one lit with its name, and a gold line filling as the
 * camera travels down. `--fill`, `[data-on]` and `inert` are written by the Stage.
 */
export function ChapterRail({ref}: {ref?: Ref<HTMLElement>}) {
  return (
    <nav
      ref={ref}
      aria-label="Jump to a piece"
      style={{opacity: 0}}
      className="absolute top-1/2 right-6 z-20 -translate-y-1/2 transition-opacity duration-700 max-md:hidden"
    >
      <div className="relative flex h-[38vh] flex-col justify-between pr-4">
        <span aria-hidden className="pointer-events-none absolute top-0 right-0 h-full w-px bg-bone/15" />
        <span aria-hidden className="pointer-events-none absolute top-0 right-0 h-full w-px origin-top bg-gold [transform:scaleY(var(--fill,0))]" />
        {products.map((p, i) => (
          <button
            key={p.id}
            type="button"
            data-ch
            onClick={() => scrollToProgress(PIECE_HOLDS[i])}
            aria-label={`Go to ${p.name.join(' ')}`}
            className="group flex items-center justify-end gap-3 py-2 pl-6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
          >
            <span className="label translate-x-2 text-bone opacity-0 transition-all duration-700 ease-silk group-hover:translate-x-0 group-hover:opacity-100 group-data-[on]:translate-x-0 group-data-[on]:opacity-100">
              {p.name.join(' ')}
            </span>
            <span className="label text-bone/65 transition-colors duration-500 group-hover:text-gold group-data-[on]:text-gold">{p.index}</span>
            <span aria-hidden className="absolute right-0 h-px w-2 bg-bone/40 transition-all duration-500 group-data-[on]:w-4 group-data-[on]:bg-gold" />
          </button>
        ))}
      </div>
    </nav>
  );
}
