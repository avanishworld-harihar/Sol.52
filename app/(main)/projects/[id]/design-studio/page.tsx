import { DesignStudioMapWorkspace } from "@/components/site-layout/design-studio-map-workspace";

type Props = { params: Promise<{ id: string }> };

export default async function DesignStudioPage({ params }: Props) {
  const { id } = await params;
  return <DesignStudioMapWorkspace key={id} projectId={id} />;
}
