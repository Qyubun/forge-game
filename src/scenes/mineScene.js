export function createMineScene(ctx) {
  return {
    view: 'mine',
    enter() { ctx.hud.panel(ctx.hud.h('h2', {}, '鉱山')); },
    exit() {}, update() {},
  };
}
