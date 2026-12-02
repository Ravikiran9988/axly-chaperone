import { BrandMark } from './BrandMark';

export function BrandLogo({ compact = false }) {
  return (
    <div className="flex items-center gap-2.5">
      <BrandMark className="h-8 w-8 shrink-0" />
      {!compact && (
        <div className="min-w-0 leading-tight">
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-semibold tracking-tight text-ink">
              AXLY Chaperone
            </span>
          </div>
          <p className="text-xs font-medium text-ink-secondary">
            Security Gateway
          </p>
        </div>
      )}
    </div>
  );
}
