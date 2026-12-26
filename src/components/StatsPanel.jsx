import React from 'react';
import { useToast } from '../context/ToastContext';
import { formatStatsSummary, getTextStatistics } from '../utils/textTools';
import styles from './StatsPanel.module.css';

const StatsPanel = ({ text }) => {
  const { addToast } = useToast();
  if (!text) return null;
  const { characters, words, lines, bytes } = getTextStatistics(text);
  const count = (value, label) => `${value} ${label}${value === 1 ? '' : 's'}`;
  const announcement = `Statistics updated: ${count(characters, 'character')}, ${count(words, 'word')}, ${count(lines, 'line')}, ${count(bytes, 'UTF-8 byte')}.`;

  const copySummary = async () => {
    try {
      await navigator.clipboard.writeText(formatStatsSummary(text));
      addToast('HTML statistics copied.', 'success');
    } catch {
      addToast('Unable to copy statistics. Check clipboard access.', 'error');
    }
  };

  return (
    <section className={styles.statsPanel} aria-label="HTML statistics">
      <div className={styles.statItem}><div className={styles.statValue}>{characters}</div><div className={styles.statLabel}>Characters</div></div>
      <div className={styles.divider}></div>
      <div className={styles.statItem}><div className={styles.statValue}>{words}</div><div className={styles.statLabel}>Words</div></div>
      <div className={styles.divider}></div>
      <div className={styles.statItem}><div className={styles.statValue}>{lines}</div><div className={styles.statLabel}>Lines</div></div>
      <div className={styles.divider}></div>
      <div className={styles.statItem}><div className={styles.statValue}>{bytes}</div><div className={styles.statLabel}>UTF-8 bytes</div></div>
      <button type="button" className={styles.copyButton} onClick={copySummary}>Copy statistics</button>
      <p className={styles.srOnly} role="status" aria-live="polite">{announcement}</p>
    </section>
  );
};

export default StatsPanel;
