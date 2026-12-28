import { notFound } from "next/navigation";
import { VersionView } from "@/features/publishing/version-view";

export default async function VersionPage({
  params,
}: PageProps<"/workflows/[id]/versions/[version]">) {
  const { id, version } = await params;
  if (!/^[1-9]\d{0,8}$/.test(version)) notFound();
  return <VersionView key={`${id}/${version}`} workflowId={id} version={Number(version)} />;
}
