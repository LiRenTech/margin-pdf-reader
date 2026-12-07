import { useState } from 'react';
import Icon from './Icon.jsx';

// React owns tab selection; panel contents may host PDF.js/controller DOM.
export default function Tabs({ id, label, tabs, children, className = '' }) {
  const [selected, setSelected] = useState(tabs[0].id);
  function onKeyDown(event) {
    const index = tabs.findIndex((tab) => tab.id === event.target.id);
    if (index === -1) return;
    const direction = getComputedStyle(event.currentTarget).direction === 'rtl' ? -1 : 1;
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? tabs.length - 1
          : event.key === 'ArrowRight'
            ? (index + direction + tabs.length) % tabs.length
            : event.key === 'ArrowLeft'
              ? (index - direction + tabs.length) % tabs.length
              : null;
    if (next === null) return;
    event.preventDefault();
    setSelected(tabs[next].id);
    document.getElementById(tabs[next].id).focus();
  }
  return (
    <div className={`tabs navigation-tabs ${className}`} id={id}>
      <nav role="tablist" aria-label={label} onKeyDown={onKeyDown}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            id={tab.id}
            role="tab"
            aria-controls={tab.panel}
            aria-selected={selected === tab.id}
            tabIndex={selected === tab.id ? 0 : -1}
            onClick={() => setSelected(tab.id)}
          >
            <Icon name={tab.icon} />
            {tab.label}
          </button>
        ))}
      </nav>
      {children}
      {tabs.map((tab) => (
        <div
          key={tab.id}
          id={tab.panel}
          className={tab.className}
          role="tabpanel"
          aria-labelledby={tab.id}
          tabIndex={-1}
          hidden={selected !== tab.id}
        >
          {tab.children}
        </div>
      ))}
    </div>
  );
}
