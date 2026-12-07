import { useEffect, useRef, useSyncExternalStore } from 'react';
import Icon from '../../components/Icon.jsx';
import { clamp } from '../../reader/core.mjs';

const labels = { light: '浅色', dark: '深色', system: '跟随系统' };
function subscribe(listener) {
  document.addEventListener('reader:themechange', listener);
  document.addEventListener('reader:readingchange', listener);
  return () => {
    document.removeEventListener('reader:themechange', listener);
    document.removeEventListener('reader:readingchange', listener);
  };
}
function snapshot() {
  const { theme, themePreference, pdfBackground, pdfText } = document.documentElement.dataset;
  return `${theme}|${themePreference}|${pdfBackground}|${pdfText}`;
}
function useAppearance() {
  const [theme, preference, background, text] = useSyncExternalStore(subscribe, snapshot).split(
    '|',
  );
  return {
    theme,
    preference,
    background: Number(background),
    text: Number(text),
  };
}

export function usePopoverPosition(ref, triggerId) {
  useEffect(() => {
    const popover = ref.current;
    const trigger = document.getElementById(triggerId);
    function position() {
      const open = popover.matches(':popover-open');
      trigger.setAttribute('aria-expanded', String(open));
      if (!open) return;
      const bounds = trigger.getBoundingClientRect();
      popover.style.left = `${clamp(bounds.right - popover.offsetWidth, 8, innerWidth - popover.offsetWidth - 8)}px`;
      popover.style.top = `${clamp(bounds.bottom + 10, 8, innerHeight - popover.offsetHeight - 8)}px`;
    }
    popover.addEventListener('toggle', position);
    window.addEventListener('resize', position);
    position();
    return () => {
      popover.removeEventListener('toggle', position);
      window.removeEventListener('resize', position);
    };
  }, [ref, triggerId]);
}

export function AppearanceButtons() {
  const { theme, preference } = useAppearance();
  return (
    <>
      <button
        className="btn"
        data-variant="ghost"
        data-size="icon"
        id="themeButton"
        popoverTarget="themePopover"
        data-tooltip={`外观设置 · ${labels[preference]}`}
        data-side="bottom"
        aria-label="外观设置"
        aria-controls="themePopover"
      >
        <Icon name={theme === 'dark' ? 'moon' : 'sun'} />
      </button>
      <button
        className="btn"
        data-variant="ghost"
        data-size="icon"
        id="readingSettingsButton"
        popoverTarget="readingSettings"
        data-tooltip="阅读设置"
        data-side="bottom"
        aria-label="阅读设置"
        aria-controls="readingSettings"
      >
        <Icon name="settings" />
      </button>
    </>
  );
}

export default function AppearanceControls() {
  const appearance = useAppearance();
  const themeRef = useRef(null),
    readingRef = useRef(null);
  usePopoverPosition(themeRef, 'themeButton');
  usePopoverPosition(readingRef, 'readingSettingsButton');
  function selectTheme(preference) {
    document.dispatchEvent(new CustomEvent('reader:theme-select', { detail: preference }));
    themeRef.current.hidePopover();
    document.getElementById('themeButton').focus();
  }
  function updateReading(patch) {
    document.dispatchEvent(
      new CustomEvent('reader:reading-select', {
        detail: {
          background: appearance.background,
          text: appearance.text,
          ...patch,
        },
      }),
    );
  }
  return (
    <>
      <div
        ref={themeRef}
        className="card theme-popover"
        id="themePopover"
        popover="auto"
        aria-labelledby="themeHeading"
      >
        <p id="themeHeading" className="theme-heading">
          外观
        </p>
        <div className="theme-options" role="group" aria-label="界面主题">
          {Object.entries(labels).map(([value, label]) => (
            <button
              key={value}
              className="btn"
              data-variant="ghost"
              data-theme-value={value}
              aria-pressed={appearance.preference === value}
              onClick={() => selectTheme(value)}
            >
              <Icon name={{ light: 'sun', dark: 'moon', system: 'monitor' }[value]} />
              <span>{label}</span>
              <Icon name="check" className="theme-check" />
            </button>
          ))}
        </div>
        <p className="theme-caption">深色模式下，PDF 页面使用深灰底色与柔和浅色文字</p>
      </div>
      <div
        ref={readingRef}
        className="card theme-popover reading-settings"
        id="readingSettings"
        popover="auto"
        aria-labelledby="readingSettingsHeading"
      >
        <p id="readingSettingsHeading" className="theme-heading">
          深色阅读设置
        </p>
        {[
          ['background', 'darkBackground', '背景亮度', 0, 80, '更黑', '更灰'],
          ['text', 'darkText', '文字亮度', 160, 255, '柔和', '明亮'],
        ].map(([key, id, label, min, max, start, end]) => (
          <div key={key} className="reading-slider">
            <label htmlFor={id}>
              {label}{' '}
              <output id={`${id}Value`} htmlFor={id}>
                {Math.round((appearance[key] / 255) * 100)}%
              </output>
            </label>
            <input
              id={id}
              type="range"
              min={min}
              max={max}
              value={appearance[key]}
              aria-describedby="readingSettingsHint"
              aria-valuetext={`${Math.round((appearance[key] / 255) * 100)}%`}
              onChange={(event) => updateReading({ [key]: Number(event.target.value) })}
            />
            <div className="slider-ends">
              <span>{start}</span>
              <span>{end}</span>
            </div>
          </div>
        ))}
        <p id="readingSettingsHint" className="theme-caption">
          {appearance.theme === 'dark'
            ? '实时调整 PDF 页面与缩略图，设置自动保存'
            : '设置自动保存，切换到深色模式后生效'}
        </p>
        <button
          id="resetReadingSettings"
          className="btn"
          data-variant="ghost"
          onClick={() => updateReading({ background: 32, text: 255 })}
        >
          恢复默认
        </button>
      </div>
    </>
  );
}
