import type { MouseEvent } from "react";

/**
 * A board address as link props: its href, so Cmd/Ctrl-click and "open in
 * new tab" work, and an onClick that moves in place through the board's
 * router.push on a plain click (KBeautyBoard `linkTo`).
 */
export interface LinkProps {
  href: string;
  onClick: (e: MouseEvent<HTMLAnchorElement>) => void;
}
