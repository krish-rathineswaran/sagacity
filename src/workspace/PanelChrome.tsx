import { ChevronDown, ChevronUp } from 'lucide-react';

interface CollapseButtonProps {
  collapsed: boolean;
  onToggle: () => void;
  label: string;
}

/** Small header control that collapses or expands one workspace panel. */
export function CollapseButton({ collapsed, onToggle, label }: CollapseButtonProps) {
  return (
    <button
      type="button"
      className="icon-button panel-collapse-toggle"
      onClick={onToggle}
      aria-label={collapsed ? `Expand ${label} panel` : `Collapse ${label} panel`}
      aria-expanded={!collapsed}
      title={collapsed ? 'Expand panel' : 'Collapse panel'}
    >
      {collapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
    </button>
  );
}
