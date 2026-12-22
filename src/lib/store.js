import { DEFAULTS } from './logic.js';
const K = { cfg: 'jj.config', plays: 'jj.plays' };
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
export const loadConfig = () => ({ ...DEFAULTS, ...read(K.cfg, {}) });
export const saveConfig = (c) => localStorage.setItem(K.cfg, JSON.stringify(c));
export const plays = () => +read(K.plays, 0) || 0;
export const addPlay = () => localStorage.setItem(K.plays, String(plays() + 1));
export const wipePlays = () => localStorage.removeItem(K.plays);
