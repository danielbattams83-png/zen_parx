import { useCallback, useEffect, useRef, useState } from 'react';
import GardenScene from './GardenScene.jsx';
import { deleteScene, listScenes, saveScene } from './gardenStorage.js';
import { createZenAudio } from './zenAudio.js';

const STARTER_STONES = [
  { id: 'stone-1', x: -2.35, z: -0.3, scale: 1.16, rotation: -0.32, tone: 0 },
  { id: 'stone-2', x: -0.78, z: 0.35, scale: 0.78, rotation: 0.45, tone: 1 },
  { id: 'stone-3', x: 1.05, z: -0.38, scale: 1.35, rotation: -0.18, tone: 2 },
  { id: 'stone-4', x: 2.45, z: 0.5, scale: 0.67, rotation: 0.7, tone: 1 },
  { id: 'stone-5', x: 0.12, z: 1.4, scale: 0.55, rotation: -0.5, tone: 0 },
];
const STACK_TRAY_POSITIONS = [-4.75, -3.4, -2.3, -1.4, -0.65];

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
  if (name === 'menu') return <svg {...common}><path d="M4 7h16M4 12h16M4 17h16" /></svg>;
  if (name === 'gallery') return <svg {...common}><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8.5" cy="9" r="1.5" /><path d="m21 15-5-5L5 20" /></svg>;
  if (name === 'sound') return <svg {...common}><path d="M4 10v4h4l5 4V6l-5 4H4Z" /><path d="M17 9a5 5 0 0 1 0 6m2-9a9 9 0 0 1 0 12" /></svg>;
  if (name === 'bell') return <svg {...common}><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></svg>;
  if (name === 'plus') return <svg {...common}><path d="M12 5v14M5 12h14" /></svg>;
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
  const [stones, setStones] = useState(STARTER_STONES);
  const [tool, setTool] = useState('rake');
  const [rakeStyle, setRakeStyle] = useState('classic');
  const [frozen, setFrozen] = useState(false);
  const [selectedStone, setSelectedStone] = useState(null);
  const [notice, setNotice] = useState('');
  const [lightingPreset, setLightingPreset] = useState('sunrise');
  const [lanternIntensity, setLanternIntensity] = useState(5);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [studioMenuOpen, setStudioMenuOpen] = useState(false);
  const [scenes, setScenes] = useState([]);
  const [sceneName, setSceneName] = useState('Quiet morning');
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [gardenSessionKey, setGardenSessionKey] = useState('starter');
  const [initialSandData, setInitialSandData] = useState(undefined);
  const sandApiRef = useRef(null);
  const audioRef = useRef(null);
  const stackLayoutReadyRef = useRef(false);
  if (!audioRef.current) audioRef.current = createZenAudio();

  useEffect(() => {
    listScenes().then(setScenes).catch((error) => {
      console.error('Could not open the scene gallery:', error);
      showNotice('The scene gallery could not be opened.');
    });
  }, []);

  const showNotice = useCallback((message) => {
    setNotice(message);
    window.clearTimeout(showNotice.timeout);
    showNotice.timeout = window.setTimeout(() => setNotice(''), 2600);
  }, []);

  useEffect(() => () => window.clearTimeout(showNotice.timeout), [showNotice]);

  const toggleFreeze = () => {
    setFrozen((current) => !current);
    setSelectedStone(null);
  };

  const smoothSand = () => {
    if (frozen || !sandApiRef.current) return;
    sandApiRef.current.clear();
    showNotice('The sand is smooth again.');
  };

  const resetGarden = () => {
    setStones(STARTER_STONES);
    stackLayoutReadyRef.current = false;
    setTool('rake');
    setSelectedStone(null);
    setInitialSandData(undefined);
    setGardenSessionKey(`fresh-${Date.now()}`);
    setLightingPreset('sunrise');
    setFrozen(false);
    showNotice('A fresh patch of sand.');
  };

  const addStone = () => {
    if (frozen) return;
    if (tool === 'stack' && stones.length >= 6) {
      showNotice('The stone tray is full.');
      return;
    }
    const next = stones.length + 1;
    const angle = next * 2.399;
    const radius = Math.min(0.7 + next * 0.27, 3.25);
    const stacking = tool === 'stack';
    const scale = stacking ? 0.43 : 0.62 + (next % 4) * 0.13;
    const stone = {
      id: `stone-${Date.now()}`,
      x: stacking ? STACK_TRAY_POSITIONS[Math.min(stones.length - 1, STACK_TRAY_POSITIONS.length - 1)] : Math.cos(angle) * radius,
      y: (stacking ? 0.39 : 0.31) * scale,
      z: stacking ? 0 : Math.sin(angle) * radius * 0.6,
      scale,
      rotation: angle,
      tone: next % 3,
      stackRole: stacking ? 'tray' : undefined,
    };
    setStones((current) => [...current, stone]);
    setSelectedStone(stone.id);
  };

  const refreshScenes = useCallback(async () => {
    setScenes(await listScenes());
  }, []);

  const saveCurrentScene = async (event) => {
    event?.preventDefault();
    const sandData = sandApiRef.current?.toDataURL();
    if (!sandData) {
      showNotice('The garden is still getting ready. Try again in a moment.');
      return;
    }
    const name = sceneName.trim() || `Zen scene ${scenes.length + 1}`;
    const scene = {
      id: globalThis.crypto?.randomUUID?.() ?? `scene-${Date.now()}`,
      name,
      updatedAt: Date.now(),
      sandData,
      thumbnail: sandApiRef.current.thumbnail(stones),
      stones,
      lightingPreset,
    };
    try {
      await saveScene(scene);
      await refreshScenes();
      setSceneName(`${name} II`);
      showNotice(`Saved “${name}” to your gallery.`);
    } catch (error) {
      console.error('Could not save the scene:', error);
      showNotice('Could not save this scene. Device storage may be full.');
    }
  };

  const openScene = (scene) => {
    setStones(scene.stones ?? STARTER_STONES);
    stackLayoutReadyRef.current = Boolean(scene.stones?.some((stone) => stone.stackRole));
    setTool('rake');
    setInitialSandData(scene.sandData);
    setLightingPreset(scene.lightingPreset ?? 'sunrise');
    setGardenSessionKey(`${scene.id}-${Date.now()}`);
    setSelectedStone(null);
    setFrozen(false);
    setGalleryOpen(false);
    showNotice(`Opened “${scene.name}”.`);
  };

  const removeScene = async (scene) => {
    try {
      await deleteScene(scene.id);
      await refreshScenes();
    } catch (error) {
      console.error('Could not delete the scene:', error);
      showNotice('Could not remove that scene.');
    }
  };

  const toggleAudio = async () => {
    if (audioEnabled) {
      audioRef.current.disable();
      setAudioEnabled(false);
      return;
    }
    try {
      const enabled = await audioRef.current.enable();
      setAudioEnabled(enabled);
      if (!enabled) showNotice('Audio is not available in this browser.');
    } catch (error) {
      console.error('Could not enable ambient audio:', error);
      showNotice('Audio could not be started.');
    }
  };

  const playBell = () => {
    audioRef.current.bell();
  };

  const onRakeSound = useCallback((speed) => audioRef.current?.scrape(speed), []);
  const onStoneImpact = useCallback(() => audioRef.current?.clink(0.7), []);
  const enterTool = (nextTool) => {
    if (nextTool === 'stack' && !stackLayoutReadyRef.current) {
      stackLayoutReadyRef.current = true;
      setStones((current) => {
        if (!current.length) return current;
        const baseId = [...current].sort((a, b) => b.scale - a.scale)[0].id;
        let trayIndex = 0;
        return current.map((stone) => {
          const isBase = stone.id === baseId;
          const trayPosition = trayIndex;
          if (!isBase) trayIndex += 1;
          return {
            ...stone,
            x: isBase ? 1.3 : STACK_TRAY_POSITIONS[Math.min(trayPosition, STACK_TRAY_POSITIONS.length - 1)],
            y: isBase ? 0.31 * stone.scale : 0.39 * stone.scale,
            z: 0,
            rotation: 0,
            quaternion: undefined,
            stackRole: isBase ? 'base' : 'tray',
          };
        });
      });
    } else if (nextTool === 'stack') {
      setStones((current) => current.map((stone) => stone.stackRole === 'tray'
        ? { ...stone, y: 0.39 * stone.scale, z: 0 }
        : stone));
    } else if (tool === 'stack') {
      setStones((current) => current.map((stone) => stone.stackRole === 'tray'
        ? { ...stone, y: 0.31 * stone.scale }
        : stone));
    }
    setTool(nextTool);
    setFrozen(false);
    setStudioMenuOpen(false);
  };

  const openGallery = () => {
    setStudioMenuOpen(false);
    setGalleryOpen(true);
    setFrozen(false);
  };

  const uiVisible = !frozen;

  return (
    <main className="relative h-[100dvh] min-h-[100svh] overflow-hidden bg-[#6d5a48] text-[#3d4438]" aria-label="Interactive Zen garden">
      <GardenScene
        key={gardenSessionKey}
        stones={stones}
        setStones={setStones}
        tool={tool}
        rakeStyle={rakeStyle}
        frozen={frozen}
        selectedStone={selectedStone}
        setSelectedStone={setSelectedStone}
        sandApiRef={sandApiRef}
        initialSandData={initialSandData}
        lightingPreset={lightingPreset}
        lanternIntensity={lanternIntensity}
        onRakeSound={onRakeSound}
        onStoneImpact={onStoneImpact}
      />

      <div
        className={`garden-ui pointer-events-none absolute inset-0 z-10 flex flex-col transition-opacity duration-700 ${uiVisible ? 'opacity-100' : 'invisible opacity-0'}`}
        aria-hidden={!uiVisible}
      >
        <header className="pointer-events-auto relative flex items-center justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-8 sm:pt-5">
          <div className="flex items-center gap-2">
            <a className="brand-lockup flex items-center gap-2.5 text-[#3d4438]" href="/" aria-label="Stillspace home">
              <span className="grid size-8 place-items-center rounded-full bg-[#405748]/90 text-[#f3efe3]"><Icon name="leaf" size={17} /></span>
              <span className="text-[16px] font-semibold tracking-[-0.7px]">stillspace<span className="text-[#b78356">.</span></span>
            </a>
            <button className="studio-menu-button" type="button" aria-expanded={studioMenuOpen} aria-label="Open Zen Studio menu" onClick={() => setStudioMenuOpen((open) => !open)}>
              <Icon name="menu" size={17} /><span>Studio</span>
            </button>
          </div>
          {studioMenuOpen && (
            <div className="studio-menu" role="menu" aria-label="Zen Studio">
              <p className="studio-menu-title">Zen Studio</p>
              <button type="button" role="menuitem" onClick={() => enterTool('rake')}><Icon name="rake" size={16} />Rake garden</button>
              <button type="button" role="menuitem" onClick={() => enterTool('move')}><Icon name="move" size={16} />Move stones</button>
              <button type="button" role="menuitem" onClick={() => enterTool('stack')}><Icon name="move" size={16} />Stack stones</button>
              <button type="button" role="menuitem" onClick={() => { setFrozen(true); setStudioMenuOpen(false); setSelectedStone(null); }}><Icon name="lock" size={16} />Freeze / wallpaper mode</button>
              <button type="button" role="menuitem" onClick={openGallery}><Icon name="gallery" size={16} />Gallery</button>
              <label className="studio-light-label" htmlFor="lighting-preset"><span>Lighting</span>
                <select id="lighting-preset" value={lightingPreset} onChange={(event) => setLightingPreset(event.target.value)}>
                  <option value="sunrise">Sunrise</option>
                  <option value="dusk">Dusk</option>
                  <option value="lantern">Lantern glow</option>
                </select>
              </label>
              {lightingPreset === 'lantern' && <label className="lantern-intensity"><span>Lantern</span><input aria-label="Lantern brightness" type="range" min="2" max="9" step="0.5" value={lanternIntensity} onChange={(event) => setLanternIntensity(Number(event.target.value))} /></label>}
              <div className="studio-audio-row">
                <button type="button" onClick={toggleAudio}><Icon name="sound" size={16} />{audioEnabled ? 'Mute ambience' : 'Ambient audio'}</button>
                <button type="button" aria-label="Play temple bell" title="Temple bell" onClick={playBell} disabled={!audioEnabled}><Icon name="bell" size={16} /></button>
              </div>
            </div>
          )}
          {tool === 'stack' ? (
            <button className="header-reset flex items-center gap-2 rounded-full px-2 py-2 text-[11px] text-[#405748] transition hover:bg-white/60 sm:px-3" type="button" onClick={() => enterTool('rake')}>
              <Icon name="leaf" size={15} /><span>Return to Garden</span>
            </button>
          ) : (
            <button className="header-reset flex items-center gap-2 rounded-full px-3 py-2 text-[11px] text-[#73776d] transition hover:bg-white/60 hover:text-[#374b3d]" type="button" onClick={resetGarden}>
              <Icon name="reset" size={15} /><span>Start over</span>
            </button>
          )}
        </header>

        <div className="pointer-events-none mt-auto flex justify-center px-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-5 sm:pb-7">
          <section className="garden-toolbar pointer-events-auto flex w-full max-w-[670px] flex-col gap-3 rounded-[22px] border border-white/60 px-3 py-3.5 shadow-[0_12px_42px_rgba(54,48,35,.12)] backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-4" aria-label="Garden tools">
            <div className="flex items-center gap-1 rounded-full bg-[#e7e4da]/65 p-1" role="group" aria-label="Choose garden tool">
              <ModeButton active={tool === 'rake'} icon="rake" onClick={() => enterTool('rake')}><span className="hidden sm:inline">Rake garden</span><span className="sm:hidden">Rake</span></ModeButton>
              <ModeButton active={tool === 'move'} icon="move" onClick={() => enterTool('move')}><span className="hidden sm:inline">Move stones</span><span className="sm:hidden">Move</span></ModeButton>
              <ModeButton active={tool === 'stack'} icon="move" onClick={() => enterTool('stack')}><span className="hidden sm:inline">Stack stones</span><span className="sm:hidden">Stack</span></ModeButton>
            </div>

            <div className="flex items-center justify-between gap-3 sm:justify-start">
              {tool === 'stack' ? (
                <>
                  <span className="text-[11px] text-[#74776d]">Drag a tray stone to balance your cairn</span>
                  <button className="toolbar-action" type="button" onClick={addStone} aria-label="Add a stone to the tray"><Icon name="plus" size={16} /><span className="hidden sm:inline">Stone</span></button>
                </>
              ) : <>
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
                  <option value="fine">Fine · 11 tine</option>
                  <option value="classic">Classic · 7 tine</option>
                  <option value="wide">Wide · 4 tine</option>
                  <option value="leveler">Smooth leveler</option>
                </select>
              </label>

              <span className="h-6 w-px bg-[#d6d3c8]" />
              {tool !== 'rake' && <button className="toolbar-action" type="button" onClick={addStone} aria-label="Add a stone"><Icon name="plus" size={16} /><span className="hidden sm:inline">Stone</span></button>}
              <button className="toolbar-action" type="button" onClick={smoothSand} disabled={frozen} aria-label="Smooth sand">
                <Icon name="reset" size={15} /><span className="action-label hidden sm:inline">Smooth sand</span><span className="action-label sm:hidden">Smooth</span>
              </button>
              <button className="freeze-action" type="button" onClick={toggleFreeze} aria-label="Freeze / wallpaper mode" aria-pressed={frozen}>
                <Icon name="lock" size={15} /><span>Freeze</span>
              </button>
              </>}
            </div>
          </section>
        </div>

        <footer className="pointer-events-none absolute bottom-2 hidden w-full justify-center text-[8px] font-semibold tracking-[1.4px] text-[#8c8a7e] sm:flex">
          TAKE A BREATH · YOU’RE RIGHT WHERE YOU NEED TO BE
        </footer>
      </div>

      {galleryOpen && (
        <div className="gallery-layer" role="presentation">
          <button className="gallery-backdrop" type="button" aria-label="Close scene gallery" onClick={() => setGalleryOpen(false)} />
          <aside className="gallery-drawer" role="dialog" aria-modal="true" aria-labelledby="gallery-title">
            <div className="gallery-heading">
              <div><p className="eyebrow">YOUR QUIET PLACES</p><h2 id="gallery-title">Scene gallery</h2></div>
              <button className="gallery-close" type="button" aria-label="Close gallery" onClick={() => setGalleryOpen(false)}>×</button>
            </div>
            <form className="gallery-save-form" onSubmit={saveCurrentScene}>
              <label htmlFor="scene-name">Save this garden</label>
              <div className="gallery-save-row">
                <input id="scene-name" value={sceneName} maxLength={48} onChange={(event) => setSceneName(event.target.value)} placeholder="Name your scene" />
                <button type="submit">Save scene</button>
              </div>
            </form>
            <div className="gallery-list" aria-live="polite">
              {scenes.length === 0 ? (
                <div className="gallery-empty"><Icon name="gallery" size={26} /><p>Your saved gardens will appear here.</p><span>Keep a sand pattern, stone stack, and light you want to return to.</span></div>
              ) : scenes.map((scene) => (
                <article className="scene-card" key={scene.id}>
                  <img src={scene.thumbnail} alt={`Thumbnail of ${scene.name}`} />
                  <div className="scene-card-copy"><h3>{scene.name}</h3><p>{scene.lightingPreset ?? 'sunrise'} · {new Date(scene.updatedAt).toLocaleDateString()}</p></div>
                  <div className="scene-card-actions">
                    <button type="button" onClick={() => openScene(scene)}>Open</button>
                    <button className="scene-delete" type="button" aria-label={`Delete ${scene.name}`} onClick={() => removeScene(scene)}>Delete</button>
                  </div>
                </article>
              ))}
            </div>
            <p className="gallery-storage-note">Scenes are stored on this device.</p>
          </aside>
        </div>
      )}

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
