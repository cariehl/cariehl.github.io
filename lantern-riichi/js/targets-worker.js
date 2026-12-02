// Runs findTargets (targets.js) off the main thread, so a hand 3 tiles from ready doesn't
// freeze the table while the focus layouts wait for it.
import { findTargets } from './targets.js';

self.onmessage = (e) => {
  const { key, job } = e.data;
  self.postMessage({ key, res: findTargets(job) });
};
