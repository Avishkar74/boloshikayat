// Keyboard and screen-reader alternative to dragging the map pin: move it a few metres in one direction.
export type Direction = "north" | "south" | "east" | "west";
export const NUDGE_METRES = 10;
const METRES_PER_DEGREE = 111_320;

export function nudge(lat: number, lng: number, dir: Direction, metres = NUDGE_METRES): { lat: number; lng: number } {
  const dLat = metres / METRES_PER_DEGREE;
  const dLng = metres / (METRES_PER_DEGREE * Math.max(0.01, Math.cos((lat * Math.PI) / 180)));
  if (dir === "north") return { lat: lat + dLat, lng };
  if (dir === "south") return { lat: lat - dLat, lng };
  return { lat, lng: dir === "east" ? lng + dLng : lng - dLng };
}
