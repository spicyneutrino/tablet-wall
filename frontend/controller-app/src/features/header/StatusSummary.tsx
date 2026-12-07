import { StatusBadge } from '../../ui/StatusBadge';
import { primaryProblem } from '../board/model';
import { useShellView } from '../preview/useShellView';

export default function StatusSummary() {
  const { server, loading, unreachable, firstRun, showing, total, summary, tablets } = useShellView();
  const problem = primaryProblem(tablets);
  const offlineUnplaced = problem?.status === 'unplaced' && !problem.online;
  const status = loading ? 'connecting' : unreachable ? 'error' : server.uncertain ? 'error'
    : server.rosterError || firstRun ? 'unknown' : problem ? 'warn' : !total ? 'unknown' : showing === total ? 'ok' : 'warn';
  const message = loading ? 'Connecting…' : unreachable ? 'Unreachable' : server.uncertain ? 'Not confirmed'
    : server.rosterError ? 'Status unavailable' : firstRun ? 'No tablets yet'
      : offlineUnplaced ? 'Tablet offline' : null;
  const label = message ?? (total ? `${showing} of ${total}` : 'No tablets on wall');
  function showStatus() {
    const target = document.getElementById(problem ? `tablet-row-${problem.id}` : 'tablet-health');
    target?.scrollIntoView({ block: 'nearest' });
    target?.focus({ preventScroll: true });
  }
  const fullLabel = unreachable ? 'Server unreachable' : message ?? summary;
  const cause = offlineUnplaced ? `${problem.name} is offline and has no placement.`
    : problem ? `${problem.name}: ${problem.word}${problem.battery ? `. ${problem.battery}` : ''}.`
      : firstRun ? 'Open the join address on a tablet.' : 'Review the tablet board.';
  return <div className="wall-summary" aria-live="polite" aria-atomic="true">
    <StatusBadge className="status-full" status={status} label={fullLabel} onClick={showStatus} aria-describedby="wall-status-cause" />
    <StatusBadge className="status-compact" status={status} label={label} onClick={showStatus} aria-describedby="wall-status-cause" />
    <span id="wall-status-cause" className="sr-only">{cause}</span>
  </div>;
}
