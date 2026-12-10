export function createShopScene(ctx) {
  return {
    view: 'shop',
    enter() { ctx.hud.panel(ctx.hud.h('h2', {}, '店')); },
    exit() {}, update() {},
  };
}
