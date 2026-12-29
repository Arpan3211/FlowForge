import { AccountLink } from "@/features/account/account-link";
import { WorkflowList } from "@/features/workflow-list/workflow-list";

export default function Home() {
  return <WorkflowList account={<AccountLink />} />;
}
