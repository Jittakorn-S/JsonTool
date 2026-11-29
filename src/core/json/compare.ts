export type DiffKind = 'added' | 'removed' | 'modified';

export interface JsonDiffItem {
    path: string;
    kind: DiffKind;
    oldValue?: unknown;
    newValue?: unknown;
}

export interface JsonCompareSummary {
    equal: boolean;
    added: number;
    removed: number;
    modified: number;
    differences: JsonDiffItem[];
}

export interface CompareOptions {
    ignoredPaths: string[];
    ignoreNull: boolean;
}

const MAX_DIFFERENCES = 1000;

export interface ComparedLine {
    number: number;
    text: string;
}

export interface JsonLineRow {
    kind: DiffKind | 'unchanged';
    left: ComparedLine | null;
    right: ComparedLine | null;
}

export interface JsonLineComparison {
    equal: boolean;
    added: number;
    removed: number;
    modified: number;
    formattedLeft: string;
    formattedRight: string;
    canonicalLeft: string;
    canonicalRight: string;
    rows: JsonLineRow[];
    totalRows: number;
    alignmentLimited: boolean;
}

function sorted(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(sorted);
    if (value !== null && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
            .map(([key, child]) => [key, sorted(child)]));
    }
    return value;
}

export function compareJsonLines(left: unknown, right: unknown, options: CompareOptions): JsonLineComparison {
    const ignored = new Set(options.ignoredPaths);
    function project(a: unknown, b: unknown, path: string): [unknown, unknown] {
        if (ignored.has(path) || (options.ignoreNull && (a === null || b === null))) return [undefined, undefined];
        if ((Array.isArray(a) && (Array.isArray(b) || b === undefined)) || (a === undefined && Array.isArray(b))) {
            const aArray = Array.isArray(a) ? a : [];
            const bArray = Array.isArray(b) ? b : [];
            const pairs = Array.from({ length: Math.max(aArray.length, bArray.length) }, (_, index) => project(aArray[index], bArray[index], appendPath(path, index)));
            return [a === undefined ? undefined : pairs.flatMap(([child]) => child === undefined ? [] : [child]), b === undefined ? undefined : pairs.flatMap(([, child]) => child === undefined ? [] : [child])];
        }
        const aObject = a !== null && typeof a === 'object' && !Array.isArray(a);
        const bObject = b !== null && typeof b === 'object' && !Array.isArray(b);
        if ((aObject && (bObject || b === undefined)) || (a === undefined && bObject)) {
            const aRecord = (a ?? {}) as Record<string, unknown>;
            const bRecord = (b ?? {}) as Record<string, unknown>;
            const keys = [...new Set([...Object.keys(aRecord), ...Object.keys(bRecord)])].sort();
            const pairs = keys.map((key) => ({
                key, values: project(
                    Object.hasOwn(aRecord, key) ? aRecord[key] : undefined,
                    Object.hasOwn(bRecord, key) ? bRecord[key] : undefined,
                    appendPath(path, key),
                )
            }));
            return [a, b].map((original, side) => original === undefined ? undefined : Object.fromEntries(pairs.flatMap(({ key, values }) => values[side] === undefined ? [] : [[key, values[side]]]))) as [unknown, unknown];
        }
        return [
            aObject || Array.isArray(a) ? project(a, undefined, path)[0] : sorted(a),
            bObject || Array.isArray(b) ? project(undefined, b, path)[1] : sorted(b),
        ];
    }

    const [a, b] = project(left, right, '');
    const canonicalLeft = JSON.stringify(a, null, 2) ?? 'null';
    const canonicalRight = JSON.stringify(b, null, 2) ?? 'null';
    const leftLines = canonicalLeft.split('\n').map((text, index) => ({ number: index + 1, text }));
    const rightLines = canonicalRight.split('\n').map((text, index) => ({ number: index + 1, text }));
    const result: JsonLineComparison = {
        equal: true, added: 0, removed: 0, modified: 0,
        formattedLeft: JSON.stringify(left, null, 2),
        formattedRight: JSON.stringify(right, null, 2),
        canonicalLeft, canonicalRight,
        rows: [], totalRows: 0, alignmentLimited: false,
    };
    function row(leftLine: ComparedLine | null, rightLine: ComparedLine | null) {
        const kind = !leftLine ? 'added' : !rightLine ? 'removed' : leftLine.text === rightLine.text ? 'unchanged' : 'modified';
        if (kind !== 'unchanged') { result[kind] += 1; result.equal = false; }
        result.totalRows += 1;
        if (result.rows.length < 2000) result.rows.push({ kind, left: leftLine, right: rightLine });
    }

    let start = 0;
    while (start < leftLines.length && start < rightLines.length && leftLines[start].text === rightLines[start].text) {
        row(leftLines[start], rightLines[start]);
        start += 1;
    }
    let leftEnd = leftLines.length;
    let rightEnd = rightLines.length;
    while (leftEnd > start && rightEnd > start && leftLines[leftEnd - 1].text === rightLines[rightEnd - 1].text) {
        leftEnd -= 1;
        rightEnd -= 1;
    }
    const aMiddle = leftLines.slice(start, leftEnd);
    const bMiddle = rightLines.slice(start, rightEnd);
    const edits = alignLines(aMiddle, bMiddle);
    if (!edits) {
        result.alignmentLimited = true;
        // shortcut: exhausted alignment budget uses positional gaps; increase budget only after profiling.
        for (let index = 0; index < Math.max(aMiddle.length, bMiddle.length); index += 1) row(aMiddle[index] ?? null, bMiddle[index] ?? null);
    } else {
        let removed: ComparedLine[] = [];
        let added: ComparedLine[] = [];
        function flush() {
            for (let index = 0; index < Math.max(removed.length, added.length); index += 1) row(removed[index] ?? null, added[index] ?? null);
            removed = [];
            added = [];
        }
        for (const edit of edits) {
            if (edit.left && edit.right) { flush(); row(edit.left, edit.right); }
            else if (edit.left) removed.push(edit.left);
            else if (edit.right) added.push(edit.right);
        }
        flush();
    }
    while (leftEnd < leftLines.length && rightEnd < rightLines.length) {
        row(leftLines[leftEnd++], rightLines[rightEnd++]);
    }
    return result;
}

function alignLines(left: ComparedLine[], right: ComparedLine[]): Omit<JsonLineRow, 'kind'>[] | null {
    const frontier = new Map<number, number>([[1, 0]]);
    const trace: Map<number, number>[] = [];
    let work = 0;
    for (let distance = 0; distance <= left.length + right.length; distance += 1) {
        trace.push(new Map(frontier));
        for (let diagonal = -distance; diagonal <= distance; diagonal += 2) {
            if (++work > 250_000) return null;
            let horizontal = diagonal === -distance || (diagonal !== distance && (frontier.get(diagonal - 1) ?? 0) < (frontier.get(diagonal + 1) ?? 0))
                ? frontier.get(diagonal + 1) ?? 0 : (frontier.get(diagonal - 1) ?? 0) + 1;
            let vertical = horizontal - diagonal;
            while (horizontal < left.length && vertical < right.length && left[horizontal].text === right[vertical].text) {
                if (++work > 250_000) return null;
                horizontal += 1;
                vertical += 1;
            }
            frontier.set(diagonal, horizontal);
            if (horizontal >= left.length && vertical >= right.length) {
                const edits: Omit<JsonLineRow, 'kind'>[] = [];
                for (let step = distance; step >= 0; step -= 1) {
                    const previous = trace[step];
                    const currentDiagonal = horizontal - vertical;
                    const previousDiagonal = currentDiagonal === -step || (currentDiagonal !== step && (previous.get(currentDiagonal - 1) ?? 0) < (previous.get(currentDiagonal + 1) ?? 0))
                        ? currentDiagonal + 1 : currentDiagonal - 1;
                    const previousHorizontal = previous.get(previousDiagonal) ?? 0;
                    const previousVertical = previousHorizontal - previousDiagonal;
                    while (horizontal > previousHorizontal && vertical > previousVertical) {
                        edits.push({ left: left[--horizontal], right: right[--vertical] });
                    }
                    if (step > 0) {
                        if (horizontal === previousHorizontal) edits.push({ left: null, right: right[--vertical] });
                        else edits.push({ left: left[--horizontal], right: null });
                    }
                }
                return edits.reverse();
            }
        }
    }
    return null;
}

function pointerSegment(value: string): string {
    return value.replaceAll('~', '~0').replaceAll('/', '~1');
}

function appendPath(path: string, segment: string | number): string {
    return `${path}/${pointerSegment(String(segment))}`;
}

export function compareJson(
    a: unknown,
    b: unknown,
    options: CompareOptions,
): JsonCompareSummary {
    const summary: JsonCompareSummary = {
        equal: true,
        added: 0,
        removed: 0,
        modified: 0,
        differences: [],
    };
    const ignored = new Set(options.ignoredPaths);

    function record(path: string, kind: DiffKind, oldValue?: unknown, newValue?: unknown) {
        summary.equal = false;
        summary[kind] += 1;
        if (summary.differences.length < MAX_DIFFERENCES) {
            summary.differences.push({ path, kind, ...(kind !== 'added' ? { oldValue } : {}), ...(kind !== 'removed' ? { newValue } : {}) });
        }
    }

    function visit(left: unknown, right: unknown, path: string, leftExists: boolean, rightExists: boolean) {
        if (ignored.has(path) || (options.ignoreNull && (left === null || right === null))) return;
        if (!leftExists) {
            record(path, 'added', undefined, right);
            return;
        }
        if (!rightExists) {
            record(path, 'removed', left, undefined);
            return;
        }

        if (Array.isArray(left) && Array.isArray(right)) {
            const length = Math.max(left.length, right.length);
            for (let index = 0; index < length; index += 1) {
                visit(left[index], right[index], appendPath(path, index), index < left.length, index < right.length);
            }
            return;
        }

        const leftObject = left !== null && typeof left === 'object' && !Array.isArray(left);
        const rightObject = right !== null && typeof right === 'object' && !Array.isArray(right);
        if (leftObject && rightObject) {
            const leftRecord = left as Record<string, unknown>;
            const rightRecord = right as Record<string, unknown>;
            const keys = [...new Set([...Object.keys(leftRecord), ...Object.keys(rightRecord)])];
            for (const key of keys) {
                const leftExists = Object.hasOwn(leftRecord, key);
                const rightExists = Object.hasOwn(rightRecord, key);
                visit(leftExists ? leftRecord[key] : undefined, rightExists ? rightRecord[key] : undefined, appendPath(path, key), leftExists, rightExists);
            }
            return;
        }

        if (typeof left !== typeof right || left !== right) {
            record(path, 'modified', left, right);
        }
    }

    visit(a, b, '', true, true);
    return summary;
}