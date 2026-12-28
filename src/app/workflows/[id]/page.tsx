import { Editor } from "@/features/editor/editor";

export default async function WorkflowPage({ params }: PageProps<"/workflows/[id]">) {
  const { id } = await params;
  // Keyed so that moving between workflows never reuses editor state.
  return <Editor key={id} id={id} />;
}
