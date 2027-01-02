import './styles/flight.css';
import './styles/reader.css';
import './styles/cinema.css';
import { bridge, installBridgeCallbacks } from './bridge.ts';
import { loadProject, loadStargazers, loadUser } from './data/load.ts';
import { el } from './sketch/svg.ts';
import { director } from './story/director.ts';
import { observations } from './story/numbers.ts';
import { createWorld } from './world/world.ts';

function readParams(): { theme: 'light' | 'dark'; year: number } {
  const params = new URLSearchParams(window.location.search);
  const theme = params.get('theme');
  if (theme !== 'light' && theme !== 'dark') throw new Error(`页面地址缺少有效的 theme 参数：${String(theme)}`);
  const yearText = params.get('year');
  if (yearText === null) throw new Error('页面地址缺少 year 参数');
  const year = Number.parseInt(yearText, 10);
  if (!Number.isInteger(year)) throw new Error(`year 参数无效：${yearText}`);
  return { theme, year };
}

/** 启动失败时直接把原因写在纸上，不显示任何替代内容。 */
function renderFatal(host: HTMLElement, error: unknown): void {
  console.error('[annual-report] 启动失败', error);
  const message = error instanceof Error ? error.message : String(error);
  const closeButton = el('button', 'close-error', ['关闭']);
  closeButton.type = 'button';
  closeButton.addEventListener('click', () => bridge.close());
  host.replaceChildren(
    el('div', 'fatal', [el('h1', 'fatal-title', ['报告没能打开']), el('p', 'fatal-message', [message]), closeButton]),
  );
}

async function boot(): Promise<void> {
  const host = document.getElementById('app');
  if (host === null) throw new Error('缺少 #app 容器');
  try {
    const { theme, year } = readParams();
    document.documentElement.dataset.theme = theme;
    installBridgeCallbacks();
    const project = await loadProject(year);
    const snapshot = await loadStargazers(project);
    const records = observations(project, snapshot);
    const stage = el('div', 'lens');
    const distance = el('div', 'distance');
    const scroll = el('main', 'scroll', [stage, distance]);
    scroll.setAttribute('aria-label', `Operit ${year} 年度总结报告`);
    host.replaceChildren(scroll);
    const world = createWorld(stage, project, records);
    world.ready.catch((error: unknown) => renderFatal(host, error));
    const movie = director(host, scroll, distance, stage, world, project, records);
    const preview = import.meta.env.DEV ? new URLSearchParams(location.search).get('scene') : null;
    const personalPreview = preview !== null && !movie.seek(preview);

    // 读取本机记录时，镜头可以先穿过项目篇。网络请求只属于用户主动展开的市场作品。
    const receive = async () => {
      movie.wait();
      const report = await loadUser(year);
      movie.add(report);
      if (preview !== null && personalPreview && !movie.seek(preview)) {
        renderFatal(host, new Error(`本次手记没有场景 ${preview}`));
      }
      if (import.meta.env.DEV) {
        const pose = new URLSearchParams(location.search).get('at');
        if (pose !== null && Number.isFinite(Number(pose))) movie.pose(Number(pose));
      }
    };
    const request = () => {
      receive().catch((error: unknown) => {
        console.error('[annual-report] 个人篇加载失败', error);
        movie.fail(error, request);
      });
    };
    request();
  } catch (error) {
    renderFatal(host, error);
  }
}

void boot();
