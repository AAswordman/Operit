import scoreUrl from './score.mp3';
import { el, svgRoot, svgEl } from '../sketch/svg.ts';
import { button } from '../story/reading.ts';
import type { Flow, FrameInfo } from '../story/flow.ts';
import type { World } from '../world/world.ts';
import { pad2 } from '../data/format.ts';
import { cameraAt, timeAt, duration, interlude, type screenplay } from './score.ts';
import { titles } from './titles.ts';
import { clamp } from '../world/path.ts';

const paths = {
  play: 'M7 4L20 12L7 20Z',
  pause: 'M7 5H9V19H7ZM15 5H17V19H15Z',
  sound: 'M3 9H7L12 5V19L7 15H3Z M16 8Q20 12 16 16M19 5Q26 12 19 19',
  silent: 'M3 9H7L12 5V19L7 15H3Z M16 9L22 15M22 9L16 15',
  exit: 'M5 5L19 19M19 5L5 19',
};
function icon(name: keyof typeof paths) {
  const glyph = svgRoot(24, 24, 'player-icon');
  glyph.append(
    svgEl('path', {
      d: paths[name],
      fill: name === 'play' || name === 'pause' ? 'currentColor' : 'none',
      stroke: 'currentColor',
      'stroke-width': 1.65,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }),
  );
  return glyph;
}
function stamp(second: number) {
  return pad2(Math.floor(second / 60)) + ':' + pad2(Math.floor(second) % 60);
}

async function loadSound(context: AudioContext) {
  const response = await fetch(scoreUrl);
  if (!response.ok) throw new Error('配乐读取失败 ' + response.status);
  return context.decodeAudioData(await response.arrayBuffer());
}

export function projection(
  stage: HTMLElement,
  container: HTMLElement,
  world: World,
  flow: Flow,
  story: ReturnType<typeof screenplay>,
) {
  const layer = el('canvas', 'film-ink');
  layer.setAttribute('aria-hidden', 'true');
  const paint = titles(layer, story);
  const play = button('', () => void begin(), 'play-film');
  play.append(icon('play'), el('span', '', ['播放年度短片']), el('small', '', [stamp(duration)]));
  const entry = el('div', 'film-entry', [play, el('span', '', ['或向上滑动，自由探索'])]);
  const error = el('output', 'film-error');
  const toggle = button('', () => switchPlay(), 'transport');
  const gain = button('', () => mute(), 'transport');
  const close = button('', () => leave(), 'transport');
  close.setAttribute('aria-label', '退出短片');
  close.append(icon('exit'));
  const label = el('span', 'film-time');
  const cursor = el('input', 'film-seek');
  cursor.type = 'range';
  cursor.min = '0';
  cursor.max = String(duration);
  cursor.step = '.1';
  cursor.setAttribute('aria-label', '影片进度');
  const labelText = el('span', 'spoken');
  labelText.setAttribute('aria-live', 'polite');
  const controls = el('div', 'film-controls', [toggle, label, cursor, gain, close, labelText]);
  controls.dataset.control = '';
  controls.hidden = layer.hidden = true;
  stage.append(layer, controls);
  container.append(entry, error);
  let clock: AudioContext | null = null,
    bus: GainNode | null = null,
    music: AudioBuffer | null = null,
    source: AudioBufferSourceNode | null = null;
  let start = 0,
    at = 0,
    active = false,
    muted = false,
    loading = false,
    hidden = false,
    resumeDrag = false,
    id = 0,
    last = 0;
  function sample() {
    return source && clock ? clamp(clock.currentTime - start, 0, duration) : at;
  }
  function labels() {
    toggle.replaceChildren(icon(source ? 'pause' : 'play'));
    toggle.setAttribute('aria-label', source ? '暂停短片' : '继续播放');
    gain.replaceChildren(icon(muted ? 'silent' : 'sound'));
    gain.setAttribute('aria-label', muted ? '打开声音' : '静音');
  }
  function mute() {
    muted = !muted;
    if (bus && clock) bus.gain.setTargetAtTime(muted ? 0 : 1, clock.currentTime, 0.016);
    labels();
  }
  function render() {
    if (!active) return;
    const second = sample();
    const width = stage.clientWidth,
      height = stage.clientHeight;
    const dt = clamp(second - last, 0, 0.08);
    last = second;
    world.render(cameraAt(second), second, dt, 0, 0, false);
    paint(second, width, height, true, Math.min(2, devicePixelRatio));
    cursor.value = String(second);
    cursor.style.setProperty('--played', (100 * second) / duration + '%');
    label.textContent = stamp(second);
    const words = story.captions.find(([a, b]) => a <= second && second < b);
    const text = words ? words[2] : '';
    if (labelText.textContent !== text) labelText.textContent = text;
  }
  function animate() {
    id = 0;
    if (!active || !source) return;
    render();
    if (sample() >= duration) {
      leave();
      return;
    }
    id = requestAnimationFrame(animate);
  }
  function pause() {
    at = sample();
    if (source) {
      source.onended = null;
      source.stop();
      source.disconnect();
      source = null;
    }
    cancelAnimationFrame(id);
    id = 0;
    labels();
  }
  function reveal() {
    hidden = false;
    controls.classList.remove('quiet');
  }
  function leave() {
    pause();
    active = false;
    resumeDrag = false;
    controls.hidden = true;
    if (clock) void clock.suspend().catch(problem);
    stage.classList.remove('screening');
    layer.hidden = true;
    flow.endFilm(cameraAt(at));
    at = 0;
  }
  function startAudio() {
    if (!active || !clock || !bus || !music || document.hidden) return;
    if (at >= duration) at = 0;
    const track = clock.createBufferSource();
    track.buffer = music;
    track.connect(bus);
    source = track;
    track.onended = () => {
      if (source === track) {
        pause();
        at = duration;
        leave();
      }
    };
    start = clock.currentTime - at;
    track.start(0, at);
    labels();
    animate();
  }
  function problem(reason: unknown) {
    console.error('[annual-report] 影片加载失败', reason);
    if (active) leave();
    error.textContent = '短片未能播放，请检查本地影音资源。';
  }
  function switchPlay() {
    if (source) pause();
    else if (clock)
      void clock
        .resume()
        .then(() => {
          if (!source) startAudio();
        })
        .catch(problem);
  }
  async function begin() {
    if (loading || active) return;
    loading = true;
    play.disabled = true;
    error.textContent = '';
    const title = play.querySelector('span');
    if (title) title.textContent = '准备放映中';
    try {
      if (!clock) {
        clock = new AudioContext();
        bus = clock.createGain();
        bus.connect(clock.destination);
      }
      await clock.resume();
      if (!music) music = await loadSound(clock);
      await world.ready;
      if (document.hidden || entry.hidden || document.querySelector('dialog[open]')) return;
      flow.beginFilm();
      stage.classList.remove('in-letter');
      stage.classList.add('screening');
      entry.hidden = true;
      active = true;
      layer.hidden = controls.hidden = false;
      reveal();
      at = last = 0;
      startAudio();
      toggle.focus({ preventScroll: true });
    } catch (reason) {
      problem(reason);
    } finally {
      loading = false;
      play.disabled = false;
      if (title) title.textContent = '播放年度短片';
    }
  }
  cursor.addEventListener('pointerdown', (event) => {
    resumeDrag = source !== null;
    cursor.setPointerCapture(event.pointerId);
    pause();
  });
  cursor.addEventListener('input', () => {
    const resume = source !== null;
    if (resume) pause();
    at = cursor.valueAsNumber;
    render();
    if (resume) startAudio();
  });
  const finish = () => {
    if (resumeDrag && !source) startAudio();
    resumeDrag = false;
  };
  cursor.addEventListener('pointerup', finish);
  cursor.addEventListener('pointercancel', finish);
  cursor.addEventListener('lostpointercapture', finish);
  layer.addEventListener('click', () => {
    if (!active) return;
    hidden = !hidden;
    controls.classList.toggle('quiet', hidden);
  });
  controls.addEventListener('focusin', reveal);
  window.addEventListener('keydown', (event) => {
    if (!active) return;
    if (event.key === 'Escape') leave();
    else if (event.key === ' ' && event.target === document.body) {
      event.preventDefault();
      switchPlay();
    }
  });
  const onHide = () => {
    if (active) {
      resumeDrag = false;
      pause();
      reveal();
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) onHide();
  });
  window.addEventListener('pagehide', (e) => {
    onHide();
    if (clock && !e.persisted) void clock.close();
  });
  const resize = new ResizeObserver(() => {
    if (active && !source) render();
  });
  resize.observe(stage);
  return (frame: FrameInfo) => {
    if (active) return;
    const second = timeAt(frame.position);
    const show = interlude(second) >= 0;
    stage.classList.toggle('in-letter', show);
    layer.hidden = !show;
    entry.hidden = frame.position > 0.16;
    error.hidden = entry.hidden;
    if (show) paint(second, frame.width, frame.height, false, Math.min(2, devicePixelRatio));
  };
}
