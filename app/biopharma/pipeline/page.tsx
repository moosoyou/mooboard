import { Dashboard } from "@/components/Dashboard";

export default function BiopharmaPipelinePage() {
  return <Dashboard initial={{ view: "biopharma", biopharmaTab: "pipeline" }} />;
}
