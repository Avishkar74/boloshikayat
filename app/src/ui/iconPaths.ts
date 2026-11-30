// About 16 stroke icons on a 24x24 grid (round caps and joins). Each icon is a list of path data strings.
export const ICON_PATHS = {
  mic: ["M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z", "M19 11a7 7 0 0 1-14 0", "M12 18v3"],
  send: ["M22 2 11 13", "M22 2l-7 20-4-9-9-4 20-7z"],
  check: ["M20 6 9 17l-5-5"],
  alert: ["M12 3 2 21h20L12 3z", "M12 10v4", "M12 17.5h.01"],
  clock: ["M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0", "M12 7v5l3 2"],
  info: ["M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0", "M12 11v5", "M12 7.5h.01"],
  close: ["M6 6l12 12", "M18 6 6 18"],
  chevron: ["M9 6l6 6-6 6"],
  "map-pin": ["M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z", "M15 10a3 3 0 1 0-6 0 3 3 0 0 0 6 0"],
  camera: ["M3 8a2 2 0 0 1 2-2h2l2-2h6l2 2h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8z", "M16 13a4 4 0 1 0-8 0 4 4 0 0 0 8 0"],
  globe: ["M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0", "M3 12h18", "M12 3a14 14 0 0 1 0 18", "M12 3a14 14 0 0 0 0 18"],
  lock: ["M5 11h14v10H5z", "M8 11V7a4 4 0 0 1 8 0v4"],
  user: ["M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2", "M16 7a4 4 0 1 0-8 0 4 4 0 0 0 8 0"],
  phone: ["M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"],
  file: ["M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z", "M14 2v6h6", "M8 13h8", "M8 17h8"],
  refresh: ["M23 4v6h-6", "M20.5 15a9 9 0 1 1-2.1-9.4L23 10"],
} as const;
export type IconName = keyof typeof ICON_PATHS;
/** Icons that point along the reading direction and must mirror in right-to-left languages. */
export const DIRECTIONAL_ICONS: readonly IconName[] = ["chevron", "send"];
