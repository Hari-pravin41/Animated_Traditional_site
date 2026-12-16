import {useCallback, useEffect, useState} from 'react';
import {startScroll} from './lib/scroll';
import {useReducedMotion} from './hooks/useReducedMotion';
import {Nav} from './components/Nav';
import {Stage} from './components/Stage';
import {Closing} from './components/Closing';
import {Footer} from './components/Footer';
import {BagDrawer} from './components/BagDrawer';
import {Preloader} from './components/Preloader';

export default function App() {
  const reduced = useReducedMotion();
  const [progress, setProgress] = useState(0);
  const onProgress = useCallback((p: number) => setProgress((cur) => Math.max(cur, p)), []);

  useEffect(() => startScroll(reduced), [reduced]);

  return (
    <div id="top">
      <a
        href="#set"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[80] focus:rounded-full focus:bg-bone focus:px-5 focus:py-3 focus:text-ink"
      >
        Skip the film
      </a>
      <Preloader progress={progress} reduceMotion={reduced} />
      <Nav />
      <main>
        <Stage onProgress={onProgress} reduceMotion={reduced} />
        <Closing />
      </main>
      <Footer />
      <BagDrawer />
      <div className="grain" aria-hidden />
    </div>
  );
}
