import { mountDialogs, renderDialogs, resetDialogs } from './dialogs';
import { mountPage, renderPage, resetPage } from './mobile';
import type { GameState } from './types';

/** One illustrated page across desktop, tablet, and phone. */
export function mount(app: HTMLElement): void {
  app.replaceChildren();
  mountPage(app);
  mountDialogs(app);
}

export function invalidate(): void {
  resetPage();
  resetDialogs();
}

export function render(state: GameState): void {
  renderPage(state);
  renderDialogs(state);
}
