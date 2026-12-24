import { RobolutionPlayground } from '@/components/gateway/RobolutionPlayground';

export const dynamic = 'force-dynamic';

export default async function PlaygroundPage({
  searchParams,
}: {
  searchParams: Promise<{ taskId?: string }>;
}) {
  const params = await searchParams;
  return <RobolutionPlayground initialTaskId={params.taskId ?? ''} />;
}
