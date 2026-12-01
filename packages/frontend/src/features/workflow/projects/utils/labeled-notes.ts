export interface LabeledNoteSection {
    label: string;
    value: string;
}

/** Split studio notes that use `Label: value` lines into digestible sections. */
export function parseLabeledNotes(notes: string | null | undefined): LabeledNoteSection[] {
    const text = (notes ?? '').replace(/\r\n/g, '\n').trim();
    if (!text) return [];

    const lines = text.split('\n');
    const sections: LabeledNoteSection[] = [];
    let current: LabeledNoteSection | null = null;

    const flush = () => {
        if (!current) return;
        const value = current.value.trim();
        if (current.label || value) {
            sections.push({ label: current.label, value });
        }
        current = null;
    };

    for (const rawLine of lines) {
        const line = rawLine.trimEnd();
        const match = line.match(/^([A-Za-z][A-Za-z0-9 /&'()-]{0,60}):\s*(.*)$/);
        if (match && !/^https?:\/\//i.test(match[1])) {
            flush();
            current = { label: match[1].trim(), value: match[2] ?? '' };
            continue;
        }
        if (!current) {
            current = { label: '', value: line };
            continue;
        }
        current.value = current.value ? `${current.value}\n${line}` : line;
    }
    flush();

    return sections;
}

export function notesLookLabeled(notes: string | null | undefined): boolean {
    const sections = parseLabeledNotes(notes);
    if (sections.length < 2) return false;
    return sections.filter((section) => section.label).length >= 2;
}
