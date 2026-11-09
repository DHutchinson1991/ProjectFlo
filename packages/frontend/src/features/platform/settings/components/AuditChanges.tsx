import { Stack, Typography } from "@mui/material";

export interface AuditChange {
    id: number;
    action: string;
    timestamp: string;
    actor: string;
}

const VERBS: Record<string, string> = {
    "brand.updated": "updated the brand",
    "membership.invited": "sent an invite",
    "membership.added": "added a person to the brand",
    "membership.removed": "removed a person from the brand",
    "membership.updated": "updated a person",
    "membership.archived": "archived a person",
    "membership.restored": "restored a person",
    "brand_settings.created": "added a setting",
    "brand_settings.updated": "updated a setting",
    "brand_settings.deleted": "removed a setting",
    "meeting_settings.updated": "updated the meeting settings",
    "welcome_settings.updated": "updated the welcome page",
    "role.created": "created a role",
    "role.updated": "updated a role",
    "role.deleted": "deleted a role",
};

export function auditSentence(change: AuditChange): string {
    const verb = VERBS[change.action] ?? change.action.replace(/[._]/g, " ");
    const when = new Date(change.timestamp).toLocaleString("en-GB");
    return `${change.actor} ${verb} · ${when}`;
}

export function AuditChanges({ changes, empty }: { changes: AuditChange[]; empty: string }) {
    return (
        <Stack spacing={0.75} sx={{ mb: 3 }}>
            <Typography variant="subtitle2">Recent changes</Typography>
            {changes.length === 0 ? (
                <Typography variant="body2" color="text.secondary">{empty}</Typography>
            ) : (
                changes.map((change) => (
                    <Typography key={change.id} variant="body2" color="text.secondary">
                        {auditSentence(change)}
                    </Typography>
                ))
            )}
        </Stack>
    );
}
