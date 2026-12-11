// The light wrap's reach: 8 px at 720p, scaled with the frame height.
export const wrapWidth = (height: number) => Math.round((8 * height) / 720);
// How much of the blurred picture spills onto the person's edge.
export const WRAP_STRENGTH = 0.25;
