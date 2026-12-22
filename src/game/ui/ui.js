// Placeholder UI: answers everything at once.
export function createUI() {
  const now = async (v) => v;
  return {
    loading() {}, hideLoading() {}, fatal(e) { console.error(e); }, title: () => now({ hero: 'mang', fresh: true }), update() {}, fade: () => now(), toast() {}, banner() {}, hud() {},
    say: () => now(), choose: () => now(0), phone: () => now(), anchor() {}, unanchor() {}, pick: ({ count }) => now(Array.from({ length: count }, (_, i) => i)), menu: { open: () => now(), close() {} },
    battle: { open() {}, close() {}, choose: (state, legal) => now({ action: { type: 'move', id: legal.moves[0].id } }), show: () => now(), trace: () => now({ grade: 'ok' }), result: () => now() },
  };
}
