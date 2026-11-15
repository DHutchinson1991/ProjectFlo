'use client';

import React, { useState, useMemo, useCallback, useEffect } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Typography,
  Button,
  TextField,
  Box,
  CircularProgress,
  Stack,
  Chip,
  Alert,
  Stepper,
  Step,
  StepLabel,
} from '@mui/material';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import MovieIcon from '@mui/icons-material/Movie';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';

import { servicePackagesApi } from '@/features/catalog/packages/api';
import { instanceFilmsApi } from '@/features/content/films/api/instance-films.api';
import { filmsApi } from '@/features/content/films/api';
import { momentsApi } from '@/features/content/moments/api';
import { beatsApi } from '@/features/content/beats/api';
import { sceneAudioSourcesApi } from '@/features/content/scene-audio-sources/api';
import { crewSlotsApi, scheduleApi } from '@/features/workflow/scheduling/api';
import { useBrand } from '@/features/platform/brand';
import { FilmType } from '@/features/content/films/types';
import { MontageStyle } from '@/features/content/scenes/types';
import type { MontagePreset } from '@/features/content/films/types/montage-presets';
import type { FilmStructureTemplate, FilmStructureTemplateScene } from '@/features/content/films/types/film-structure-templates';
import { AudioSourceType, AudioTrackType } from '@/features/content/scenes/types/audio-sources';

import { FilmTypeStep } from './steps/FilmTypeStep';
import { MontagePresetStep } from './steps/MontagePresetStep';
import { ActivitySelectionStep } from './steps/ActivitySelectionStep';
import { StructureTemplateStep } from './steps/StructureTemplateStep';
import { SceneAssignmentStep } from './steps/SceneAssignmentStep';
import { AudioSourceStep } from './steps/AudioSourceStep';
import { DurationReviewStep } from './steps/DurationReviewStep';
import { SceneConfigStep } from './steps/SceneConfigStep';
import { buildDefaultSceneOrder, type SceneOrderEntry } from './steps/SceneOrderStep';

// ─── Types ───────────────────────────────────────────────────────────

export interface PackageActivityRecord {
  id: number;
  name: string;
  start_time?: string | null;
  end_time?: string | null;
  duration_minutes?: number | null;
  package_event_day_id: number;
  moments?: Array<{ id: number; name: string; duration_seconds?: number }>;
  package_event_day?: { event_day?: { name?: string } };
}

export interface CreatedFilmResult {
  filmId: number;
  filmName: string;
  packageFilmId: number;
  scenesCreated: number;
  momentsPopulated: number;
  activityIds: number[];
  backgroundScenePrepStarted: number;
  backgroundScenePrepMode: 'async';
}

export interface InstanceOwner {
  type: 'project' | 'inquiry';
  id: number;
}

/** Per-scene assignment: which activities/moments provide footage */
export interface SceneSourceAssignment {
  sceneIndex: number;
  activityIds: number[];
  /** Specific moment IDs cherry-picked per activity */
  momentIdsByActivity: Record<number, number[]>;
}

/** Per-scene audio source config */
export interface SceneAudioConfig {
  sceneIndex: number;
  sourceType: 'ACTIVITY' | 'MOMENT' | 'SCENE' | null;
  sourceActivityId?: number;
  sourceMomentId?: number;
  trackType: 'SPEECH' | 'AMBIENT' | 'MUSIC';
  notes?: string;
}

/** Scene duration override from the review step */
export interface SceneDurationOverride {
  sceneIndex: number;
  durationSeconds: number;
}

/** Per-activity scene config for FEATURE films */
export interface ActivitySceneConfig {
  mode: 'REALTIME' | 'MONTAGE';
  montageDurationSeconds?: number;
  montageStyle?: MontageStyle;
  montageBpm?: number;
}

export interface FilmCreationProgress {
  step: string;
  label: string;
  current: number;
  total: number;
}

interface FilmCreationWizardProps {
  open: boolean;
  onClose: () => void;
  packageId: number | null;
  activities: PackageActivityRecord[];
  packageName?: string;
  onFilmCreated: (result: CreatedFilmResult) => void;
  onCreationProgress?: (progress: FilmCreationProgress) => void;
  instanceOwner?: InstanceOwner;
  externalCrewSlots?: Record<string, unknown>[];
}

// ─── Wizard Steps Config ─────────────────────────────────────────────

type WizardStepId =
  | 'film-type'
  | 'preset'
  | 'activities'
  | 'scene-config'
  | 'structure'
  | 'scene-assignment'
  | 'audio'
  | 'duration-review'
  | 'name';

interface StepConfig {
  id: WizardStepId;
  label: string;
  appliesTo: (filmType: FilmType) => boolean;
}

const ALL_STEPS: StepConfig[] = [
  { id: 'film-type', label: 'Film Type', appliesTo: () => true },
  { id: 'preset', label: 'Preset', appliesTo: (t) => t === FilmType.MONTAGE },
  { id: 'activities', label: 'Activities', appliesTo: () => true },
  { id: 'scene-config', label: 'Scene Config', appliesTo: (t) => t === FilmType.FEATURE },
  { id: 'structure', label: 'Structure', appliesTo: (t) => t === FilmType.MONTAGE },
  { id: 'scene-assignment', label: 'Scene Assignment', appliesTo: (t) => t === FilmType.MONTAGE },
  { id: 'audio', label: 'Audio Sources', appliesTo: (t) => t === FilmType.MONTAGE },
  { id: 'duration-review', label: 'Review', appliesTo: (t) => t === FilmType.MONTAGE },
  { id: 'name', label: 'Name', appliesTo: () => true },
];

function buildDefaultFilmName(params: {
  filmType: FilmType;
  packageName?: string;
  selectedPreset?: MontagePreset | null;
  activities: PackageActivityRecord[];
  selectedActivityIds: Set<number>;
}): string {
  const { filmType, packageName, selectedPreset, activities, selectedActivityIds } = params;

  if (filmType === FilmType.ACTIVITY) {
    const activity = activities.find((a) => selectedActivityIds.has(a.id));
    const activityPart = activity ? `${activity.name} Film` : 'Activity Film';
    return packageName ? `${activityPart}, ${packageName}` : activityPart;
  }

  const typeLabel =
    filmType === FilmType.FEATURE ? 'Feature Film' : 'Montage Film';

  if (selectedPreset?.name) {
    return `${packageName || 'Package'} — ${selectedPreset.name}`;
  }

  return packageName ? `${packageName} ${typeLabel}` : typeLabel;
}

// ─── Component ───────────────────────────────────────────────────────

export function FilmCreationWizard({
  open,
  onClose,
  packageId,
  activities,
  packageName,
  onFilmCreated,
  onCreationProgress,
  instanceOwner,
  externalCrewSlots,
}: FilmCreationWizardProps) {
  const { currentBrand } = useBrand();

  // ─── Wizard State ──────────────────────────────────────────────────
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [filmType, setFilmType] = useState<FilmType>(FilmType.FEATURE);
  const [filmName, setFilmName] = useState('');
  const [selectedPreset, setSelectedPreset] = useState<MontagePreset | null>(null);
  const [selectedActivityIds, setSelectedActivityIds] = useState<Set<number>>(new Set());
  const [selectedTemplate, setSelectedTemplate] = useState<FilmStructureTemplate | null>(null);
  const [sceneConfigs, setSceneConfigs] = useState<Record<number, ActivitySceneConfig>>({});
  const [sceneAssignments, setSceneAssignments] = useState<SceneSourceAssignment[]>([]);
  const [audioConfigs, setAudioConfigs] = useState<SceneAudioConfig[]>([]);
  const [durationOverrides, setDurationOverrides] = useState<SceneDurationOverride[]>([]);
  const [combineMontage, setCombineMontage] = useState(true);
  const [combinedMontageStyle, setCombinedMontageStyle] = useState<MontageStyle>(MontageStyle.HIGHLIGHTS);
  const [combinedMontageDuration, setCombinedMontageDuration] = useState<number>(120);
  const [sceneOrder, setSceneOrder] = useState<SceneOrderEntry[]>([]);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CreatedFilmResult | null>(null);

  // Debug wizard initialization
  // ─── Derived Steps ─────────────────────────────────────────────────

  const visibleSteps = useMemo(
    () => ALL_STEPS.filter(s => s.appliesTo(filmType)),
    [filmType],
  );

  const currentStep = visibleSteps[activeStepIndex];

  // ─── Navigation ────────────────────────────────────────────────────

  const canGoNext = useMemo(() => {
    if (!currentStep) return false;
    const result = (() => {
      switch (currentStep.id) {
        case 'film-type':
          return true;
        case 'preset':
          return selectedPreset !== null;
        case 'activities':
          const isActivityMode = filmType === FilmType.ACTIVITY;
          if (isActivityMode) return selectedActivityIds.size === 1;
          return selectedActivityIds.size > 0;
        case 'scene-config':
          return selectedActivityIds.size > 0;
        case 'structure':
          return selectedTemplate !== null;
        case 'scene-assignment':
          return true; // optional assignments
        case 'audio':
          return true; // optional audio
        case 'duration-review':
          return true;
        case 'name':
          return true;
        default:
          return false;
      }
    })();
    return result;
  }, [currentStep, selectedPreset, selectedActivityIds, filmType, selectedTemplate]);

  const isLastStep = activeStepIndex === visibleSteps.length - 1;

  const handleNext = useCallback(() => {
    // Initialize scene configs for all selected activities when entering scene-config step
    if (currentStep?.id === 'activities' && filmType === FilmType.FEATURE) {
      const newConfigs = { ...sceneConfigs };
      for (const actId of selectedActivityIds) {
        if (!newConfigs[actId]) {
          newConfigs[actId] = {
            mode: 'REALTIME',
            montageDurationSeconds: 60,
            montageStyle: MontageStyle.HIGHLIGHTS,
            montageBpm: undefined,
          };
        }
      }
      setSceneConfigs(newConfigs);
    }
    
    if (isLastStep) {
      handleCreate();
    } else {
      setActiveStepIndex(prev => Math.min(prev + 1, visibleSteps.length - 1));
    }
  }, [isLastStep, visibleSteps.length, activeStepIndex, selectedActivityIds, currentBrand, currentStep, filmType, sceneConfigs, sceneOrder]);

  const handleBack = useCallback(() => {
    setActiveStepIndex(prev => Math.max(prev - 1, 0));
  }, []);

  // Auto-populate film name when reaching the name step
  useEffect(() => {
    if (currentStep?.id !== 'name') return;
    if (filmName.trim()) return; // don't overwrite if user already typed something

    setFilmName(buildDefaultFilmName({
      filmType,
      packageName,
      selectedPreset,
      activities,
      selectedActivityIds,
    }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStep?.id]);

  // When film type changes, reset dependent state and jump to step 0
  const handleFilmTypeChange = useCallback((newType: FilmType) => {
    setFilmType(newType);
    setSelectedPreset(null);
    setSelectedTemplate(null);
    setSceneConfigs({});
    setSceneAssignments([]);
    setAudioConfigs([]);
    setDurationOverrides([]);
    setCombineMontage(true);
    setCombinedMontageStyle(MontageStyle.HIGHLIGHTS);
    setCombinedMontageDuration(120);
    setSceneOrder([]);
    setFilmName(''); // clear so auto-populate re-runs when reaching the name step
    // Activities carry over across type changes
  }, []);

  // ─── Scenes from template (for assignment/audio/review steps) ─────

  const templateScenes: FilmStructureTemplateScene[] = useMemo(
    () => (selectedTemplate?.scenes ?? []).sort((a, b) => a.order_index - b.order_index),
    [selectedTemplate],
  );

  // ─── Create Film ──────────────────────────────────────────────────

  const handleCreate = async () => {
    if (!currentBrand?.id) {
      setError('Brand context is not available. Please refresh the page or select a brand.');
      return;
    }
    
    if (selectedActivityIds.size === 0) {
      setError('No activities selected. Please select at least one activity.');
      return;
    }

    setIsCreating(true);
    setError(null);

    if (!instanceOwner && packageId) {
      try {
        onCreationProgress?.({ step: 'Creating content...', label: 'Creating content...', current: 1, total: 1 });
        const createdResult = await scheduleApi.packageFilms.createContent(packageId, {
          film_type: filmType,
          film_name: filmName.trim() || buildDefaultFilmName({
            filmType,
            packageName,
            selectedPreset,
            activities,
            selectedActivityIds,
          }),
          montage_preset_id: selectedPreset?.id,
          selected_activity_ids: Array.from(selectedActivityIds),
          structure_template_id: selectedTemplate?.id,
          scene_configs: Object.entries(sceneConfigs).map(([activityId, config]) => ({
            activity_id: Number(activityId),
            mode: config.mode,
            montage_duration_seconds: config.montageDurationSeconds,
            montage_style: config.montageStyle,
            montage_bpm: config.montageBpm,
          })),
          scene_assignments: sceneAssignments.map((assignment) => ({
            scene_index: assignment.sceneIndex,
            activity_ids: assignment.activityIds,
            moment_ids_by_activity: Object.entries(assignment.momentIdsByActivity).map(([activityId, momentIds]) => ({
              activity_id: Number(activityId),
              moment_ids: momentIds,
            })),
          })),
          audio_configs: audioConfigs.map((config) => ({
            scene_index: config.sceneIndex,
            source_type: config.sourceType,
            source_activity_id: config.sourceActivityId,
            source_moment_id: config.sourceMomentId,
            track_type: config.trackType,
            notes: config.notes,
          })),
          duration_overrides: durationOverrides.map((override) => ({
            scene_index: override.sceneIndex,
            duration_seconds: override.durationSeconds,
          })),
          combine_montage: combineMontage,
          combined_montage_style: combinedMontageStyle,
          combined_montage_duration: combinedMontageDuration,
          scene_order: sceneOrder.map((entry) => ({
            id: entry.id,
            label: entry.label,
            mode: entry.mode,
            activity_ids: entry.activityIds,
            style: entry.style,
            is_combined: entry.isCombined,
          })),
        });
        setResult(createdResult);
        onFilmCreated(createdResult);
        return;
      } catch (err) {
        console.error('Failed to create package content:', err);
        setError(err instanceof Error ? err.message : 'Failed to create content. Please try again.');
        return;
      } finally {
        setIsCreating(false);
      }
    }

    // Total steps: create film(1) + link(1) + scenes(N) + clone?(1)
    const selectedActivities0 = [...activities].filter(a => selectedActivityIds.has(a.id));
    const totalProgressSteps = 2 + selectedActivities0.length + (instanceOwner ? 1 : 0);
    let progressStep = 0;
    const emit = (label: string) => {
      progressStep++;
      onCreationProgress?.({ step: label, label, current: progressStep, total: totalProgressSteps });
    };

    try {
      const name = filmName.trim() || buildDefaultFilmName({
        filmType,
        packageName,
        selectedPreset,
        activities,
        selectedActivityIds,
      });

      // Count cameras + audio from equipment (reuse existing logic)
      let numCameras = 0;
      let numAudio = 0;
      try {
        const seenCameraIds = new Set<number>();
        const seenAudioIds = new Set<number>();
        const crewSlots = externalCrewSlots ?? (packageId ? await crewSlotsApi.packageDay.getAll(packageId) : []);
        ((crewSlots as Record<string, unknown>[]) || []).forEach((op) => {
          ((op.equipment as Record<string, unknown>[]) || []).forEach((eq: Record<string, unknown>) => {
            const eqInner = eq.equipment as Record<string, unknown> | undefined;
            const cat = ((eqInner?.category as string) || '').toUpperCase();
            const eqId = (eq.equipment_id ?? eqInner?.id) as number | undefined;
            if (cat === 'CAMERA' && eqId && !seenCameraIds.has(eqId)) { seenCameraIds.add(eqId); numCameras++; }
            else if (cat === 'AUDIO' && eqId && !seenAudioIds.has(eqId)) { seenAudioIds.add(eqId); numAudio++; }
          });
        });
        if (packageId) {
          try {
            const pkgData = await servicePackagesApi.getById(packageId);
            const dayEquipMap = ((pkgData?.contents as Record<string, unknown>)?.day_equipment || {}) as Record<string, unknown[]>;
            Object.values(dayEquipMap).forEach((items) => {
              (items || []).forEach((item: unknown) => {
                const rec = item as Record<string, unknown>;
                const eqId = rec.equipment_id as number | undefined;
                if (rec.slot_type === 'CAMERA' && eqId && !seenCameraIds.has(eqId)) { seenCameraIds.add(eqId); numCameras++; }
                else if (rec.slot_type === 'AUDIO' && eqId && !seenAudioIds.has(eqId)) { seenAudioIds.add(eqId); numAudio++; }
              });
            });
          } catch { /* skip day_equipment count */ }
        }
      } catch (err) {
        console.warn('Could not count equipment:', err);
      }

      // 1. Create the film
      emit('Creating film...');
      const newFilm = await filmsApi.films.create({
        name,
        brand_id: currentBrand.id,
        film_type: filmType,
        montage_preset_id: selectedPreset?.id,
        target_duration_min: selectedPreset?.min_duration_seconds,
        target_duration_max: selectedPreset?.max_duration_seconds,
        num_cameras: numCameras,
        num_audio: numAudio,
      });

      // 2. Link film to owner (package / project / inquiry)
      emit('Linking film...');
      let ownerFilmId: number;
      if (instanceOwner) {
        const linkApi = instanceOwner.type === 'project'
          ? scheduleApi.projectFilms
          : scheduleApi.inquiryFilms;
        const linked = await linkApi.create(instanceOwner.id, {
          film_id: newFilm.id,
          order_index: 0,
        });
        ownerFilmId = (linked as { id: number }).id;
      } else {
        const packageFilm = await scheduleApi.packageFilms.create(packageId!, {
          film_id: newFilm.id,
          order_index: 0,
        });
        ownerFilmId = (packageFilm as { id: number }).id;
      }

      // 3. Create scenes
      emit('Creating scenes & moments...');
      const selectedActivities = [...activities]
        .filter(a => selectedActivityIds.has(a.id))
        .sort((a, b) => {
          if (a.package_event_day_id !== b.package_event_day_id) return a.package_event_day_id - b.package_event_day_id;
          if (a.start_time && b.start_time) return a.start_time.localeCompare(b.start_time);
          return a.name.localeCompare(b.name);
        });

      let totalMomentsPopulated = 0;
      let scenesCreated = 0;

      const upsertScene = instanceOwner
        ? (instanceOwner.type === 'project'
          ? scheduleApi.projectFilms.upsertSceneSchedule
          : scheduleApi.inquiryFilms.upsertSceneSchedule)
        : scheduleApi.packageFilms.upsertSceneSchedule;
      const shouldCreateMomentsManually = Boolean(instanceOwner);
      const activityFkField = instanceOwner ? 'project_activity_id' : 'package_activity_id';

      if (filmType === FilmType.MONTAGE && templateScenes.length > 0) {
        // MONTAGE: create scenes from template, with source assignments
        for (let i = 0; i < templateScenes.length; i++) {
          const tplScene = templateScenes[i];
          const override = durationOverrides.find(d => d.sceneIndex === i);
          const duration = override?.durationSeconds ?? tplScene.suggested_duration_seconds ?? undefined;

          const scene = await filmsApi.localScenes.create(newFilm.id, {
            name: tplScene.name,
            order_index: i,
            mode: tplScene.mode as 'MOMENTS' | 'MONTAGE',
            duration_seconds: duration,
          });

          // Create beats from scene assignments (source references)
          const assignment = sceneAssignments.find(a => a.sceneIndex === i);
          if (assignment) {
            let beatIndex = 0;
            for (const actId of assignment.activityIds) {
              const momentIds = assignment.momentIdsByActivity[actId] || [];
              const activity = activities.find(a => a.id === actId);
              if (momentIds.length > 0) {
                // Cherry-picked moments — one beat per moment
                for (const momId of momentIds) {
                  const moment = activity?.moments?.find(m => m.id === momId);
                  await beatsApi.create(scene.id, {
                    name: moment?.name || `Beat ${beatIndex + 1}`,
                    duration_seconds: moment?.duration_seconds || 10,
                    order_index: beatIndex,
                    source_activity_id: actId,
                    source_moment_id: momId,
                  });
                  beatIndex++;
                }
              } else {
                // Entire activity as single beat
                await beatsApi.create(scene.id, {
                  name: activity?.name || `Beat ${beatIndex + 1}`,
                  duration_seconds: 30,
                  order_index: beatIndex,
                  source_activity_id: actId,
                });
                beatIndex++;
              }
            }
          }

          // Create audio sources if configured
          const audioConfig = audioConfigs.find(a => a.sceneIndex === i);
          if (audioConfig && audioConfig.sourceType) {
            await sceneAudioSourcesApi.create(scene.id, {
              source_type: audioConfig.sourceType as AudioSourceType,
              source_activity_id: audioConfig.sourceActivityId,
              source_moment_id: audioConfig.sourceMomentId,
              track_type: audioConfig.trackType as AudioTrackType,
              order_index: 0,
              notes: audioConfig.notes,
            });
          }

          scenesCreated++;
        }
      } else if (filmType === FilmType.FEATURE) {
        // FEATURE: create scenes in user-defined order from the Scene Order step
        const montageActivities = selectedActivities.filter(a =>
          (sceneConfigs[a.id] ?? { mode: 'REALTIME' as const }).mode === 'MONTAGE'
        );
        const activityMap = new Map(selectedActivities.map(a => [a.id, a]));

        // Helper: 2-pass proportional scaling for montage moments
        const scaleMoments = (
          sourceMoments: Array<{ name: string; duration_seconds?: number; activityId: number; momentId?: number }>,
          targetDuration: number,
        ) => {
          const MIN_DURATION = 3;
          if (sourceMoments.length === 0) return [];

          const totalOriginal = sourceMoments.reduce((s, m) => s + (m.duration_seconds || 60), 0);
          const rawDurations = sourceMoments.map(m => ((m.duration_seconds || 60) / totalOriginal) * targetDuration);

          // Pass 2: enforce minimum, redistribute deficit
          const finalDurations = [...rawDurations];
          let deficit = 0;
          const aboveMinIndices: number[] = [];
          for (let j = 0; j < finalDurations.length; j++) {
            if (finalDurations[j] < MIN_DURATION) {
              deficit += MIN_DURATION - finalDurations[j];
              finalDurations[j] = MIN_DURATION;
            } else {
              aboveMinIndices.push(j);
            }
          }
          if (deficit > 0 && aboveMinIndices.length > 0) {
            const aboveMinTotal = aboveMinIndices.reduce((s, idx) => s + finalDurations[idx], 0);
            for (const idx of aboveMinIndices) {
              finalDurations[idx] -= (finalDurations[idx] / aboveMinTotal) * deficit;
              if (finalDurations[idx] < MIN_DURATION) finalDurations[idx] = MIN_DURATION;
            }
          }

          // Round and fix last
          const rounded = finalDurations.map(d => Math.max(MIN_DURATION, Math.round(d)));
          const roundedSum = rounded.reduce((s, d) => s + d, 0);
          const diff = targetDuration - roundedSum;
          if (diff !== 0 && rounded.length > 0) {
            rounded[rounded.length - 1] = Math.max(MIN_DURATION, rounded[rounded.length - 1] + diff);
          }

          // Overflow: drop from end
          const result = sourceMoments.map((m, idx) => ({
            name: m.name,
            duration: rounded[idx],
            order_index: idx,
            activityId: m.activityId,
            momentId: m.momentId,
          }));
          let total = result.reduce((s, m) => s + m.duration, 0);
          while (total > targetDuration && result.length > 1) {
            result.pop();
            total = result.reduce((s, m) => s + m.duration, 0);
            if (result.length > 0) {
              const remaining = targetDuration - result.slice(0, -1).reduce((s, m) => s + m.duration, 0);
              result[result.length - 1].duration = Math.max(MIN_DURATION, remaining);
            }
          }
          return result;
        };

        // Iterate scene order entries (user-defined order from Scene Order step).
        // Guard: if sceneOrder is empty (stale closure), derive it on the fly.
        const effectiveSceneOrder = sceneOrder.length > 0
          ? sceneOrder
          : buildDefaultSceneOrder(
              activities, selectedActivityIds, sceneConfigs,
              combineMontage, combinedMontageStyle, combinedMontageDuration,
            );
        for (let sceneIndex = 0; sceneIndex < effectiveSceneOrder.length; sceneIndex++) {
          const entry = effectiveSceneOrder[sceneIndex];

          if (entry.isCombined) {
            // Combined montage scene
            const scene = await filmsApi.localScenes.create(newFilm.id, {
              name: entry.label,
              order_index: sceneIndex,
              mode: 'MONTAGE',
              duration_seconds: combinedMontageDuration,
              montage_style: combinedMontageStyle,
              montage_bpm: combinedMontageStyle === MontageStyle.RHYTHMIC ? 120 : undefined,
            });

            await upsertScene(ownerFilmId, {
              scene_id: scene.id,
              [activityFkField]: null as unknown as number,
              order_index: sceneIndex,
            });

            // Gather all source moments across montage activities
            const allSourceMoments: Array<{ name: string; duration_seconds?: number; activityId: number; momentId?: number }> = [];
            for (const actId of entry.activityIds) {
              const ma = activityMap.get(actId);
              if (!ma) continue;
              const actMoments = ma.moments || [];
              if (actMoments.length > 0) {
                for (const m of actMoments) {
                  allSourceMoments.push({ name: m.name, duration_seconds: m.duration_seconds, activityId: ma.id, momentId: m.id });
                }
              } else {
                allSourceMoments.push({ name: ma.name, activityId: ma.id });
              }
            }

            const scaled = scaleMoments(allSourceMoments, combinedMontageDuration);
            for (const moment of scaled) {
              await momentsApi.create(scene.id, {
                name: moment.name,
                duration: moment.duration,
                order_index: moment.order_index,
                source_activity_id: moment.activityId,
                package_activity_moment_id: instanceOwner ? undefined : moment.momentId,
              });
            }
            totalMomentsPopulated += scaled.length;
            scenesCreated++;
          } else if (entry.mode === 'REALTIME') {
            // Individual realtime scene
            const activity = activityMap.get(entry.activityIds[0]);
            if (!activity) continue;
            const durationSec = activity.duration_minutes ? activity.duration_minutes * 60 : undefined;

            const scene = await filmsApi.localScenes.create(newFilm.id, {
              name: activity.name,
              order_index: sceneIndex,
              mode: 'MOMENTS',
              duration_seconds: durationSec,
            });

            await upsertScene(ownerFilmId, {
              scene_id: scene.id,
              [activityFkField]: activity.id,
              order_index: sceneIndex,
              scheduled_start_time: activity.start_time || undefined,
              scheduled_duration_minutes: activity.duration_minutes || undefined,
            });

            if (shouldCreateMomentsManually || !instanceOwner) {
              for (const [momentIndex, moment] of (activity.moments || []).entries()) {
                await momentsApi.create(scene.id, {
                  name: moment.name,
                  duration: moment.duration_seconds || 60,
                  order_index: momentIndex,
                  source_activity_id: activity.id,
                  package_activity_moment_id: instanceOwner ? undefined : moment.id,
                });
              }
            }
            totalMomentsPopulated += activity.moments?.length || 0;
            scenesCreated++;
          } else {
            // Individual montage scene
            const activity = activityMap.get(entry.activityIds[0]);
            if (!activity) continue;
            const config = sceneConfigs[activity.id] ?? { mode: 'MONTAGE' as const };
            const targetDuration = config.montageDurationSeconds ?? 60;

            const scene = await filmsApi.localScenes.create(newFilm.id, {
              name: activity.name,
              order_index: sceneIndex,
              mode: 'MONTAGE',
              duration_seconds: targetDuration,
              montage_style: config.montageStyle ?? MontageStyle.HIGHLIGHTS,
              montage_bpm: config.montageStyle === MontageStyle.RHYTHMIC ? 120 : config.montageBpm,
            });

            await upsertScene(ownerFilmId, {
              scene_id: scene.id,
              [activityFkField]: activity.id,
              order_index: sceneIndex,
              scheduled_start_time: activity.start_time || undefined,
              scheduled_duration_minutes: activity.duration_minutes || undefined,
            });

            const actMoments = activity.moments || [];
            const sourceMoments = actMoments.length > 0
              ? actMoments.map(m => ({ name: m.name, duration_seconds: m.duration_seconds, activityId: activity.id, momentId: m.id }))
              : [{ name: activity.name, activityId: activity.id }];

            const scaled = scaleMoments(sourceMoments, targetDuration);
            for (const moment of scaled) {
              await momentsApi.create(scene.id, {
                name: moment.name,
                duration: moment.duration,
                order_index: moment.order_index,
                source_activity_id: moment.activityId,
                package_activity_moment_id: instanceOwner ? undefined : moment.momentId,
              });
            }
            totalMomentsPopulated += scaled.length;
            scenesCreated++;
          }
        }
      } else {
        // ACTIVITY: one scene per selected activity with moments (existing behavior)
        for (let i = 0; i < selectedActivities.length; i++) {
          const activity = selectedActivities[i];

          const scene = await filmsApi.localScenes.create(newFilm.id, {
            name: activity.name,
            order_index: i,
            mode: 'MOMENTS',
            duration_seconds: activity.duration_minutes ? activity.duration_minutes * 60 : undefined,
          });

          await upsertScene(ownerFilmId, {
            scene_id: scene.id,
            [activityFkField]: activity.id,
            order_index: i,
            scheduled_start_time: activity.start_time || undefined,
            scheduled_duration_minutes: activity.duration_minutes || undefined,
          });

          if (shouldCreateMomentsManually || !instanceOwner) {
            for (const [momentIndex, moment] of (activity.moments || []).entries()) {
              await momentsApi.create(scene.id, {
                name: moment.name,
                duration: moment.duration_seconds || 60,
                order_index: momentIndex,
                source_activity_id: activity.id,
                package_activity_moment_id: instanceOwner ? undefined : moment.id,
              });
            }
          }

          totalMomentsPopulated += activity.moments?.length || 0;
          scenesCreated++;
        }
      }

      if (instanceOwner) {
        emit('Cloning to instance...');
        await instanceFilmsApi.cloneFromLibrary(ownerFilmId);
      }

      const createdResult: CreatedFilmResult = {
        filmId: newFilm.id,
        filmName: name,
        packageFilmId: ownerFilmId,
        scenesCreated,
        momentsPopulated: totalMomentsPopulated,
        activityIds: selectedActivities.map(a => a.id),
        backgroundScenePrepStarted: 0,
        backgroundScenePrepMode: 'async',
      };

      setResult(createdResult);
      onFilmCreated(createdResult);
    } catch (err) {
      console.error('Failed to create film:', err);
      setError(err instanceof Error ? err.message : 'Failed to create film. Please try again.');
    } finally {
      setIsCreating(false);
    }
  };

  // ─── Reset & Close ─────────────────────────────────────────────────

  const handleClose = () => {
    setActiveStepIndex(0);
    setFilmType(FilmType.FEATURE);
    setFilmName('');
    setSelectedPreset(null);
    setSelectedActivityIds(new Set());
    setSelectedTemplate(null);
    setSceneConfigs({});
    setSceneAssignments([]);
    setAudioConfigs([]);
    setDurationOverrides([]);
    setCombineMontage(true);
    setCombinedMontageStyle(MontageStyle.HIGHLIGHTS);
    setCombinedMontageDuration(120);
    setError(null);
    setResult(null);
    setIsCreating(false);
    onClose();
  };

  // ─── Render Step Content ───────────────────────────────────────────

  const renderStep = () => {
    if (!currentStep) return null;
    switch (currentStep.id) {
      case 'film-type':
        return (
          <FilmTypeStep
            filmType={filmType}
            onFilmTypeChange={handleFilmTypeChange}
            disabled={isCreating}
          />
        );
      case 'preset':
        return (
          <MontagePresetStep
            brandId={currentBrand?.id}
            selectedPreset={selectedPreset}
            onSelectPreset={setSelectedPreset}
            disabled={isCreating}
          />
        );
      case 'activities':
        return (
          <ActivitySelectionStep
            activities={activities}
            selectedActivityIds={selectedActivityIds}
            filmType={filmType}
            onToggleActivity={(id: number) => {
              setSelectedActivityIds(prev => {
                const next = new Set(prev);
                if (filmType === FilmType.ACTIVITY) {
                  // ACTIVITY: single select
                  if (next.has(id)) { next.delete(id); } else { next.clear(); next.add(id); }
                } else {
                  if (next.has(id)) { next.delete(id); } else { next.add(id); }
                }
                return next;
              });
            }}
            onToggleAll={() => {
              if (filmType === FilmType.ACTIVITY) return;
              if (selectedActivityIds.size === activities.length) {
                setSelectedActivityIds(new Set());
              } else {
                setSelectedActivityIds(new Set(activities.map(a => a.id)));
              }
            }}
            disabled={isCreating}
          />
        );
      case 'scene-config':
        return (
          <SceneConfigStep
            activities={activities}
            selectedActivityIds={selectedActivityIds}
            sceneConfigs={sceneConfigs}
            onSceneConfigsChange={setSceneConfigs}
            combineMontage={combineMontage}
            combinedMontageStyle={combinedMontageStyle}
            combinedMontageDuration={combinedMontageDuration}
            onCombineMontageChange={setCombineMontage}
            onCombinedStyleChange={setCombinedMontageStyle}
            onCombinedDurationChange={setCombinedMontageDuration}
            sceneOrder={sceneOrder}
            onSceneOrderChange={setSceneOrder}
            disabled={isCreating}
          />
        );
      case 'structure':
        return (
          <StructureTemplateStep
            brandId={currentBrand?.id}
            filmType={filmType}
            selectedTemplate={selectedTemplate}
            onSelectTemplate={setSelectedTemplate}
            disabled={isCreating}
          />
        );
      case 'scene-assignment':
        return (
          <SceneAssignmentStep
            templateScenes={templateScenes}
            activities={activities.filter(a => selectedActivityIds.has(a.id))}
            assignments={sceneAssignments}
            onAssignmentsChange={setSceneAssignments}
            disabled={isCreating}
          />
        );
      case 'audio':
        return (
          <AudioSourceStep
            templateScenes={templateScenes}
            activities={activities.filter(a => selectedActivityIds.has(a.id))}
            audioConfigs={audioConfigs}
            onAudioConfigsChange={setAudioConfigs}
            disabled={isCreating}
          />
        );
      case 'duration-review':
        return (
          <DurationReviewStep
            templateScenes={templateScenes}
            selectedPreset={selectedPreset}
            durationOverrides={durationOverrides}
            onDurationOverridesChange={setDurationOverrides}
          />
        );
      case 'name':
        return (
          <Box>
            <Typography
              variant="caption"
              sx={{ color: '#64748b', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: '0.65rem', mb: 0.5, display: 'block' }}
            >
              Film Name
            </Typography>
            <TextField
              size="small"
              fullWidth
              autoFocus
              value={filmName}
              onChange={(e) => setFilmName(e.target.value)}
              placeholder={`${packageName || 'Package'} Film`}
              disabled={isCreating}
              sx={{
                '& .MuiOutlinedInput-root': {
                  bgcolor: 'rgba(255,255,255,0.03)',
                  '& fieldset': { borderColor: 'rgba(52, 58, 68, 0.4)' },
                  '&:hover fieldset': { borderColor: 'rgba(100, 140, 255, 0.3)' },
                  '&.Mui-focused fieldset': { borderColor: '#648CFF' },
                },
                '& .MuiInputBase-input': { color: '#f1f5f9', fontSize: '0.85rem' },
                '& .MuiInputBase-input::placeholder': { color: '#475569' },
              }}
            />
          </Box>
        );
      default:
        return null;
    }
  };

  // ─── Render ────────────────────────────────────────────────────────

  return (
    <Dialog
      open={open}
      onClose={isCreating ? undefined : handleClose}
      maxWidth="md"
      fullWidth
      PaperProps={{
        sx: {
          background: 'rgba(16, 18, 22, 0.95)',
          border: '1px solid rgba(52, 58, 68, 0.4)',
          borderRadius: 3,
          backdropFilter: 'blur(20px)',
          minHeight: 520,
        },
      }}
    >
      <DialogTitle sx={{ pb: 1 }} component="div">
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <AutoAwesomeIcon sx={{ fontSize: 20, color: '#a78bfa' }} />
          <Box>
            <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#f1f5f9' }}>
              Create Film
            </Typography>
            <Typography variant="caption" component="span" sx={{ color: '#64748b', display: 'block' }}>
              {result ? 'Film created successfully' : `Step ${activeStepIndex + 1} of ${visibleSteps.length}`}
            </Typography>
          </Box>
        </Box>
      </DialogTitle>

      <DialogContent sx={{ pb: 1 }}>
        {/* ─── Success State ─── */}
        {result && (
          <Box sx={{ textAlign: 'center', py: 3 }}>
            <CheckCircleIcon sx={{ fontSize: 48, color: '#10b981', mb: 1.5 }} />
            <Typography variant="h6" sx={{ color: '#f1f5f9', fontWeight: 700, mb: 0.5 }}>
              Film Created!
            </Typography>
            <Typography variant="body2" sx={{ color: '#94a3b8', mb: 2 }}>
              &ldquo;{result.filmName}&rdquo;
            </Typography>
            <Stack direction="row" spacing={1.5} justifyContent="center">
              <Chip
                icon={<MovieIcon sx={{ fontSize: '14px !important' }} />}
                label={`${result.scenesCreated} scene${result.scenesCreated !== 1 ? 's' : ''}`}
                size="small"
                sx={{ bgcolor: 'rgba(100, 140, 255, 0.12)', color: '#648CFF', fontWeight: 600, fontSize: '0.75rem' }}
              />
              <Chip
                label={`${result.momentsPopulated} moment${result.momentsPopulated !== 1 ? 's' : ''}`}
                size="small"
                sx={{ bgcolor: 'rgba(167, 139, 250, 0.12)', color: '#a78bfa', fontWeight: 600, fontSize: '0.75rem' }}
              />
            </Stack>
            {result.backgroundScenePrepStarted > 0 && (
              <Typography variant="caption" sx={{ color: '#64748b', display: 'block', mt: 1.5 }}>
                AI scene prep continues in the background for {result.backgroundScenePrepStarted} scene{result.backgroundScenePrepStarted !== 1 ? 's' : ''}. Coverage and camera direction will keep updating after this wizard closes.
              </Typography>
            )}
          </Box>
        )}

        {/* ─── Wizard Content ─── */}
        {!result && (
          <Stack spacing={2.5}>
            {/* Error */}
            {error && (
              <Alert severity="error" sx={{ bgcolor: 'rgba(239, 68, 68, 0.08)', color: '#fca5a5' }}>
                {error}
              </Alert>
            )}

            {/* Stepper */}
            <Stepper
              activeStep={activeStepIndex}
              alternativeLabel
              sx={{
                '& .MuiStepLabel-label': { color: '#64748b', fontSize: '0.7rem' },
                '& .MuiStepLabel-label.Mui-active': { color: '#a78bfa' },
                '& .MuiStepLabel-label.Mui-completed': { color: '#10b981' },
                '& .MuiStepIcon-root': { color: 'rgba(52, 58, 68, 0.4)' },
                '& .MuiStepIcon-root.Mui-active': { color: '#a78bfa' },
                '& .MuiStepIcon-root.Mui-completed': { color: '#10b981' },
                '& .MuiStepConnector-line': { borderColor: 'rgba(52, 58, 68, 0.4)' },
              }}
            >
              {visibleSteps.map((step) => (
                <Step key={step.id}>
                  <StepLabel>{step.label}</StepLabel>
                </Step>
              ))}
            </Stepper>

            {/* Step Content */}
            <Box sx={{ minHeight: 280 }}>
              {renderStep()}
            </Box>
          </Stack>
        )}
      </DialogContent>

      <DialogActions sx={{ px: 3, pb: 2.5, pt: 1 }}>
        {result ? (
          <Button
            variant="contained"
            onClick={handleClose}
            sx={{ bgcolor: '#648CFF', '&:hover': { bgcolor: '#5A7BF0' }, borderRadius: 2, textTransform: 'none', fontWeight: 700, px: 3 }}
          >
            Done
          </Button>
        ) : (
          <>
            <Button
              onClick={activeStepIndex === 0 ? handleClose : handleBack}
              disabled={isCreating}
              sx={{ color: '#64748b', textTransform: 'none' }}
            >
              {activeStepIndex === 0 ? 'Cancel' : 'Back'}
            </Button>
            <Button
              variant="contained"
              onClick={handleNext}
              disabled={!canGoNext || isCreating}
              startIcon={isCreating ? <CircularProgress size={16} color="inherit" /> : isLastStep ? <AutoAwesomeIcon sx={{ fontSize: 16 }} /> : undefined}
              title={!canGoNext ? `Current step (${currentStep?.id}): validation required` : ''}
              sx={{
                bgcolor: isLastStep ? '#a78bfa' : '#648CFF',
                '&:hover': { bgcolor: isLastStep ? '#8b5cf6' : '#5A7BF0' },
                '&.Mui-disabled': { bgcolor: 'rgba(167, 139, 250, 0.2)', color: 'rgba(255,255,255,0.3)' },
                borderRadius: 2,
                textTransform: 'none',
                fontWeight: 700,
                px: 3,
              }}
            >
              {isCreating ? 'Creating...' : isLastStep ? 'Create Film' : 'Next'}
            </Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  );
}
