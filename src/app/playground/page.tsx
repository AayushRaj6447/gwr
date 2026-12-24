import {
  RobolutionPlayground,
  type PlaygroundPanelMode,
} from '@/components/gateway/RobolutionPlayground';

export const dynamic = 'force-dynamic';

function parsePanelMode(raw?: string): PlaygroundPanelMode {
  if (raw === 'arena' || raw === 'editor' || raw === 'telemetry') {
    return raw;
  }
  return 'all';
}

export default async function PlaygroundPage({
  searchParams,
}: {
  searchParams: Promise<{ taskId?: string; panel?: string }>;
}) {
  const params = await searchParams;
  return (
    <RobolutionPlayground
      initialTaskId={params.taskId ?? ''}
      initialPanel={parsePanelMode(params.panel)}
    />
  );
}
