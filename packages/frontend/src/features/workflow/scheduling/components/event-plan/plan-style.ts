export const planPanelSx = {
    border: '1px solid rgba(148,163,184,0.16)',
    borderRadius: 2,
    bgcolor: 'rgba(15,18,28,0.72)',
    minWidth: 0,
} as const;

export const planFieldSx = {
    '& .MuiInputBase-input': { color: '#e2e8f0', fontSize: '0.85rem' },
    '& .MuiInputLabel-root': { color: '#94a3b8' },
    '& .MuiOutlinedInput-notchedOutline': { borderColor: 'rgba(148,163,184,0.28)' },
    '& .MuiOutlinedInput-root:hover .MuiOutlinedInput-notchedOutline': { borderColor: 'rgba(148,163,184,0.45)' },
    '& .MuiOutlinedInput-root.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: '#3b82f6' },
} as const;

export const planFocusSx = {
    '&:focus-visible': { outline: '2px solid #3b82f6', outlineOffset: 2 },
} as const;
