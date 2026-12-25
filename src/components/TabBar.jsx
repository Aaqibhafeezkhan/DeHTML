import React from 'react';
import styles from './TabBar.module.css';

const TabBar = ({ tabs, active, onChange }) => {
  const handleKeyDown = (event, index) => {
    let next = index;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    else return;
    event.preventDefault();
    const buttons = event.currentTarget.parentElement.querySelectorAll('[role="tab"]');
    buttons[next]?.focus();
    onChange(tabs[next].id);
  };

  return (
    <div className={styles.tabBar} role="tablist" aria-label="HTML tools">
      {tabs.map((tab, index) => (
        <button
          key={tab.id}
          id={`tab-${tab.id}`}
          aria-controls={`panel-${tab.id}`}
          type="button"
          role="tab"
          aria-selected={active === tab.id}
          tabIndex={active === tab.id ? 0 : -1}
          onClick={() => onChange(tab.id)}
          onKeyDown={event => handleKeyDown(event, index)}
          className={`${styles.tabButton} ${active === tab.id ? styles.tabActive : ''}`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
};

export default TabBar;