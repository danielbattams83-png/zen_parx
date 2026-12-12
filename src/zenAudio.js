export function createZenAudio() {
  let context;
  let windGain;
  let scrapeGain;
  let enabled = false;

  const ensureContext = () => {
    if (context) return context;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    context = new AudioContextClass();
    const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let index = 0; index < data.length; index += 1) data[index] = (Math.random() * 2 - 1) * 0.45;

    const wind = context.createBufferSource();
    wind.buffer = buffer;
    wind.loop = true;
    const windFilter = context.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 460;
    windGain = context.createGain();
    windGain.gain.value = 0;
    wind.connect(windFilter).connect(windGain).connect(context.destination);
    wind.start();

    const scrape = context.createBufferSource();
    scrape.buffer = buffer;
    scrape.loop = true;
    const scrapeFilter = context.createBiquadFilter();
    scrapeFilter.type = 'bandpass';
    scrapeFilter.frequency.value = 1250;
    scrapeFilter.Q.value = 0.72;
    scrapeGain = context.createGain();
    scrapeGain.gain.value = 0;
    scrape.connect(scrapeFilter).connect(scrapeGain).connect(context.destination);
    scrape.start();
    return context;
  };

  const enable = async () => {
    const audioContext = ensureContext();
    if (!audioContext) return false;
    enabled = true;
    await audioContext.resume();
    windGain.gain.setTargetAtTime(0.024, audioContext.currentTime, 0.8);
    return true;
  };

  const disable = () => {
    enabled = false;
    if (!context) return;
    windGain.gain.setTargetAtTime(0, context.currentTime, 0.25);
    scrapeGain.gain.setTargetAtTime(0, context.currentTime, 0.06);
  };

  return {
    enable,
    disable,
    scrape(speed) {
      if (!context || !enabled) return;
      const target = Math.min(0.085, Math.max(0, speed) * 0.00004);
      scrapeGain.gain.setTargetAtTime(target, context.currentTime, 0.035);
    },
    clink(strength = 1) {
      if (!context || !enabled) return;
      const now = context.currentTime;
      [620, 870].forEach((frequency, index) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.value = frequency * (0.95 + Math.random() * 0.1);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(Math.min(0.08, 0.035 * strength), now + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38 + index * 0.12);
        oscillator.connect(gain).connect(context.destination);
        oscillator.start(now);
        oscillator.stop(now + 0.55);
      });
    },
    bell() {
      if (!context || !enabled) return;
      const now = context.currentTime;
      [523.25, 659.25, 783.99].forEach((frequency, index) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.035 / (index + 1), now + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.4 + index * 0.35);
        oscillator.connect(gain).connect(context.destination);
        oscillator.start(now);
        oscillator.stop(now + 3);
      });
    },
  };
}
