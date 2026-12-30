/** Sets the saved light or dark mode before the page is drawn, so that it does not flash. Runs as a normal script in the head. */
try {
  const saved = localStorage.getItem('bios-guide:theme');
  if (saved === 'light' || saved === 'dark') document.documentElement.dataset.theme = saved;
} catch {
  // Storage is blocked: the page follows the system.
}
