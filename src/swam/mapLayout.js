const GAP = 58;
const EDGE = 34;
const MIN_HEIGHT = 170;

/**
 * Where everything on the map goes: you, then the sovagent you hired, then what it hired in a fan. `x` is a percentage of
 * the width and `y` is in pixels, so the map keeps its spacing on a phone.
 */
export function mapLayout(project) {
  const nodes = project.root.children;
  const span = Math.max(0, nodes.length - 1) * GAP;
  const height = Math.max(MIN_HEIGHT, span + 2 * EDGE);
  const middle = height / 2;
  return {
    you: { x: 10, y: middle },
    root: { x: nodes.length > 0 ? 36 : 62, y: middle },
    children: nodes.map((n, i) => ({ id: n.id, x: 62, y: middle - span / 2 + i * GAP })),
    height,
  };
}
