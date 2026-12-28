import { WorkflowPlaceholder } from "@/features/workflow-list/workflow-placeholder";

export default async function WorkflowPage({ params }: PageProps<"/workflows/[id]">) {
  const { id } = await params;
  return <WorkflowPlaceholder id={id} />;
}
