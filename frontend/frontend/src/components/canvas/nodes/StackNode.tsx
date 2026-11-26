import { Handle, Position, NodeProps } from 'reactflow';

export interface StackNodeData {
  label: string;
  type: 'server' | 'service' | 'database';
  image: string;
}

export default function StackNode({ data }: NodeProps<StackNodeData>) {
  return (
    <div className={`node-box ${data.type}`}>
      <Handle type="target" position={Position.Left} />
      <div className="type-label">{data.type}</div>
      <div>{data.label}</div>
      <div className="img-label">{data.image}</div>
      <Handle type="source" position={Position.Right} />
    </div>
  );
}
