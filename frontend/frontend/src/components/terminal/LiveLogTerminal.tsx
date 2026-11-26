import { useEffect, useRef } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { getSocket } from '../../api/socket';
import { DeploymentsAPI } from '../../api/client';

interface Props {
  deploymentId: string | null;
  onStatus?: (status: string) => void;
}

export default function LiveLogTerminal({ deploymentId, onStatus }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);

  // Init terminal once
  useEffect(() => {
    if (!containerRef.current) return;
    const term = new Terminal({
      convertEol: true,
      fontSize: 12,
      fontFamily: 'Menlo, Consolas, monospace',
      theme: { background: '#05060a', foreground: '#d4d4d4' },
      disableStdin: true,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(containerRef.current);
    fit.fit();
    termRef.current = term;
    fitRef.current = fit;

    const resizeObserver = new ResizeObserver(() => fit.fit());
    resizeObserver.observe(containerRef.current);

    term.writeln('\x1b[90m[terminal ready — waiting for deployment]\x1b[0m');

    return () => {
      resizeObserver.disconnect();
      term.dispose();
    };
  }, []);

  // Subscribe to deployment room + load history
  useEffect(() => {
    const term = termRef.current;
    if (!term || !deploymentId) return;

    term.clear();
    term.writeln(`\x1b[90m[subscribing to deployment ${deploymentId}]\x1b[0m`);

    const socket = getSocket();
    socket.emit('subscribe', deploymentId);

    DeploymentsAPI.logs(deploymentId).then((history: any[]) => {
      for (const line of history) writeLine(term, line);
    });

    const onLog = (line: any) => writeLine(term, line);
    const onStatusEvt = (payload: any) => {
      term.writeln(`\x1b[1;35m[status] ${payload.status}${payload.error ? ' — ' + payload.error : ''}\x1b[0m`);
      onStatus?.(payload.status);
    };

    socket.on('log', onLog);
    socket.on('status', onStatusEvt);

    return () => {
      socket.emit('unsubscribe', deploymentId);
      socket.off('log', onLog);
      socket.off('status', onStatusEvt);
    };
  }, [deploymentId]);

  return (
    <div className="terminal-wrap">
      <div ref={containerRef} style={{ height: '100%' }} />
    </div>
  );
}

function writeLine(term: Terminal, line: { stream: string; message: string }) {
  const color = line.stream === 'stderr' ? '\x1b[31m' : line.stream === 'event' ? '\x1b[36m' : '\x1b[37m';
  term.writeln(`${color}${line.message}\x1b[0m`);
}
