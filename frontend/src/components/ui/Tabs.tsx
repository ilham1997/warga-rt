import { Icon } from './Icon';

export interface TabItem {
  id: string;
  label: string;
  icon?: string;
  count?: number;
}

interface TabsProps {
  tabs: TabItem[];
  value: string;
  onChange: (id: string) => void;
  className?: string;
  variant?: 'pill' | 'underline';
}

export function Tabs({ tabs, value, onChange, className = '', variant = 'pill' }: TabsProps) {
  if (variant === 'underline') {
    return (
      <div className={`flex items-center gap-gutter-md overflow-x-auto border-b border-outline-variant ${className}`} role="tablist">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={value === tab.id}
            onClick={() => onChange(tab.id)}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 px-1 pb-3 pt-1 text-label-lg transition-colors ${
              value === tab.id
                ? 'border-primary text-primary'
                : 'border-transparent text-on-surface-variant hover:text-on-surface'
            }`}
          >
            {tab.icon ? <Icon name={tab.icon} className="text-[1.1rem]" /> : null}
            {tab.label}
            {typeof tab.count === 'number' ? (
              <span className="rounded-full bg-surface-container px-1.5 text-label-sm text-on-surface-variant">{tab.count}</span>
            ) : null}
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className={`flex items-center gap-gutter-sm overflow-x-auto ${className}`} role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={value === tab.id}
          onClick={() => onChange(tab.id)}
          className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded px-gutter-md py-2 text-label-lg transition-colors duration-state-change ${
            value === tab.id
              ? 'bg-primary text-on-primary'
              : 'text-on-surface-variant hover:bg-surface-container-low'
          }`}
        >
          {tab.icon ? <Icon name={tab.icon} className="text-[1.1rem]" /> : null}
          {tab.label}
        </button>
      ))}
    </div>
  );
}
