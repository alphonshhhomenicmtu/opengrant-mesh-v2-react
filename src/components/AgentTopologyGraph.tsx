import { Cpu, GlobeLock, Scale, ShieldCheck } from 'lucide-react';
import { type ComponentType, useState } from 'react';
import type { AgentNodeId, ExecutionTraceStep, NetworkGraphArtifact } from '../types/mesh';

interface AgentTopologyGraphProps {
  network: NetworkGraphArtifact;
  activeAgent: AgentNodeId | null;
  activeEdge: [AgentNodeId, AgentNodeId] | null;
  completedAgents: Set<AgentNodeId>;
  blockedAgent: AgentNodeId | null;
  steps: ExecutionTraceStep[];
}

interface NodeCoords {
  x: number;
  y: number;
}

const NODE_POSITIONS: Record<AgentNodeId, NodeCoords> = {
  front_man: { x: 130, y: 120 },
  eligibility_auditor: { x: 400, y: 52 },
  rubric_strategist: { x: 400, y: 188 },
  peer_federation_broker: { x: 650, y: 120 },
};

const NODE_ICONS: Record<AgentNodeId, ComponentType<{ className?: string }>> = {
  front_man: Cpu,
  eligibility_auditor: ShieldCheck,
  rubric_strategist: Scale,
  peer_federation_broker: GlobeLock,
};

export function AgentTopologyGraph({
  network,
  activeAgent,
  activeEdge,
  completedAgents,
  blockedAgent,
  steps,
}: AgentTopologyGraphProps) {
  const [selectedNodeId, setSelectedNodeId] = useState<AgentNodeId>('front_man');

  const selectedNode =
    network.nodes.find((n) => n.id === selectedNodeId) ?? network.nodes[0];

  const latestStepForSelected = [...steps]
    .reverse()
    .find((s) => s.agent === selectedNode.id);

  return (
    <section
      aria-label="Multi-agent topology graph"
      className="rounded-xl border border-[#1F2A44] bg-[#131A2E] overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-[#1F2A44]">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-100">
            Agent Network Topology
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Declarative OAW Profile 0.3 graph · Click any agent node to inspect its local tools and consent policy
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-400 font-mono">
          <span>Nodes: {network.nodes.length}</span>
          <span aria-hidden="true">·</span>
          <span>Edges: {network.edges.length}</span>
          <span aria-hidden="true">·</span>
          <span>Policy: Fail-Closed</span>
        </div>
      </div>

      {/* Interactive SVG Topology Canvas */}
      <div className="px-4 py-4 bg-[#0D1326] overflow-x-auto">
        <div className="min-w-[680px]">
          <svg
            viewBox="0 0 780 242"
            className="w-full h-auto block"
            role="img"
            aria-label="Four-agent topology connecting front_man, eligibility_auditor, rubric_strategist, and peer_federation_broker"
          >
            <defs>
              <marker
                id="arrow-idle"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#334155" />
              </marker>
              <marker
                id="arrow-active"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#818CF8" />
              </marker>
              <marker
                id="arrow-gate"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#F59E0B" />
              </marker>
            </defs>

            {/* Subtle structural grid lines */}
            <g stroke="#18223B" strokeWidth="1">
              <line x1="0" y1="60" x2="780" y2="60" />
              <line x1="0" y1="120" x2="780" y2="120" />
              <line x1="0" y1="180" x2="780" y2="180" />
            </g>

            {/* Declarative Edges */}
            {network.edges.map((edge) => {
              const p1 = NODE_POSITIONS[edge.from];
              const p2 = NODE_POSITIONS[edge.to];
              const isEdgeActive =
                activeEdge !== null &&
                activeEdge[0] === edge.from &&
                activeEdge[1] === edge.to;

              const isConsentEdge = Boolean(edge.policy_gate);

              // Curved control point for clean separation (especially front_man -> peer_federation_broker)
              const dx = p2.x - p1.x;
              const dy = p2.y - p1.y;
              const mx = (p1.x + p2.x) / 2;
              const my =
                edge.from === 'front_man' && edge.to === 'peer_federation_broker'
                  ? 120
                  : (p1.y + p2.y) / 2 - (dx === 0 ? 0 : dy > 0 ? 12 : -12);

              // Shorten endpoints so arrows terminate cleanly near node boxes
              const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
              const startOffset = 88;
              const endOffset = 94;
              const sx = p1.x + Math.cos(angle) * startOffset;
              const sy = p1.y + Math.sin(angle) * 22;
              const ex = p2.x - Math.cos(angle) * endOffset;
              const ey = p2.y - Math.sin(angle) * 22;

              const pathD =
                edge.from === 'eligibility_auditor' && edge.to === 'rubric_strategist'
                  ? `M ${p1.x} ${p1.y + 34} L ${p2.x} ${p2.y - 34}`
                  : `M ${sx} ${sy} Q ${mx} ${my} ${ex} ${ey}`;

              const strokeColor = isEdgeActive
                ? isConsentEdge
                  ? '#F59E0B'
                  : '#818CF8'
                : isConsentEdge
                  ? '#92400E'
                  : '#2A3759';

              return (
                <g key={edge.id}>
                  <path
                    d={pathD}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={isEdgeActive ? 2.25 : 1.4}
                    strokeDasharray={isEdgeActive ? '6 6' : isConsentEdge ? '4 4' : undefined}
                    className={isEdgeActive ? 'animate-edge-flow' : undefined}
                    markerEnd={
                      isEdgeActive
                        ? isConsentEdge
                          ? 'url(#arrow-gate)'
                          : 'url(#arrow-active)'
                        : 'url(#arrow-idle)'
                    }
                  />
                  {isConsentEdge && (
                    <g transform={`translate(${mx}, ${my - 11})`}>
                      <rect
                        x="-42"
                        y="-10"
                        width="84"
                        height="18"
                        rx="4"
                        fill="#1C1917"
                        stroke="#B45309"
                        strokeWidth="1"
                      />
                      <text
                        x="0"
                        y="2"
                        textAnchor="middle"
                        fill="#FBBF24"
                        fontSize="9.5"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        Consent Gate
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            {/* Agent Nodes */}
            {network.nodes.map((node) => {
              const pos = NODE_POSITIONS[node.id];
              const isActive = activeAgent === node.id;
              const isBlocked = blockedAgent === node.id;
              const isCompleted = completedAgents.has(node.id);
              const isSelected = selectedNodeId === node.id;
              const Icon = NODE_ICONS[node.id];

              const borderStroke = isBlocked
                ? '#F43F5E'
                : isActive
                  ? '#818CF8'
                  : isCompleted
                    ? '#10B981'
                    : isSelected
                      ? '#6366F1'
                      : '#263354';

              const bgFill = isActive
                ? '#1A2444'
                : isBlocked
                  ? '#261425'
                  : '#131A2E';

              const statusText = isBlocked
                ? 'Blocked'
                : isActive
                  ? 'Executing'
                  : isCompleted
                    ? 'Verified'
                    : node.consent_required
                      ? 'Fail-Closed'
                      : 'Ready';

              const statusFill = isBlocked
                ? '#FDA4AF'
                : isActive
                  ? '#A5B4FC'
                  : isCompleted
                    ? '#6EE7B7'
                    : node.consent_required
                      ? '#FCD34D'
                      : '#94A3B8';

              return (
                <g
                  key={node.id}
                  transform={`translate(${pos.x - 98}, ${pos.y - 34})`}
                  onClick={() => setSelectedNodeId(node.id)}
                  className="cursor-pointer"
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedNodeId(node.id);
                    }
                  }}
                  aria-label={`Inspect ${node.id} agent node`}
                >
                  <rect
                    width="196"
                    height="68"
                    rx="10"
                    fill={bgFill}
                    stroke={borderStroke}
                    strokeWidth={isActive || isSelected ? 1.8 : 1.1}
                  />

                  <foreignObject x="10" y="9" width="176" height="50">
                    <div className="flex flex-col justify-between h-full">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Icon className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
                          <span className="font-mono text-[11px] font-semibold text-slate-100 truncate">
                            {node.id}
                          </span>
                        </div>
                        <span
                          className="font-mono text-[10px] shrink-0"
                          style={{ color: statusFill }}
                        >
                          {statusText}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 truncate mt-1">
                        {node.role}
                      </div>
                    </div>
                  </foreignObject>
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Selected Node Inspector Strip */}
      <div className="px-5 py-3.5 border-t border-[#1F2A44] bg-[#131A2E] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-mono font-semibold text-indigo-300">{selectedNode.id}</span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="text-slate-200 font-medium">{selectedNode.role}</span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="text-slate-400">
              {selectedNode.consent_required
                ? 'Cross-origin network gated by user consent'
                : 'Local deterministic browser execution'}
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1 leading-relaxed">
            {selectedNode.description}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 shrink-0 font-mono text-xs text-slate-300">
          <span className="text-slate-500">Tools:</span>
          {selectedNode.tools.map((tool, i) => (
            <span key={tool}>
              {tool}
              {i < selectedNode.tools.length - 1 ? ',' : ''}
            </span>
          ))}
          {latestStepForSelected && (
            <>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="text-emerald-300 tabular-nums">
                Last run: {latestStepForSelected.latencyMs} ms
              </span>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
