import { useEffect, useRef } from 'react';
import { useReader, useReaderCommand } from '../../ReaderContext.jsx';
import { INK_PALETTE, PALETTE, isInk } from '../../reader/core.mjs';
import Icon from '../../components/Icon.jsx';
import { usePopoverPosition } from '../appearance/AppearanceControls.jsx';

export default function ColorPalette() {
  const reader = useReader();
  const command = useReaderCommand();
  const ref = useRef(null);
  const ink = isInk(reader.tool);
  const palette = ink ? INK_PALETTE : PALETTE;
  const selected = ink ? reader.inkColor : reader.color;
  usePopoverPosition(ref, 'colorControl');
  useEffect(() => {
    if (!ink && reader.tool !== 'note' && ref.current.matches(':popover-open'))
      ref.current.hidePopover();
  }, [ink, reader.tool]);
  return (
    <div
      ref={ref}
      className="card palette-popover"
      id="colorPopover"
      popover="auto"
      aria-label="颜色与笔触"
    >
      <div className="palette-heading">
        <span>标注颜色</span>
        <span id="colorName">{palette.find((color) => color.id === selected)?.label}</span>
      </div>
      <div className="colors" id="colors" role="group" aria-label="标注颜色">
        {palette.map((color) => (
          <button
            key={color.id}
            className={`color-button${selected === color.id ? ' active' : ''}`}
            data-color={color.id}
            style={{ background: color.fill }}
            data-tooltip={color.label}
            aria-label={color.label}
            aria-pressed={selected === color.id}
            onClick={() => command('setColor', color.id)}
          >
            <Icon name="check" />
          </button>
        ))}
      </div>
      <div className="pen-width" id="penWidthWrap" hidden={!ink}>
        <label htmlFor="penWidth">
          画笔粗细{' '}
          <span>
            <span id="penWidthLabel">{reader.width}</span> pt
          </span>
        </label>
        <input
          type="range"
          id="penWidth"
          min="1"
          max="8"
          value={reader.width}
          aria-label="画笔粗细"
          onChange={(event) => command('setWidth', Number(event.target.value))}
        />
      </div>
    </div>
  );
}
