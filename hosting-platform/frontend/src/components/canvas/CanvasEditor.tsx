import {
  useCallback,
  useRef,
  useState,
  useMemo,
  forwardRef,
  useImperativeHandle,
} from 'react';

import ReactFlow, {
  Background,
  Controls,
  MiniMap,
  addEdge,
  useNodesState,
  useEdgesState,
  Connection,
  Edge,
  Node,
  ReactFlowProvider,
  ReactFlowInstance,
} from 'reactflow';

import 'reactflow/dist/style.css';
import StackNode from './nodes/StackNode';
import { CatalogItem } from '../../api/client';

export interface CanvasEditorHandle {
  getGraph: () => { nodes: any[]; edges: any[] };
  removeNode: (nodeId: string) => void;
}

interface Props {
  catalog: CatalogItem[];
  initialNodes: any[];
  initialEdges: any[];
  onGraphChange: (nodes: any[], edges: any[]) => void;
}

const nodeTypes = { stack: StackNode };

let idCounter = 100;


function nextId() {
  return "n" + idCounter++;
}
// Convert saved nodes into React Flow nodes.
function toRFNode(n: any): Node {
  return {
    id: n.id,
    type: 'stack',
    position: n.position || { x: 100, y: 100 },
    data: {
      label: n.label || n.config?.image,
      type: n.type,
      image: n.config?.image,
    },
  };
}

// Convert saved connections into React Flow edges.
function toRFEdge(e: any): Edge {
  return {
    id: String(e.source) + "-" + String(e.target),
    source: e.source,
    target: e.target,
    animated: e.relation === 'depends_on',
    label: e.relation,
  };
}

// Select safe default host ports for newly added resources.
function getDefaultPorts(image: string, ports: string[]): string[] {
  const normalizedImage = image.toLowerCase();

  if (normalizedImage.startsWith('postgres')) {
    return ['5433:5432'];
  }

  if (normalizedImage.startsWith('redis')) {
    return ['6380:6379'];
  }

  return [...(ports || [])];
}

// Default environment variables for supported databases.
function defaultEnv(image: string): Record<string, string> {
  const normalizedImage = image.toLowerCase();

  if (normalizedImage.startsWith('postgres')) {
    return {
      POSTGRES_PASSWORD: 'changeme',
      POSTGRES_DB: 'appdb',
    };
  }

  if (normalizedImage.startsWith('mysql')) {
    return {
      MYSQL_ROOT_PASSWORD: 'changeme',
      MYSQL_DATABASE: 'appdb',
    };
  }

  return {};
}

const CanvasEditor = forwardRef<CanvasEditorHandle, Props>(
  function CanvasEditor(
    { catalog, initialNodes, initialEdges, onGraphChange },
    ref
  ) {
    const [nodes, setNodes, onNodesChange] = useNodesState(
      initialNodes.map(toRFNode)
    );

    const [edges, setEdges, onEdgesChange] = useEdgesState(
      initialEdges.map(toRFEdge)
    );

    const [rfInstance, setRfInstance] =
      useState<ReactFlowInstance | null>(null);

    const wrapperRef = useRef<HTMLDivElement>(null);

    // Keep resource configuration separately from React Flow's display data.
    const nodeConfigs = useRef<
      Record<
        string,
        {
          image: string;
          ports: string[];
          type: string;
          env: Record<string, string>;
        }
      >
    >(
      Object.fromEntries(
        initialNodes.map((n: any) => [
          n.id,
          {
            image: n.config?.image || '',
            ports: n.config?.ports || [],
            type: n.type,
            env: n.config?.env || {},
          },
        ])
      )
    );

    // Convert React Flow nodes and edges into the backend's saved format.
    const emitChange = useCallback(
      (newNodes: Node[], newEdges: Edge[]) => {
        const outNodes = newNodes.map((n) => ({
          id: n.id,
          type: (n.data as any).type,
          label: (n.data as any).label,
          position: n.position,
          config: nodeConfigs.current[n.id] || {
            image: (n.data as any).image,
            ports: [],
            env: {},
          },
        }));

        const outEdges = newEdges.map((e) => ({
          source: e.source,
          target: e.target,
          relation: (e.label as string) || 'depends_on',
        }));

        onGraphChange(outNodes, outEdges);
      },
      [onGraphChange]
    );

    // Connect resources and mark the connection as a dependency.
    const onConnect = useCallback(
      (connection: Connection) => {
        setEdges((currentEdges) => {
          const updated = addEdge(
            {
              ...connection,
              animated: true,
              label: 'depends_on',
            },
            currentEdges
          );

          emitChange(nodes, updated);
          return updated;
        });
      },
      [nodes, setEdges, emitChange]
    );

    const onDragOver = useCallback(
      (event: React.DragEvent) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
      },
      []
    );

    // Add a resource dragged from the palette onto the canvas.
    const onDrop = useCallback(
      (event: React.DragEvent) => {
        event.preventDefault();

        const raw = event.dataTransfer.getData('application/reactflow');

        if (!raw || !rfInstance || !wrapperRef.current) {
          return;
        }

        let item: CatalogItem;

        try {
          item = JSON.parse(raw) as CatalogItem;
        } catch {
          return;
        }

        const bounds = wrapperRef.current.getBoundingClientRect();

        const position = rfInstance.project({
          x: event.clientX - bounds.left,
          y: event.clientY - bounds.top,
        });

        const id = nextId();

        nodeConfigs.current[id] = {
          image: item.image,
          ports: getDefaultPorts(item.image, item.defaultPorts || []),
          type: item.type,
          env: defaultEnv(item.image),
        };

        const newNode: Node = {
          id,
          type: 'stack',
          position,
          data: {
            label: item.label,
            type: item.type,
            image: item.image,
          },
        };

        setNodes((currentNodes) => {
          const updated = currentNodes.concat(newNode);
          emitChange(updated, edges);
          return updated;
        });
      },
      [rfInstance, edges, setNodes, emitChange]
    );

    const onNodeDragStop = useCallback(() => {
      emitChange(nodes, edges);
    }, [nodes, edges, emitChange]);

    const onEdgesDelete = useCallback(
      (deleted: Edge[]) => {
        const updated = edges.filter(
          (edge) => !deleted.some((item) => item.id === edge.id)
        );

        emitChange(nodes, updated);
      },
      [edges, nodes, emitChange]
    );

    const onNodesDelete = useCallback(
      (deleted: Node[]) => {
        const deletedIds = new Set(deleted.map((node) => node.id));

        const updatedNodes = nodes.filter(
          (node) => !deletedIds.has(node.id)
        );

        const updatedEdges = edges.filter(
          (edge) =>
            !deletedIds.has(edge.source) &&
            !deletedIds.has(edge.target)
        );

        deletedIds.forEach((id) => {
          delete nodeConfigs.current[id];
        });

        emitChange(updatedNodes, updatedEdges);
      },
      [nodes, edges, emitChange]
    );

    const removeNode = useCallback(
      (nodeId: string) => {
        const updatedNodes = nodes.filter(
          (node) => node.id !== nodeId
        );

        const updatedEdges = edges.filter(
          (edge) =>
            edge.source !== nodeId && edge.target !== nodeId
        );

        delete nodeConfigs.current[nodeId];

        setNodes(updatedNodes);
        setEdges(updatedEdges);

        emitChange(updatedNodes, updatedEdges);
      },
      [nodes, edges, setNodes, setEdges, emitChange]
    );

    useImperativeHandle(
      ref,
      () => ({
        getGraph: () => ({ nodes, edges }),
        removeNode,
      }),
      [nodes, edges, removeNode]
    );

    const byType = useMemo(
      () => ({
        server: catalog.filter((item) => item.type === 'server'),
        service: catalog.filter((item) => item.type === 'service'),
        database: catalog.filter((item) => item.type === 'database'),
      }),
      [catalog]
    );

    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          height: '100%',
        }}
      >
        <div className="palette">
          {[...byType.server, ...byType.service, ...byType.database].map(
            (item) => (
              <div
                key={item.image}
                className={"palette-item " + item.type}
                draggable
                onDragStart={(event) =>
                  event.dataTransfer.setData(
                    'application/reactflow',
                    JSON.stringify(item)
                  )
                }
              >
                + {item.label}
              </div>
            )
          )}
        </div>

        <div ref={wrapperRef} style={{ flex: 1 }}>
          <ReactFlowProvider>
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onInit={setRfInstance}
              onDrop={onDrop}
              onDragOver={onDragOver}
              onNodeDragStop={onNodeDragStop}
              onNodesDelete={onNodesDelete}
              onEdgesDelete={onEdgesDelete}
              fitView
            >
              <Background color="#2a2e3f" gap={18} />
              <Controls />
              <MiniMap
                style={{ background: '#171923' }}
                maskColor="rgba(0,0,0,0.6)"
              />
            </ReactFlow>
          </ReactFlowProvider>
        </div>
      </div>
    );
  }
);

export default CanvasEditor;
