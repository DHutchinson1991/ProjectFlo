"use client";

import React from 'react';
import { Box, Button, MenuItem, Select, Typography } from '@mui/material';
import { scheduleApi } from '@/features/workflow/scheduling/api';
import { useOptionalFilmApi } from '@/features/content/films/components/FilmApiContext';
import { linkPresentationLabel, presentMomentLink } from '@projectflo/shared';
import { useContentBuilder } from '../../context/ContentBuilderContext';

type FilmUsage = {
  usageId: number;
  kind: 'moment' | 'beat' | 'audio';
  linkState: 'LINKED' | 'UNLINKED' | 'NEEDS_REVIEW';
  sceneName: string;
  treatment: string;
  filmName: string;
};

type Preview = {
  moment: { id: number; name: string; removed_at: string | null; coverage_mode: 'INHERIT' | 'CUSTOM'; custom_coverage_slots: string[] };
  activity: { id: number; name: string; coverage_slots: string[] } | null;
  section?: { id: number; name: string } | null;
  relinkTargets: Array<{ id: number; name: string }>;
  subjectActions: number;
  floorPlanCameras: number;
  floorPlanSubjects: number;
  films: FilmUsage[];
};

export const MomentConnectionPanel: React.FC = () => {
  const { currentMoment, currentScene, instanceOwnerType, readOnly } = useContentBuilder();
  const filmApi = useOptionalFilmApi();
  const explicitPackageMomentId = (currentMoment as { package_activity_moment_id?: number } | null)?.package_activity_moment_id ?? null;
  const beatSourceId = !instanceOwnerType && !explicitPackageMomentId
    ? (currentMoment as { source_moment_id?: number } | null)?.source_moment_id ?? null
    : null;
  const projectMomentId = (currentMoment as { project_activity_moment_id?: number } | null)?.project_activity_moment_id ?? null;
  const momentId = instanceOwnerType ? projectMomentId : (explicitPackageMomentId ?? beatSourceId);
  const isBeat = Boolean(beatSourceId);
  const [preview, setPreview] = React.useState<Preview | null>(null);
  const [relinkId, setRelinkId] = React.useState('');
  const [message, setMessage] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState<'schedule' | 'film' | null>(null);

  const load = React.useCallback(async () => {
    if (!momentId) {
      setPreview(null);
      return;
    }
    const next = instanceOwnerType
      ? await scheduleApi.instanceMoments.removalPreview(momentId)
      : await scheduleApi.packageActivityMoments.removalPreview(momentId);
    setPreview(next);
  }, [instanceOwnerType, momentId]);

  React.useEffect(() => {
    load().catch(() => setPreview(null));
  }, [load]);

  if (!momentId) {
    const legacySource = (currentMoment as { source_moment_id?: number } | null)?.source_moment_id;
    if (instanceOwnerType && legacySource) {
      return (
        <Box sx={{ px: 2, py: 1.25, borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
          <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)' }}>
            Legacy catalogue reference. This edit still points at the library moment. It is not linked to this wedding&apos;s scheduled moment.
          </Typography>
        </Box>
      );
    }
    return null;
  }

  if (!preview) {
    return null;
  }

  const removed = Boolean(preview.moment.removed_at);
  const sceneRecord = currentScene as { mode?: string; scene_template_type?: string; original_scene?: { mode?: string } } | null;
  const sceneMode = sceneRecord?.original_scene?.mode ?? sceneRecord?.mode ?? sceneRecord?.scene_template_type;
  const treatment = sceneMode === 'MONTAGE' ? 'Montage' : 'Real-time';
  const coverageLabel = preview.moment.coverage_mode === 'CUSTOM' ? 'Custom Coverage' : 'Inherit from Activity';
  const placeLabel = [preview.section?.name, preview.activity?.name || 'Activity'].filter(Boolean).join(' · ');
  const slots = preview.moment.coverage_mode === 'CUSTOM'
    ? preview.moment.custom_coverage_slots
    : preview.activity?.coverage_slots ?? [];

  const confirmRemove = async () => {
    if (instanceOwnerType) await scheduleApi.instanceMoments.remove(momentId);
    else await scheduleApi.packageActivityMoments.remove(momentId);
    setPending(null);
    setMessage('Removed from the schedule. The film edits are kept.');
    await load();
  };

  const restore = async () => {
    if (instanceOwnerType) await scheduleApi.instanceMoments.restore(momentId);
    else await scheduleApi.packageActivityMoments.restore(momentId);
    setMessage('Restored to the schedule.');
    await load();
  };

  const restoreCoverage = async () => {
    if (instanceOwnerType) await scheduleApi.instanceMoments.setCoverage(momentId, 'INHERIT');
    else await scheduleApi.packageActivityMoments.setCoverage(momentId, 'INHERIT');
    setMessage('This moment inherits the activity coverage again.');
    await load();
  };

  const relink = async () => {
    const target = Number(relinkId);
    if (!target || !currentMoment?.id) return;
    if (instanceOwnerType) await scheduleApi.instanceMoments.relinkFilmMoment(Number(currentMoment.id), target);
    else if (isBeat) await scheduleApi.packageActivityMoments.relinkFilmBeat(Number(currentMoment.id), target);
    else await scheduleApi.packageActivityMoments.relinkFilmMoment(Number(currentMoment.id), target);
    setMessage('Relinked.');
    await load();
  };

  const removeFromFilm = async () => {
    if (!currentMoment?.id || !filmApi) return;
    if (isBeat) await filmApi.beats.delete(Number(currentMoment.id));
    else await filmApi.moments.delete(Number(currentMoment.id));
    setPending(null);
    setMessage('Removed from this film.');
  };

  return (
    <Box sx={{ px: 2, py: 1.25, borderBottom: '1px solid rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.82)' }}>
      <Typography sx={{ fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.45)' }}>
        {placeLabel} · {treatment} · {coverageLabel}
      </Typography>
      <Typography sx={{ fontSize: 13, mt: 0.5 }}>
        {slots.length > 0 ? slots.join(', ') : 'No cameras or microphones selected'}
      </Typography>
      {preview.films.map((film) => {
        const presentation = presentMomentLink(film.linkState, removed);
        return (
          <Typography key={`${film.kind}-${film.usageId}`} sx={{ fontSize: 12, mt: 0.5 }}>
            {film.filmName} · {film.sceneName} · {film.treatment === 'MONTAGE' ? 'Montage' : 'Real-time'} · {linkPresentationLabel(presentation)}
          </Typography>
        );
      })}
      {!readOnly && pending === 'schedule' && (
        <Box sx={{ mt: 1, p: 1, border: '1px solid rgba(251,191,36,0.4)' }}>
          <Typography sx={{ fontSize: 12 }}>
            Remove {preview.moment.name} from the schedule? Films: {preview.films.map((film) => `${film.filmName} (${film.treatment === 'MONTAGE' ? 'Montage' : 'Real-time'})`).join(', ') || 'none'}. Subject actions: {preview.subjectActions}. Floor-plan cameras: {preview.floorPlanCameras}. Floor-plan people: {preview.floorPlanSubjects}. The film edits stay and are marked Needs review.
          </Typography>
          <Box sx={{ display: 'flex', gap: 1, mt: 0.75 }}>
            <Button size="small" color="warning" onClick={confirmRemove}>Confirm removal</Button>
            <Button size="small" onClick={() => setPending(null)}>Cancel</Button>
          </Box>
        </Box>
      )}
      {!readOnly && pending === 'film' && (
        <Box sx={{ mt: 1, p: 1, border: '1px solid rgba(255,255,255,0.16)' }}>
          <Typography sx={{ fontSize: 12 }}>
            Remove {preview.moment.name} from this film only? The schedule moment and other films stay.
          </Typography>
          <Box sx={{ display: 'flex', gap: 1, mt: 0.75 }}>
            <Button size="small" color="warning" onClick={removeFromFilm}>Confirm remove from this film</Button>
            <Button size="small" onClick={() => setPending(null)}>Cancel</Button>
          </Box>
        </Box>
      )}
      {!readOnly && (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 1 }}>
          <Button size="small" onClick={restoreCoverage}>Restore inherited coverage</Button>
          {removed ? (
            <Button size="small" onClick={restore}>Restore to schedule</Button>
          ) : (
            <Button size="small" color="warning" onClick={() => setPending('schedule')}>Remove from schedule</Button>
          )}
          <Select size="small" value={relinkId} displayEmpty onChange={(event) => setRelinkId(String(event.target.value))} sx={{ minWidth: 140, color: 'inherit' }}>
            <MenuItem value="">Relink to…</MenuItem>
            {preview.relinkTargets.map((target) => (
              <MenuItem key={target.id} value={String(target.id)}>{target.name}</MenuItem>
            ))}
          </Select>
          <Button size="small" disabled={!relinkId} onClick={relink}>Relink</Button>
          <Button size="small" onClick={() => setPending('film')}>Remove from this film</Button>
        </Box>
      )}
      {message && <Typography sx={{ fontSize: 12, mt: 0.75 }}>{message}</Typography>}
    </Box>
  );
};
