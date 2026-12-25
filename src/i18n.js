function detectLang() {
  try {
    const params = new URLSearchParams(window.location.search);
    const forced = (params.get('lang') || '').toLowerCase();
    if (forced.startsWith('en')) return 'en';
    if (forced.startsWith('zh')) return 'zh';
  } catch {
    // ignore
  }

  const langs = Array.isArray(navigator.languages) && navigator.languages.length > 0
    ? navigator.languages
    : [navigator.language || 'zh'];

  for (const raw of langs) {
    const code = String(raw || '').toLowerCase();
    if (code.startsWith('en')) return 'en';
    if (code.startsWith('zh')) return 'zh';
  }
  return 'en';
}

export const LANG = detectLang();
export const IS_EN = LANG === 'en';

const DICT = {
  zh: {
    pageTitle: '废品厂 · 重锤砸铁',
    badge: 'SCRAPYARD',
    loadingTitle: '废品厂 · 砸废铁',
    loadingAnvil: '正在布置废品厂与锻铁台…',
    loadingHammer: '正在搬运重锤…',
    loadingAll: (done, total) => `正在预加载全部废品缓存 (${done}/${total})…`,
    loadingCompile: '正在预热渲染缓存…',
    loadingReady: '全部缓存完成 · 随时开砸',
    loadingError: '加载失败，请刷新重试',
    startBtn: '拿起铁锤',
    hint: '轻点挥锤 · 长按蓄力重砸 · 拖动微调视角',
    btnNext: '换下一个废品',
    btnSound: '声音开关',
    doneStamps: ['已压扁', '砸扁了', '回收合格', '彻底压平'],
    deathTitle: '你被炸死了',
    deathSub: '未拆引信导弹被引爆 // 废品厂报废',
    restartBtn: '重新开始',
  },
  en: {
    pageTitle: 'Scrapyard Smash',
    badge: 'SCRAPYARD',
    loadingTitle: 'SCRAPYARD SMASH',
    loadingAnvil: 'Setting up the scrapyard anvil…',
    loadingHammer: 'Hauling sledgehammer…',
    loadingAll: (done, total) => `Preloading & caching all scrap (${done}/${total})…`,
    loadingCompile: 'Warming up GPU shaders…',
    loadingReady: 'All assets cached · Ready to smash',
    loadingError: 'Failed to load — please refresh',
    startBtn: 'GRAB HAMMER',
    hint: 'Tap to smash · Hold to charge slam · Drag to look',
    btnNext: 'Next scrap',
    btnSound: 'Toggle sound',
    doneStamps: ['FLATTENED', 'CRUSHED', 'SCRAPPED', 'SMASHED FLAT'],
    deathTitle: 'YOU BLEW UP',
    deathSub: 'LIVE MISSILE DETONATED // BAY LOST',
    restartBtn: 'START OVER',
  },
};

export const STRINGS = DICT[LANG];

export function getScrapName(spec) {
  if (IS_EN) return spec.nameEn || spec.name;
  return spec.name;
}

export function applyStaticI18n() {
  document.documentElement.lang = IS_EN ? 'en' : 'zh-CN';
  document.title = STRINGS.pageTitle;

  const setText = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };

  const titleEl = document.querySelector('.loading-title');
  if (titleEl) titleEl.textContent = STRINGS.loadingTitle;
  setText('loading-status', STRINGS.loadingHammer);
  setText('btn-start', STRINGS.startBtn);
  setText('hint-bar', STRINGS.hint);
  setText('death-title', STRINGS.deathTitle);
  setText('death-sub', STRINGS.deathSub);
  setText('btn-restart', STRINGS.restartBtn);

  const btnNext = document.getElementById('btn-next');
  if (btnNext) {
    btnNext.title = STRINGS.btnNext;
    btnNext.setAttribute('aria-label', STRINGS.btnNext);
  }
  const btnSound = document.getElementById('btn-sound');
  if (btnSound) {
    btnSound.title = STRINGS.btnSound;
    btnSound.setAttribute('aria-label', STRINGS.btnSound);
  }
}
