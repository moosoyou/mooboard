import { NotFoundBody } from "@/components/kbeauty/KBeautyNotFound";

// Unmatched addresses for the whole app. Next's own 404 everywhere except
// under /kbeauty, where the board's 404 says so and links back (NotFoundBody).
export default function NotFound() {
  return <NotFoundBody />;
}
