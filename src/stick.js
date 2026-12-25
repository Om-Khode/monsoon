// Steering by thumb. Takes how far the thumb is from where it landed, in CSS pixels.
import { clamp } from './world.js';

export const REACH = 64; // this far gives full speed
const REST = 9; // this near does nothing

// shape: width of the screen divided by its height.
export function stick(dx, dy, shape) {
  // A thumb pushing forward slips to the side a little, so the further it pushes, the more slip is forgiven.
  const slip = REST + Math.abs(dy) * 0.12;
  const side = clamp((Math.abs(dx) - slip) / (REACH - slip)) ** 1.5;
  const ahead = clamp((Math.abs(dy) - REST) / (REACH - REST - 7));
  // An upright phone sees a narrow slice of the valley, so the same turn looks much faster there.
  const most = clamp(0.66 + shape * 0.16, 0.74, 0.95);
  // Slowing down in a hard turn keeps the circle as tight as it is with the keys.
  const thrust = ahead * (1 - 0.5 * side);
  return { turn: side && Math.sign(dx) * side * most, thrust: thrust && (dy < 0 ? thrust : -0.6 * thrust) };
}
