import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useApprovalQuery, useApproveMutation, useRejectMutation } from '../../hooks/useApprovals';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatDateTime, isExpiredTimestamp, shortenId } from '../../utils/formatters';
import { redactSensitivePayload } from '../../utils/redaction';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { CopyButton } from '../ui/CopyButton';
import { Textarea } from '../ui/Input';
import { StatusBadge } from '../ui/StatusBadge';

export function PlaygroundApprovalCard({ toolCall, agent, onApprovalUpdated }) {
  const initialApproval = toolCall?.approval || null;
  const approvalId = toolCall?.approval_id || initialApproval?.id || null;
  const { canApprove } = useAuth();
  const toast = useToast();

  const [comment, setComment] = useState('');
  const [confirmAction, setConfirmAction] = useState(null); // { type: 'approve' | 'reject' }
  const [resolutionResult, setResolutionResult] = useState(null);

  const approvalQuery = useApprovalQuery(approvalId, {
    refetchInterval: (query) => {
      const currentStatus = String(
        query.state.data?.status || initialApproval?.status || ''
      ).toLowerCase();
      return currentStatus === 'pending' ? 5000 : false;
    },
  });

  const approveMutation = useApproveMutation();
  const rejectMutation = useRejectMutation();

  useEffect(() => {
    setComment('');
    setConfirmAction(null);
    setResolutionResult(null);
  }, [approvalId]);

  if (!approvalId) return null;

  const liveApproval = approvalQuery.data || resolutionResult?.approval || initialApproval;
  const rawStatus = String(liveApproval?.status || 'pending').toLowerCase();
  const expiredWhilePending =
    rawStatus === 'pending' && isExpiredTimestamp(liveApproval?.expires_at);
  const displayStatus = expiredWhilePending ? 'expired' : rawStatus;
  const isPending = displayStatus === 'pending';

  const policyName =
    toolCall?.matched_policy?.name || initialApproval?.policy_name || 'REQUIRE_APPROVAL Policy';
  const policyId =
    toolCall?.matched_policy?.id || initialApproval?.policy_id || liveApproval?.policy_id || null;

  const sanitizedArgs = redactSensitivePayload(
    liveApproval?.sanitized_arguments || toolCall?.arguments || {}
  );
  const verification = resolutionResult?.verification || null;
  const output = resolutionResult?.output
    ? redactSensitivePayload(resolutionResult.output)
    : liveApproval?.execution_result_reference
      ? redactSensitivePayload(liveApproval.execution_result_reference)
      : null;

  const handleConfirm = async () => {
    if (!confirmAction || !approvalId) return;
    try {
      if (confirmAction.type === 'approve') {
        const res = await approveMutation.mutateAsync({
          approvalId,
          comment,
          executeNow: true,
        });
        setResolutionResult(res);
        toast.success(
          res.execution_status === 'EXECUTED'
            ? 'Approved, executed & verified'
            : 'Approval processed',
          `Approval ${shortenId(approvalId)} updated (${res.approval.status.toUpperCase()}).`
        );
      } else {
        const res = await rejectMutation.mutateAsync({
          approvalId,
          comment,
        });
        setResolutionResult(res);
        toast.warning(
          'Action rejected',
          `Approval ${shortenId(approvalId)} rejected; the tool was never executed.`
        );
      }
      setConfirmAction(null);
      setComment('');
      await approvalQuery.refetch();
      onApprovalUpdated?.(toolCall.correlation_id);
    } catch (err) {
      setConfirmAction(null);
      toast.error('Approval decision failed', err.message);
      approvalQuery.refetch();
    }
  };

  const bannerStyles =
    displayStatus === 'pending'
      ? '[background-color:var(--status-warn-bg)] [border-color:var(--status-warn-border)]'
      : displayStatus === 'executed' || displayStatus === 'approved'
        ? '[background-color:var(--status-allow-bg)] [border-color:var(--status-allow-border)]'
        : '[background-color:var(--status-danger-bg)] [border-color:var(--status-danger-border)]';

  return (
    <div
      data-testid={`playground-approval-${approvalId}`}
      className="rounded-panel border border-strong bg-surface"
    >
      <div className={`flex flex-wrap items-start justify-between gap-3 border-b px-4 py-3 ${bannerStyles}`}>
        <div className="flex min-w-0 items-start gap-2.5">
          {displayStatus === 'pending' ? (
            <Clock className="mt-0.5 h-4 w-4 shrink-0 [color:var(--status-warn-fg)]" aria-hidden="true" />
          ) : displayStatus === 'executed' || displayStatus === 'approved' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 [color:var(--status-allow-fg)]" aria-hidden="true" />
          ) : (
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 [color:var(--status-danger-fg)]" aria-hidden="true" />
          )}
          <div className="min-w-0 space-y-0.5">
            <p className="text-sm font-semibold text-ink">
              {displayStatus === 'pending'
                ? 'Human Approval Required — Action Halted'
                : displayStatus === 'executed'
                  ? 'Approved & Executed'
                  : displayStatus === 'rejected'
                    ? 'Action Rejected — Not Executed'
                    : displayStatus === 'expired'
                      ? 'Approval Expired — Not Executed'
                      : `Approval Status: ${displayStatus.toUpperCase()}`}
            </p>
            <p className="text-xs text-ink-secondary">
              {displayStatus === 'pending'
                ? 'Chaperone intercepted this sensitive tool request before execution. An authorized administrator must approve or reject it.'
                : displayStatus === 'rejected'
                  ? 'An administrator rejected this request. Chaperone permanently blocked tool execution.'
                  : displayStatus === 'executed'
                    ? 'Administrator approved once; Chaperone revalidated policy, executed once, and recorded independent verification.'
                    : displayStatus === 'expired'
                      ? 'Approval TTL elapsed before review; this request cannot be executed.'
                      : 'Approval state synchronized from Chaperone backend.'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge value={displayStatus} />
          {verification?.status && <StatusBadge value={verification.status} />}
        </div>
      </div>

      <div className="space-y-4 p-4 text-xs">
        <div className="grid gap-3 rounded-panel border border-hairline bg-inset p-3.5 sm:grid-cols-2">
          <div className="min-w-0">
            <span className="text-ink-secondary">Tool &amp; Requested Action</span>
            <p className="mt-0.5 truncate font-mono font-semibold text-ink">
              {toolCall.tool_name}.{toolCall.action}
            </p>
          </div>
          <div className="min-w-0">
            <span className="text-ink-secondary">Target Resource / Recipient</span>
            <p className="mt-0.5 break-all font-mono text-ink">{toolCall.resource}</p>
          </div>
          <div className="min-w-0">
            <span className="text-ink-secondary">Triggering Policy</span>
            <p className="mt-0.5 break-words font-medium text-ink">
              {policyName}
              {policyId ? (
                <span className="ml-1.5 font-mono text-ink-secondary">({shortenId(policyId)})</span>
              ) : null}
            </p>
          </div>
          <div className="min-w-0">
            <span className="text-ink-secondary">Agent Identity</span>
            <p className="mt-0.5 truncate font-medium text-ink">
              {agent?.name || shortenId(toolCall?.approval?.agent_id)}{' '}
              {agent?.key_prefix && (
                <span className="font-mono text-ink-secondary">({agent.key_prefix})</span>
              )}
            </p>
          </div>
          <div className="min-w-0 sm:col-span-2">
            <span className="text-ink-secondary">Approval Request ID</span>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2 rounded-control border border-hairline bg-surface px-2.5 py-1.5">
              <code className="min-w-0 break-all font-mono text-xs text-ink">{approvalId}</code>
              <CopyButton value={approvalId} label="Copy ID" />
            </div>
          </div>
        </div>

        <details className="rounded-control border border-hairline bg-inset px-3 py-2">
          <summary className="cursor-pointer font-medium text-ink">
            Sanitized Payload &amp; Review Metadata
          </summary>
          <div className="mt-2.5 space-y-2">
            <pre className="overflow-auto rounded-control border border-hairline bg-surface p-2.5 font-mono text-xs text-ink">
              {JSON.stringify(sanitizedArgs, null, 2)}
            </pre>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-secondary">
              {liveApproval?.requested_at && (
                <span>Requested: {formatDateTime(liveApproval.requested_at)}</span>
              )}
              {liveApproval?.expires_at && (
                <span>Expires: {formatDateTime(liveApproval.expires_at)}</span>
              )}
              {liveApproval?.reviewer_id && (
                <span>
                  Reviewer: <strong className="text-ink">{liveApproval.reviewer_id}</strong>
                </span>
              )}
              {liveApproval?.reviewed_at && (
                <span>Reviewed: {formatDateTime(liveApproval.reviewed_at)}</span>
              )}
            </div>
            {liveApproval?.reviewer_comment && (
              <p className="text-xs text-ink-secondary">
                Comment: <span className="text-ink">{liveApproval.reviewer_comment}</span>
              </p>
            )}
          </div>
        </details>

        {(verification || output) && (
          <div className="space-y-2 rounded-panel border border-hairline bg-inset p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-semibold text-ink">
                <ShieldCheck className="h-4 w-4 text-accent-text" aria-hidden="true" />
                Post-Approval Execution &amp; Verification
              </span>
              <div className="flex items-center gap-2">
                {resolutionResult?.execution_status && (
                  <StatusBadge value={resolutionResult.execution_status} />
                )}
                {verification?.status && <StatusBadge value={verification.status} />}
              </div>
            </div>
            {verification?.message && <p className="text-xs text-ink">{verification.message}</p>}
            {output && (
              <pre className="overflow-auto rounded-control border border-hairline bg-surface p-2.5 font-mono text-xs text-ink">
                {JSON.stringify(output, null, 2)}
              </pre>
            )}
          </div>
        )}

        <div className="flex flex-col gap-3 border-t border-hairline pt-3">
          {isPending && canApprove && (
            <div className="space-y-2.5">
              <Textarea
                label="Review Comment (optional)"
                rows={2}
                placeholder="Document justification before approving or rejecting..."
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                disabled={approveMutation.isPending || rejectMutation.isPending}
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="success"
                  onClick={() => setConfirmAction({ type: 'approve' })}
                  disabled={approveMutation.isPending || rejectMutation.isPending}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Approve &amp; Execute
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => setConfirmAction({ type: 'reject' })}
                  disabled={approveMutation.isPending || rejectMutation.isPending}
                >
                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  Reject
                </Button>
                <Link
                  to={`/approvals?highlight=${approvalId}`}
                  className="inline-flex h-8 items-center gap-1.5 rounded-control border border-strong bg-surface px-3 text-xs font-medium text-ink transition-colors hover:bg-hovertint"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  Open Approvals Page
                </Link>
              </div>
            </div>
          )}

          {isPending && !canApprove && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-ink-secondary">
                Approval actions require <strong className="text-ink">approver</strong> or{' '}
                <strong className="text-ink">super_admin</strong> role.
              </span>
              <Link
                to={`/approvals?highlight=${approvalId}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-control border border-strong bg-surface px-3 text-xs font-medium text-ink transition-colors hover:bg-hovertint"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                Open Approvals Page
              </Link>
            </div>
          )}

          {!isPending && (
            <div>
              <Link
                to={`/approvals?highlight=${approvalId}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-control border border-strong bg-surface px-3 text-xs font-medium text-ink transition-colors hover:bg-hovertint"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                View in Approvals Page
              </Link>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        onConfirm={handleConfirm}
        isLoading={approveMutation.isPending || rejectMutation.isPending}
        variant={confirmAction?.type === 'approve' ? 'success' : 'danger'}
        title={
          confirmAction?.type === 'approve'
            ? 'Approve & Execute Tool Action'
            : 'Reject Pending Approval'
        }
        message={
          confirmAction?.type === 'approve'
            ? `Approve ${toolCall.tool_name}.${toolCall.action} on '${toolCall.resource}'? Chaperone will revalidate policies, execute once, and run independent verification.`
            : `Reject ${toolCall.tool_name}.${toolCall.action} on '${toolCall.resource}'? The action will be blocked permanently and never executed.`
        }
        confirmLabel={confirmAction?.type === 'approve' ? 'Approve & Execute' : 'Reject Action'}
      />
    </div>
  );
}
