'use client';

import React, { useState } from 'react';
import { Box, Button, Typography } from '@mui/material';
import { scheduleApi } from '@/features/workflow/scheduling/api';

export type CoverageOption = { key: string; label: string };

type CoverageChoicesProps = {
  owner: 'package' | 'project';
  level: 'activity' | 'moment';
  activityId: number;
  momentId?: number;
  options: CoverageOption[];
  activitySlots: string[];
  mode?: 'INHERIT' | 'CUSTOM';
  customSlots?: string[];
  onSaved: (patch: { coverage_slots?: string[]; coverage_mode?: 'INHERIT' | 'CUSTOM'; custom_coverage_slots?: string[] }) => void;
};

function toggle(slots: string[], key: string) {
  return slots.includes(key) ? slots.filter((slot) => slot !== key) : [...slots, key];
}

export function CoverageChoices({
  owner,
  level,
  activityId,
  momentId,
  options,
  activitySlots,
  mode = 'INHERIT',
  customSlots = [],
  onSaved,
}: CoverageChoicesProps) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [localSlots, setLocalSlots] = useState<string[] | null>(null);
  const [localMode, setLocalMode] = useState<'INHERIT' | 'CUSTOM' | null>(null);
  const sourceSlots = level === 'activity' ? activitySlots : (localMode ?? mode) === 'CUSTOM' ? customSlots : activitySlots;
  const selected = localSlots ?? sourceSlots;
  const selectedRef = React.useRef(selected);
  selectedRef.current = selected;
  const shownMode = localMode ?? mode;
  const saveTimer = React.useRef<number | null>(null);

  const queueSave = (slots: string[], persist: (next: string[]) => Promise<void>) => {
    selectedRef.current = slots;
    setLocalSlots(slots);
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      void persist(selectedRef.current);
    }, 250);
  };
  const shown = options.length > 0
    ? options
    : selected.map((key) => ({ key, label: key.replace('-', ' ') }));

  const saveActivity = async (slots: string[]) => {
    setSaving(true);
    setError(null);
    try {
      if (owner === 'project') await scheduleApi.projectActivities.setCoverage(activityId, slots);
      else await scheduleApi.packageActivities.setCoverage(activityId, slots);
      setLocalSlots(slots);
      onSaved({ coverage_slots: slots });
    } catch {
      setError('Could not save this activity coverage.');
    } finally {
      setSaving(false);
    }
  };

  const saveMoment = async (nextMode: 'INHERIT' | 'CUSTOM', slots: string[]) => {
    if (!momentId) return;
    setSaving(true);
    setError(null);
    try {
      if (owner === 'project') await scheduleApi.instanceMoments.setCoverage(momentId, nextMode, slots);
      else await scheduleApi.packageActivityMoments.setCoverage(momentId, nextMode, slots);
      setLocalMode(nextMode);
      setLocalSlots(nextMode === 'CUSTOM' ? slots : null);
      onSaved({
        coverage_mode: nextMode,
        custom_coverage_slots: nextMode === 'CUSTOM' ? slots : [],
      });
    } catch {
      setError('Could not save this moment coverage.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box sx={{ pt: 0.5 }}>
      <Typography sx={{ fontSize: '0.55rem', color: '#64748b', fontWeight: 600, mb: 0.5 }}>
        {level === 'activity' ? 'ACTIVITY COVERAGE' : shownMode === 'CUSTOM' ? 'CUSTOM COVERAGE' : 'INHERIT FROM ACTIVITY'}
      </Typography>
      {level === 'moment' && (
        <Box sx={{ display: 'flex', gap: 0.5, mb: 0.75 }}>
          <Button size="small" disabled={saving} onClick={() => saveMoment('INHERIT', [])} sx={{ textTransform: 'none', fontSize: '0.65rem', color: shownMode === 'INHERIT' ? '#e2e8f0' : '#64748b' }}>
            Inherit from Activity
          </Button>
          <Button size="small" disabled={saving} onClick={() => saveMoment('CUSTOM', customSlots)} sx={{ textTransform: 'none', fontSize: '0.65rem', color: shownMode === 'CUSTOM' ? '#e2e8f0' : '#64748b' }}>
            Custom Coverage
          </Button>
        </Box>
      )}
      {shown.length === 0 ? (
        <Typography sx={{ fontSize: '0.68rem', color: '#64748b' }}>
          Add cameras and microphones to this day first.
        </Typography>
      ) : (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
          {shown.map((option) => {
            const on = selected.includes(option.key);
            const locked = level === 'moment' && shownMode !== 'CUSTOM';
            return (
              <Button
                key={option.key}
                size="small"
                disabled={saving || locked}
                onClick={() => {
                  const next = toggle(selectedRef.current, option.key);
                  if (level === 'activity') queueSave(next, saveActivity);
                  else queueSave(next, (slots) => saveMoment('CUSTOM', slots));
                }}
                sx={{
                  textTransform: 'none',
                  fontSize: '0.65rem',
                  color: on ? '#e2e8f0' : '#64748b',
                  border: '1px solid',
                  borderColor: on ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.08)',
                }}
              >
                {option.label}
              </Button>
            );
          })}
        </Box>
      )}
      {level === 'moment' && shownMode === 'CUSTOM' && (
        <Button size="small" disabled={saving} onClick={() => saveMoment('INHERIT', [])} sx={{ textTransform: 'none', fontSize: '0.65rem', mt: 0.5, color: '#94a3b8' }}>
          Restore inherited coverage
        </Button>
      )}
      {!selected.some((slot) => slot.startsWith('camera-')) && selected.some((slot) => slot.startsWith('audio-')) && (
        <Typography sx={{ fontSize: '0.65rem', color: '#fbbf24', mt: 0.5 }}>
          No camera is covering this. The microphones stay as chosen, and no camera is assigned.
        </Typography>
      )}
      {error && <Typography sx={{ fontSize: '0.65rem', color: '#f87171', mt: 0.5 }}>{error}</Typography>}
    </Box>
  );
}

export function dayEquipmentItems(
  contents: { day_equipment?: Record<string, Array<{ slot_type?: string; track_number?: number; equipment?: { item_name?: string } }>> } | undefined,
  scheduleActiveDayId: number | null | undefined,
  packageEventDays: Array<{ id?: number; _joinId?: number; event_day_template_id?: number }> | undefined,
) {
  const map = contents?.day_equipment ?? {};
  const day = (packageEventDays ?? []).find((item) =>
    item.id === scheduleActiveDayId || item._joinId === scheduleActiveDayId || item.event_day_template_id === scheduleActiveDayId,
  ) ?? packageEventDays?.[0];
  const keys = [scheduleActiveDayId, day?.id, day?._joinId, day?.event_day_template_id]
    .filter((key): key is number => typeof key === 'number')
    .map(String);
  for (const key of keys) {
    if (map[key]?.length) return map[key];
  }
  const lists = Object.values(map).filter((items) => items.length > 0);
  return lists.length === 1 ? lists[0] : [];
}

export function coverageOptionsFromEquipment(items: Array<{ slot_type?: string; track_number?: number; equipment?: { item_name?: string } }>): CoverageOption[] {
  const cameras = items.filter((item) => item.slot_type === 'CAMERA');
  const audio = items.filter((item) => item.slot_type === 'AUDIO');
  const labelFor = (kind: 'Camera' | 'Audio', item: { track_number?: number; equipment?: { item_name?: string } }, index: number) => {
    const track = item.track_number || index + 1;
    const name = item.equipment?.item_name ? ` · ${item.equipment.item_name}` : '';
    return { key: `${kind === 'Camera' ? 'camera' : 'audio'}-${track}`, label: `${kind} ${track}${name}` };
  };
  return [
    ...cameras.map((item, index) => labelFor('Camera', item, index)),
    ...audio.map((item, index) => labelFor('Audio', item, index)),
  ];
}
