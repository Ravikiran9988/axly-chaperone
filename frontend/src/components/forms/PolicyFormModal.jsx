import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertTriangle, ShieldAlert } from 'lucide-react';
import {
  detectBroadPolicyRisks,
  policyCreateSchema,
  policyUpdateSchema,
} from '../../utils/validators';
import { CONTROLLED_ADAPTER_SPECS } from '../../utils/toolCapabilities';
import { useCreatePolicyMutation, useUpdatePolicyMutation } from '../../hooks/usePolicies';
import { useToast } from '../../context/ToastContext';
import { Modal } from '../ui/Modal';
import { Input, Textarea } from '../ui/Input';
import { Select } from '../ui/Select';
import { Button } from '../ui/Button';

export function PolicyFormModal({
  open,
  onClose,
  initialPolicy = null,
  agents = [],
  tools = [],
}) {
  const isEdit = Boolean(initialPolicy);
  const toast = useToast();
  const createMutation = useCreatePolicyMutation();
  const updateMutation = useUpdatePolicyMutation();
  const activeMutation = isEdit ? updateMutation : createMutation;

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(isEdit ? policyUpdateSchema : policyCreateSchema),
    defaultValues: {
      name: '',
      description: '',
      agent_id: '',
      tool_name: '',
      action: '',
      resource_scope: '',
      decision: 'require_approval',
      priority: 100,
      enabled: true,
    },
  });

  useEffect(() => {
    if (open) {
      if (initialPolicy) {
        reset({
          description: initialPolicy.description || '',
          action: initialPolicy.action,
          resource_scope: initialPolicy.resource_scope,
          decision: initialPolicy.decision,
          priority: initialPolicy.priority,
          enabled: Boolean(initialPolicy.enabled),
        });
      } else {
        reset({
          name: '',
          description: '',
          agent_id: '',
          tool_name: tools[0]?.name || '',
          action: '',
          resource_scope: '',
          decision: 'require_approval',
          priority: 100,
          enabled: true,
        });
      }
      createMutation.reset();
      updateMutation.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialPolicy]);

  const watchedTool = isEdit ? initialPolicy.tool_name : watch('tool_name');
  const watchedAgentId = isEdit ? initialPolicy.agent_id : watch('agent_id');
  const watchedAction = watch('action') || '';
  const watchedScope = watch('resource_scope') || '';
  const watchedDecision = watch('decision');

  const toolSpec = CONTROLLED_ADAPTER_SPECS[(watchedTool || '').toLowerCase()];
  const broadWarnings = detectBroadPolicyRisks({
    agent_id: watchedAgentId || null,
    action: watchedAction.trim().toLowerCase(),
    resource_scope: watchedScope.trim(),
    decision: watchedDecision,
  });

  const onSubmit = async (values) => {
    try {
      if (isEdit) {
        const updated = await updateMutation.mutateAsync({
          policyId: initialPolicy.id,
          payload: values,
        });
        toast.success(
          'Policy updated',
          `Policy "${updated.name}" updated to version v${updated.version}.`
        );
      } else {
        const created = await createMutation.mutateAsync(values);
        toast.success('Policy created', `Policy "${created.name}" is now active in the engine.`);
      }
      onClose();
    } catch (err) {
      toast.error(isEdit ? 'Failed to update policy' : 'Failed to create policy', err.message);
    }
  };

  return (
    <Modal
      open={open}
      onClose={activeMutation.isPending ? undefined : onClose}
      title={isEdit ? `Edit Policy: ${initialPolicy.name}` : 'Create Authorization Policy'}
      description={
        isEdit
          ? `Updating increments policy version (currently v${initialPolicy.version}). Name, agent, and tool are immutable.`
          : 'Define a deterministic authorization rule evaluated by the Chaperone PolicyEngine.'
      }
      size="lg"
      preventBackdropClose={activeMutation.isPending}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={activeMutation.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="policy-form" isLoading={activeMutation.isPending}>
            {isEdit ? 'Save & Increment Version' : 'Create Policy'}
          </Button>
        </>
      }
    >
      <form id="policy-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {isEdit ? (
          <div className="grid gap-3 rounded-panel border border-hairline bg-inset p-3.5 text-xs sm:grid-cols-3">
            <div className="min-w-0">
              <span className="text-ink-secondary">Policy Name</span>
              <p className="mt-0.5 truncate font-semibold text-ink">{initialPolicy.name}</p>
            </div>
            <div className="min-w-0">
              <span className="text-ink-secondary">Agent Association</span>
              <p className="mt-0.5 truncate font-mono text-ink">
                {initialPolicy.agent_id
                  ? agents.find((a) => a.id === initialPolicy.agent_id)?.name ||
                    initialPolicy.agent_id
                  : 'Global (All Agents)'}
              </p>
            </div>
            <div className="min-w-0">
              <span className="text-ink-secondary">Target Tool</span>
              <p className="mt-0.5 truncate font-mono text-ink">{initialPolicy.tool_name}</p>
            </div>
          </div>
        ) : (
          <>
            <Input
              label="Policy Name"
              placeholder="e.g. allow-invoice-read-docs"
              error={errors.name?.message}
              {...register('name')}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Select label="Agent Association" error={errors.agent_id?.message} {...register('agent_id')}>
                <option value="">Global — All Agents</option>
                {agents
                  .filter((agent) => !agent.archived_at)
                  .map((agent) => (
                    <option key={agent.id} value={agent.id}>
                      {agent.name} ({agent.status})
                    </option>
                  ))}
              </Select>

              <Select label="Registered Tool" error={errors.tool_name?.message} {...register('tool_name')}>
                <option value="">Select a registered tool...</option>
                {tools.map((tool) => (
                  <option key={tool.name} value={tool.name}>
                    {tool.name} ({tool.category})
                  </option>
                ))}
              </Select>
            </div>
          </>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Input
              label="Action"
              mono
              placeholder="* or read, write, send..."
              error={errors.action?.message}
              {...register('action')}
            />
            {toolSpec && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-ink-secondary">Quick fill:</span>
                {[...toolSpec.supportedActions, '*'].map((act) => (
                  <button
                    key={act}
                    type="button"
                    onClick={() => setValue('action', act, { shouldValidate: true })}
                    className="rounded-control border border-hairline bg-inset px-2 py-0.5 font-mono text-xs text-ink hover:bg-hovertint"
                  >
                    {act}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <Input
              label="Resource Scope"
              mono
              placeholder="documents/*, *@company.com, demo_invoices, or *"
              error={errors.resource_scope?.message}
              {...register('resource_scope')}
            />
            {toolSpec && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-ink-secondary">Examples:</span>
                {toolSpec.exampleResources.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    onClick={() => setValue('resource_scope', ex, { shouldValidate: true })}
                    className="rounded-control border border-hairline bg-inset px-2 py-0.5 font-mono text-xs text-ink hover:bg-hovertint"
                  >
                    {ex}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Decision" error={errors.decision?.message} {...register('decision')}>
            <option value="deny">DENY (Hard-block — overrides all other decisions)</option>
            <option value="require_approval">REQUIRE_APPROVAL (Human approval gate)</option>
            <option value="allow">ALLOW (Direct permitted execution)</option>
          </Select>

          <Input
            label="Priority (0 – 10000)"
            type="number"
            min={0}
            max={10000}
            hint="Higher number takes precedence between ALLOW and REQUIRE_APPROVAL"
            error={errors.priority?.message}
            {...register('priority')}
          />
        </div>

        <Textarea
          label="Description / Reason (optional)"
          placeholder="Security rationale for this policy rule"
          rows={2}
          error={errors.description?.message}
          {...register('description')}
        />

        <label className="flex cursor-pointer items-center gap-2.5 rounded-control border border-hairline bg-inset p-3 text-xs font-medium text-ink">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-strong accent-[rgb(var(--accent-solid))]"
            {...register('enabled')}
          />
          <span>Policy enabled</span>
        </label>

        {watchedDecision === 'require_approval' && (
          <div className="flex items-start gap-2.5 rounded-panel border status-badge-info p-3 text-xs">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>
              <strong>Precedence guarantee:</strong> Human approval can only authorize{' '}
              <code>REQUIRE_APPROVAL</code> decisions. It can never override an explicit{' '}
              <code>DENY</code> policy at any priority.
            </p>
          </div>
        )}

        {broadWarnings.length > 0 && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-panel border status-badge-warning p-3 text-xs"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold">Broad Permission Warning</p>
              <ul className="list-disc space-y-0.5 pl-4">
                {broadWarnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {activeMutation.isError && (
          <p className="rounded-control border status-badge-danger px-3 py-2 text-xs font-medium" role="alert">
            {activeMutation.error?.message}
          </p>
        )}
      </form>
    </Modal>
  );
}
