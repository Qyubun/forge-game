export function createWorkshopScene(ctx) {
  return {
    view: 'workshop',
    enter() { ctx.hud.panel(ctx.hud.h('h2', {}, '工房')); },
    exit() {}, update() {},
  };
}
