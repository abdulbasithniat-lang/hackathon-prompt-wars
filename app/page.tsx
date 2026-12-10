import { LostLinkApp } from "@/components/LostLinkApp";
import { dispatchAction } from "@/lib/agents/supervisor";
import type { AdminSnapshot } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Server Component entry: bootstraps initial demo state in <1ms with zero client waterfall. */
export default async function HomePage() {
  const initialAdmin = (await dispatchAction({
    action: "bootstrap",
  })) as AdminSnapshot;

  return <LostLinkApp initialAdmin={initialAdmin} />;
}
