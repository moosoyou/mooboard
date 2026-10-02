// The Overview's address. The board itself is rendered by app/kbeauty/layout.tsx
// so it stays mounted across tab moves; this page only makes /kbeauty a real
// route (Back and Forward restore it by its own router-tree entry). Tabs and
// Shelf views live under it ([...slug]). Metadata (noindex) is on the layout.
export default function KBeautyPage() {
  return null;
}
