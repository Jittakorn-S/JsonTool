import { useState } from 'react';

export interface JsonTreeProps {
    value: unknown;
    onCopy?: (text: string) => void;
}

const MAX_CHILDREN = 200;

function escapeSegment(segment: string): string {
    return segment.replaceAll('~', '~0').replaceAll('/', '~1');
}

function appendPath(base: string, segment: string | number): string {
    return `${base}/${escapeSegment(String(segment))}`;
}

function isContainer(value: unknown): value is Record<string, unknown> | unknown[] {
    return value !== null && typeof value === 'object';
}

function entriesOf(value: Record<string, unknown> | unknown[]): Array<[string | number, unknown]> {
    return Array.isArray(value) ? value.map((item, index): [number, unknown] => [index, item]) : Object.entries(value);
}

function typeOf(value: unknown): string {
    if (value === null) return 'null';
    if (Array.isArray(value)) return 'array';
    return typeof value;
}

function displayValue(value: unknown): string {
    if (typeof value === 'string') return value;
    if (value === null) return 'null';
    if (Array.isArray(value)) return `Array(${value.length})`;
    if (typeof value === 'object') return `Object(${Object.keys(value).length})`;
    return String(value);
}

interface NodeRowProps {
    path: string;
    label: string;
    value: unknown;
    depth: number;
    selected: string | null;
    expanded: Set<string>;
    onSelect: (path: string) => void;
    onToggle: (path: string) => void;
    onCopy?: (text: string) => void;
}

function NodeRow({ path, label, value, depth, selected, expanded, onSelect, onToggle, onCopy }: NodeRowProps) {
    const expandable = isContainer(value) && entriesOf(value).length > 0;
    const isOpen = expanded.has(path);
    const isSelected = selected === path;
    const children = expandable && isOpen ? entriesOf(value as Record<string, unknown> | unknown[]) : [];

    return (
        <div style={{ paddingLeft: depth * 16 }}>
            <div
                style={{ display: 'flex', alignItems: 'center', gap: 6 }}
                onClick={(event) => { event.stopPropagation(); onSelect(path); }}
            >
                {expandable ? (
                    <button
                        type="button"
                        aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${label}`}
                        onClick={(event) => { event.stopPropagation(); onSelect(path); onToggle(path); }}
                    >
                        {isOpen ? '▾' : '▸'}
                    </button>
                ) : <span aria-hidden="true" style={{ display: 'inline-block', width: 20 }} />}
                {label !== '' && <span>{label}</span>}
                <span>{typeOf(value)}</span>
                {!expandable && <span>{displayValue(value)}</span>}
                {expandable && !isOpen && <span>{displayValue(value)}</span>}
                {isSelected && (
                    <span>
                        <button type="button" onClick={(event) => { event.stopPropagation(); onCopy?.(JSON.stringify(value)); }}>Copy value</button>
                        <button type="button" onClick={(event) => { event.stopPropagation(); onCopy?.(path); }}>Copy path</button>
                    </span>
                )}
            </div>
            {children.length > 0 && (
                <div>
                    {children.slice(0, MAX_CHILDREN).map(([childKey, childValue]) => (
                        <NodeRow
                            key={appendPath(path, childKey)}
                            path={appendPath(path, childKey)}
                            label={String(childKey)}
                            value={childValue}
                            depth={depth + 1}
                            selected={selected}
                            expanded={expanded}
                            onSelect={onSelect}
                            onToggle={onToggle}
                            onCopy={onCopy}
                        />
                    ))}
                    {children.length > MAX_CHILDREN && <p>+{children.length - MAX_CHILDREN} more items not shown</p>}
                </div>
            )}
        </div>
    );
}

export default function JsonTree({ value, onCopy }: JsonTreeProps) {
    const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
    const [selected, setSelected] = useState<string | null>(null);

    function toggle(path: string) {
        setExpanded((prev) => {
            const next = new Set(prev);
            if (next.has(path)) next.delete(path); else next.add(path);
            return next;
        });
    }

    if (!isContainer(value)) {
        return (
            <div role="tree">
                <NodeRow
                    path=""
                    label=""
                    value={value}
                    depth={0}
                    selected={selected}
                    expanded={expanded}
                    onSelect={setSelected}
                    onToggle={toggle}
                    onCopy={onCopy}
                />
            </div>
        );
    }

    const entries = entriesOf(value);
    return (
        <div role="tree">
            {entries.length === 0 ? <p>No entries</p> : entries.slice(0, MAX_CHILDREN).map(([key, child]) => (
                <NodeRow
                    key={appendPath('', key)}
                    path={appendPath('', key)}
                    label={String(key)}
                    value={child}
                    depth={0}
                    selected={selected}
                    expanded={expanded}
                    onSelect={setSelected}
                    onToggle={toggle}
                    onCopy={onCopy}
                />
            ))}
            {entries.length > MAX_CHILDREN && <p>+{entries.length - MAX_CHILDREN} more items not shown</p>}
        </div>
    );
}
