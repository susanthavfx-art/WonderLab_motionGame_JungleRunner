// Optional, synthesized UI cues. No audio or microphone is started automatically.
export function createGameSound(button, renderIcon) {
  let context = null;
  let enabled = false;
  let previous = null;

  function cue(frequency, duration = 0.14) {
    if (!enabled || !context || context.state !== 'running') return;
    try {
      const now = context.currentTime;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(frequency, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.07, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(now);
      oscillator.stop(now + duration);
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    } catch (error) {
      console.warn('Sound cue unavailable:', error);
    }
  }
  function reflect() {
    button.setAttribute('aria-pressed', String(enabled));
    button.setAttribute('aria-label', enabled ? 'Turn sound off' : 'Turn sound on');
    button.title = enabled ? 'Sound on' : 'Sound off';
    renderIcon(enabled);
  }
  button.addEventListener('click', async () => {
    if (enabled) {
      enabled = false;
      reflect();
      return;
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) {
      button.title = 'Sound is not available in this browser';
      return;
    }
    try {
      context ||= new AudioContext();
      await context.resume();
      enabled = context.state === 'running';
      reflect();
      cue(660);
    } catch (error) {
      console.warn('Could not enable sound:', error);
      button.title = 'Sound could not be enabled';
    }
  });
  reflect();
  return {
    update(game) {
      if (previous && game.state === 'running') {
        if (game.coins > previous.coins) cue(880, 0.18);
        else if (game.lives < previous.lives) cue(180, 0.25);
      }
      previous = { coins: game.coins, lives: game.lives };
    },
    dispose() { context?.close().catch(() => {}); },
  };
}
