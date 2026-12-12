import { useCallback, useEffect, useRef, useState } from 'react';
import GardenScene from './GardenScene.jsx';

const STORAGE_KEY = 'stillspace-garden-v2';
const STARTER_STONES = [
  { id: 'stone-1', x: -2.35, z: -0.3, scale: 1.16, rotation: -0.32, tone: 0 },
  { id: 'stone-2', x: -0.78, z: 0.35, scale: 0.78, rotation: 0.45, tone: 1 },
  { id: 'stone-3', x: 1.05, z: -0.38, scale: 1.35, rotation: -0.18, tone: 2 },
  { id: 'stone-4', x: 2.45, z: 0.5, scale: 0.67, rotation: 0.7, tone: 1 },
  { id: 'stone-5', x: 0.12, z: 1.4, scale: 0.55, rotation: -0.5, tone: 0 },
];

function readSavedGarden() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return null;
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed.stones) || typeof parsed.sandData !== 'string') return null;
    return parsed;
  } catch (error) {
    console.error('Could not restore the saved garden:', error);
    return null;
  }
}

function Icon({ name, size = 18 }) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.7,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  };
  if (name === 'leaf') return <svg {...common}><path d="M20 4c-8 0-14 3.5-14 10a6 6 0 0 0 6 6c6.5 0 8-8 8-16Z" /><path d="M4 21c3-5 6-7 11-10" /></svg>;
  if (name === 'rake') return <svg {...common}><path d="m5 5 14 14M8 3 3 8M12 3 3 12M16 3 3 16M20 4 4 20" /></svg>;
  if (name === 'move') return <svg {...common}><path d="M12 3v18M3 12h18M12 3l-3 3m3-3 3 3M21 12l-3-3m3 3-3 3M12 21l-3-3m3 3 3-3M3 12l3-3m-3 3 3 3" /></svg>;
  if (name === 'reset') return <svg {...common}><path d="M3 11a9 9 0 1 1 2.6 6.4" /><path d="M3 4v7h7" /></svg>;
  if (name === 'lock') return <svg {...common}><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /><path d="M12 14v3" /></svg>;
  if (name === 'unlock') return <svg {...common}><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 7.5-2" /><path d="M12 14v3" /></svg>;
  if (name === 'spark') return <svg {...common}><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z" /><path d="m19 16 .9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9L19 16Z" /></svg>;
  return null;
}

function ModeButton({ active, icon, children, onClick }) {
  return (
    <button
      className={`mode-button flex min-h-10 items-center justify-center gap-2 rounded-full px-4 text-[12px] font-medium transition-colors ${active ? 'mode-button-active' : ''}`}
      type="button"
      aria-pressed={active}
      onClick={onClick}
    >
      <Icon name={icon} size={15} />
      {children}
    </button>
  );
}

export default function App() {
  const [savedGarden] = useState(readSavedGarden);
  const [stones, setStones] = useState(() => savedGarden?.stones ?? STARTER_STONES);
  const [tool, setTool] = useState('rake');
  const [rakeStyle, setRakeStyle] = useState('classic');
  const [frozen, setFrozen] = useState(() => Boolean(savedGarden));
  const [selectedStone, setSelectedStone] = useState(null);
  const [notice, setNotice] = useState('');
  const sandApiRef = useRef(null);

  const showNotice = useCallback((message) => {
    setNotice(message);
    window.clearTimeout(showNotice.timeout);
    showNotice.timeout = window.setTimeout(() => setNotice(''), 2600);
  }, []);

  useEffect(() => () => window.clearTimeout(showNotice.timeout), [showNotice]);

  const toggleFreeze = () => {
    if (frozen) {
      setFrozen(false);
      setSelectedStone(null);
      showNotice('Your garden is ready for you.');
      return;
    }

    try {
      const sandData = sandApiRef.current?.toDataURL();
      if (!sandData) {
        showNotice('The garden is still getting ready. Try again in a moment.');
        return;
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ stones, sandData }));
      setFrozen(true);
      setSelectedStone(null);
    } catch (error) {
      console.error('Could not save the garden:', error);
      showNotice('Could not save. Check your browser storage settings.');
    }
  };

  const smoothSand = () => {
    if (frozen || !sandApiRef.current) return;
    sandApiRef.current.clear();
    showNotice('The sand is smooth again.');
  };

  const resetGarden = () => {
    setStones(STARTER_STONES);
    setSelectedStone(null);
    sandApiRef.current?.clear();
    setFrozen(false);
    try {
      localStorage.removeItem(STORAGE_KEY);
      showNotice('A fresh patch of sand.');
    } catch (error) {
      console.error('Could not clear the saved garden:', error);
      showNotice('The garden reset, but the saved copy could not be cleared.');
    }
  };

  const addStone = () => {
    if (frozen) return;
    const next = stones.length + 1;
    const angle = next * 2.399;
    const radius = Math.min(0.7 + next * 0.27, 3.25);
    const stone = {
      id: `stone-${Date.now()}`,
      x: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius * 0.6,
      scale: 0.62 + (next % 4) * 0.13,
      rotation: angle,
      tone: next % 3,
    };
    setStones((current) => [...current, stone]);
    setSelectedStone(stone.id);
  };

  const uiVisible = !frozen;

  return (
    <main className="relative min-h-[100svh] overflow-hidden bg-[#f3efe3] text-[#3d4438]">
      <GardenScene
        stones={stones}
        setStones={setStones}
        tool={tool}
        rakeStyle={rakeStyle}
        frozen={frozen}
        selectedStone={selectedStone}
        setSelectedStone={setSelectedStone}
        sandApiRef={sandApiRef}
        initialSandData={savedGarden?.sandData}
      />

      <div
        className={`garden-ui pointer-events-none absolute inset-0 z-10 flex flex-col transition-opacity duration-700 ${uiVisible ? 'opacity-100' : 'invisible opacity-0'}`}
        aria-hidden={!uiVisible}
      >
        <header className="pointer-events-auto flex items-center justify-between px-5 pt-5 sm:px-8 sm:pt-7">
          <a className="brand-lockup flex items-center gap-2.5 text-[#3d4438]" href="/" aria-label="Stillspace home">
            <span className="grid size-9 place-items-center rounded-full bg-[#405748] text-[#f3efe3]"><Icon name="leaf" size={19} /></span>
            <span className="text-[17px] font-semibold tracking-[-0.7px]">stillspace<span className="text-[#b78356]">.</span></span>
          </a>
          <div className="hidden items-center gap-2 text-[9px] font-semibold tracking-[1.7px] text-[#73776d] sm:flex">
            <span className="size-1.5 rounded-full bg-[#9da58b]" /> YOUR DAILY MOMENT OF CALM
          </div>
          <button className="header-reset flex items-center gap-2 rounded-full px-3 py-2 text-[11px] text-[#73776d] transition hover:bg-white/60 hover:text-[#374b3d]" type="button" onClick={resetGarden}>
            <Icon name="reset" size={15} /><span>Start over</span>
          </button>
        </header>

        <section className="pointer-events-none mt-7 text-center sm:mt-12" aria-labelledby="page-title">
          <div className="mb-2 flex items-center justify-center gap-2 text-[9px] font-semibold tracking-[2px] text-[#858779]">
            <span className="h-px w-[18px] bg-[#b7ad98]" /> A SPACE TO SLOW DOWN
          </div>
          <h1 id="page-title" className="font-serif text-[40px] leading-[1.08] tracking-[-1.3px] text-[#343c34] sm:text-[52px]">
            Find your <em className="font-normal text-[#778575]">stillness.</em>
          </h1>
          <p className="mx-auto mt-2 max-w-[290px] text-[12px] text-[#898a7f] sm:max-w-none sm:text-[13px]">
            A little sand, a few stones, and a moment that’s just yours.
          </p>
        </section>

        <div className="pointer-events-none mt-auto flex justify-center px-3 pb-7 sm:pb-10">
          <section className="garden-toolbar pointer-events-auto flex w-full max-w-[670px] flex-col gap-3 rounded-[22px] border border-white/60 px-3 py-3.5 shadow-[0_12px_42px_rgba(54,48,35,.12)] backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-4" aria-label="Garden tools">
            <div className="flex items-center gap-1 rounded-full bg-[#e7e4da]/65 p-1" role="group" aria-label="Choose garden tool">
              <ModeButton active={tool === 'rake'} icon="rake" onClick={() => setTool('rake')}>Rake</ModeButton>
              <ModeButton active={tool === 'move'} icon="move" onClick={() => setTool('move')}>Move stones</ModeButton>
            </div>

            <div className="flex items-center justify-between gap-3 sm:justify-start">
              <label className="flex items-center gap-2 text-[11px] text-[#74776d]" htmlFor="rake-style">
                <span className="hidden sm:inline"><Icon name="rake" size={14} /></span>
                <span className="rake-name">Rake</span>
                <select
                  id="rake-style"
                  className="rake-select h-9 rounded-full border border-white/75 bg-white/65 px-3 text-[11px] text-[#465043] outline-none ring-[#8b9784] transition focus:ring-2"
                  aria-label="Rake size and style"
                  value={rakeStyle}
                  onChange={(event) => setRakeStyle(event.target.value)}
                  disabled={frozen || tool !== 'rake'}
                >
                  <option value="fine">Fine · 5 tine</option>
                  <option value="classic">Classic · 7 tine</option>
                  <option value="wide">Wide · 9 tine</option>
                </select>
              </label>

              <span className="h-6 w-px bg-[#d6d3c8]" />
              <button className="toolbar-action" type="button" onClick={smoothSand} disabled={frozen} aria-label="Smooth sand">
                <Icon name="reset" size={15} /><span className="action-label hidden sm:inline">Smooth sand</span><span className="action-label sm:hidden">Smooth</span>
              </button>
              <button className="freeze-action" type="button" onClick={toggleFreeze} aria-label="Freeze / wallpaper mode" aria-pressed={frozen}>
                <Icon name="lock" size={15} /><span>Freeze</span>
              </button>
            </div>
          </section>
        </div>

        <footer className="pointer-events-none absolute bottom-2 hidden w-full justify-center text-[8px] font-semibold tracking-[1.4px] text-[#8c8a7e] sm:flex">
          TAKE A BREATH · YOU’RE RIGHT WHERE YOU NEED TO BE
        </footer>
      </div>

      <button
        className={`wallpaper-unlock fixed right-4 top-4 z-20 grid size-10 place-items-center rounded-full border border-white/30 bg-[#34483c]/40 text-[#fffdf5]/90 backdrop-blur-md transition-opacity duration-500 hover:bg-[#34483c]/65 hover:text-white sm:right-6 sm:top-6 ${frozen ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
        type="button"
        onClick={toggleFreeze}
        aria-label="Unlock garden editing"
        title="Unlock garden editing"
      >
        <Icon name="unlock" size={17} />
      </button>

      <div
        className={`toast fixed bottom-7 left-1/2 z-30 -translate-x-1/2 rounded-full bg-[#405748]/95 px-4 py-2.5 text-xs text-white shadow-xl transition-all duration-300 ${notice && !frozen ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-2 opacity-0'}`}
        role="status"
        aria-live="polite"
        aria-hidden={frozen || !notice}
      >
        {notice}
      </div>
    </main>
  );
}
